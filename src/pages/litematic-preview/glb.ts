// 将 Nucleation 输出的 GLB 解析为 vgpu 可上传的顶点/索引数据。
// 仅覆盖工具实际生成的子集：单节点量化网格、单图集、基础材质透明度模式。
import * as glMatrix from 'gl-matrix';

export type GlbAlphaMode = 'OPAQUE' | 'MASK' | 'BLEND';

export interface GlbPrimitive {
  // 交错顶点：position(3) + normal(3) + uv(2) + color(4)，均已是世界空间浮点。
  vertices: Float32Array<ArrayBuffer>;
  indices: Uint32Array<ArrayBuffer>;
  alphaMode: GlbAlphaMode;
  doubleSided: boolean;
}

export interface GlbLayer {
  primitives: GlbPrimitive[];
  imageBytes: Uint8Array<ArrayBuffer>;
  mimeType: string;
}

interface GltfAccessor {
  bufferView?: number;
  byteOffset?: number;
  componentType: number;
  count: number;
  type: string;
  normalized?: boolean;
}

interface GltfBufferView {
  buffer: number;
  byteOffset?: number;
  byteLength: number;
  byteStride?: number;
}

interface GltfPrimitive {
  attributes: Record<string, number>;
  indices?: number;
  material?: number;
}

interface GltfNode {
  mesh?: number;
  matrix?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
}

interface GltfMaterial {
  alphaMode?: string;
  doubleSided?: boolean;
}

interface GltfJson {
  accessors?: GltfAccessor[];
  bufferViews?: GltfBufferView[];
  buffers?: { byteLength: number }[];
  images?: { bufferView?: number; mimeType?: string }[];
  materials?: GltfMaterial[];
  meshes?: { primitives: GltfPrimitive[] }[];
  nodes?: GltfNode[];
}

const GLB_MAGIC = 0x46546c67;
const GLB_JSON_CHUNK = 0x4e4f534a;
const GLB_BIN_CHUNK = 0x004e4942;
function componentSize(componentType: number): number {
  switch (componentType) {
    case 5120:
    case 5121:
      return 1;
    case 5122:
    case 5123:
      return 2;
    case 5125:
    case 5126:
      return 4;
    default:
      throw new Error(`不支持的 GLB 分量类型: ${componentType}`);
  }
}

function readComponent(view: DataView, offset: number, componentType: number): number {
  switch (componentType) {
    case 5120:
      return view.getInt8(offset);
    case 5121:
      return view.getUint8(offset);
    case 5122:
      return view.getInt16(offset, true);
    case 5123:
      return view.getUint16(offset, true);
    case 5125:
      return view.getUint32(offset, true);
    case 5126:
      return view.getFloat32(offset, true);
    default:
      throw new Error(`不支持的 GLB 分量类型: ${componentType}`);
  }
}

function normalizeComponent(value: number, componentType: number, normalized: boolean | undefined): number {
  if (!normalized) return value;
  switch (componentType) {
    case 5120:
      return Math.max(value / 127, -1);
    case 5121:
      return value / 255;
    case 5122:
      return Math.max(value / 32767, -1);
    case 5123:
      return value / 65535;
    default:
      return value;
  }
}

function readVec(
  bin: DataView,
  accessor: GltfAccessor,
  view: GltfBufferView,
  index: number,
  components: number,
  out: number[],
): void {
  const stride = view.byteStride ?? componentSize(accessor.componentType) * components;
  const offset = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0) + index * stride;
  for (let i = 0; i < components; i++) {
    out[i] = readComponent(bin, offset + i * componentSize(accessor.componentType), accessor.componentType);
  }
}

function nodeMatrix(node: GltfNode | undefined): glMatrix.mat4 {
  const matrix = glMatrix.mat4.create();
  if (!node) return matrix;
  if (node.matrix) {
    const m = node.matrix;
    glMatrix.mat4.set(
      matrix,
      m[0]!,
      m[1]!,
      m[2]!,
      m[3]!,
      m[4]!,
      m[5]!,
      m[6]!,
      m[7]!,
      m[8]!,
      m[9]!,
      m[10]!,
      m[11]!,
      m[12]!,
      m[13]!,
      m[14]!,
      m[15]!,
    );
    return matrix;
  }
  const translation = glMatrix.vec3.fromValues(...((node.translation ?? [0, 0, 0]) as [number, number, number]));
  const rotation = node.rotation
    ? glMatrix.quat.fromValues(...(node.rotation as [number, number, number, number]))
    : glMatrix.quat.create();
  const scale = glMatrix.vec3.fromValues(...((node.scale ?? [1, 1, 1]) as [number, number, number]));
  return glMatrix.mat4.fromRotationTranslationScale(matrix, rotation, translation, scale);
}

function alphaMode(material: GltfMaterial | undefined): GlbAlphaMode {
  if (material?.alphaMode === 'MASK') return 'MASK';
  if (material?.alphaMode === 'BLEND') return 'BLEND';
  return 'OPAQUE';
}

/**
 * 解析 GLB（.glb ArrayBuffer）为可直接创建 vgpu 几何体的图层数据。
 */
export function parseGlb(buffer: ArrayBuffer): GlbLayer {
  const header = new DataView(buffer);
  if (header.byteLength < 20 || header.getUint32(0, true) !== GLB_MAGIC || header.getUint32(4, true) !== 2) {
    throw new Error('无效的 GLB 数据');
  }
  const totalLength = Math.min(header.getUint32(8, true), header.byteLength);
  let offset = 12;
  let json: GltfJson | null = null;
  let binStart = -1;
  let binLength = 0;
  while (offset + 8 <= totalLength) {
    const chunkLength = header.getUint32(offset, true);
    const chunkType = header.getUint32(offset + 4, true);
    const dataStart = offset + 8;
    if (chunkType === GLB_JSON_CHUNK) {
      json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, dataStart, chunkLength))) as GltfJson;
    } else if (chunkType === GLB_BIN_CHUNK) {
      binStart = dataStart;
      binLength = chunkLength;
    }
    offset = dataStart + chunkLength;
  }
  if (!json || binStart < 0) throw new Error('GLB 缺少 JSON 或二进制块');

  const accessors = json.accessors ?? [];
  const bufferViews = json.bufferViews ?? [];
  const bin = new DataView(buffer, binStart, binLength);

  function accessorData(accessorIndex: number) {
    const accessor = accessors[accessorIndex];
    if (!accessor) throw new Error(`GLB 缺少 accessor: ${accessorIndex}`);
    const view = bufferViews[accessor.bufferView ?? -1];
    if (!view) throw new Error(`GLB 缺少 bufferView: ${accessor.bufferView}`);
    return { accessor, view };
  }

  const imageInfo = json.images?.[0];
  const imageView = imageInfo?.bufferView !== undefined ? bufferViews[imageInfo.bufferView] : undefined;
  if (!imageView) throw new Error('GLB 缺少材质图集');
  const imageBytes = new Uint8Array(
    buffer,
    binStart + (imageView.byteOffset ?? 0),
    imageView.byteLength,
  ) as Uint8Array<ArrayBuffer>;

  const primitives: GlbPrimitive[] = [];
  const nodes = json.nodes?.length ? json.nodes : [{ mesh: 0 }];
  for (const node of nodes) {
    if (node.mesh === undefined) continue;
    const mesh = json.meshes?.[node.mesh];
    if (!mesh) continue;
    const transform = nodeMatrix(node);
    for (const primitive of mesh.primitives) {
      const positionIndex = primitive.attributes.POSITION;
      if (positionIndex === undefined) continue;
      const position = accessorData(positionIndex);
      const normal = primitive.attributes.NORMAL !== undefined ? accessorData(primitive.attributes.NORMAL) : null;
      const uv = primitive.attributes.TEXCOORD_0 !== undefined ? accessorData(primitive.attributes.TEXCOORD_0) : null;
      const color = primitive.attributes.COLOR_0 !== undefined ? accessorData(primitive.attributes.COLOR_0) : null;
      const count = position.accessor.count;
      const vertices = new Float32Array(count * 12);
      const p = [0, 0, 0];
      const n = [0, 0, 0];
      const t = [0, 0];
      const c = [1, 1, 1, 1];
      const m = transform;
      for (let i = 0; i < count; i++) {
        readVec(bin, position.accessor, position.view, i, 3, p);
        const px = p[0]!;
        const py = p[1]!;
        const pz = p[2]!;
        const base = i * 12;
        vertices[base] = m[0] * px + m[4] * py + m[8] * pz + m[12];
        vertices[base + 1] = m[1] * px + m[5] * py + m[9] * pz + m[13];
        vertices[base + 2] = m[2] * px + m[6] * py + m[10] * pz + m[14];

        if (normal) {
          readVec(bin, normal.accessor, normal.view, i, 3, n);
          const nx = normalizeComponent(n[0]!, normal.accessor.componentType, normal.accessor.normalized);
          const ny = normalizeComponent(n[1]!, normal.accessor.componentType, normal.accessor.normalized);
          const nz = normalizeComponent(n[2]!, normal.accessor.componentType, normal.accessor.normalized);
          let wx = m[0] * nx + m[4] * ny + m[8] * nz;
          let wy = m[1] * nx + m[5] * ny + m[9] * nz;
          let wz = m[2] * nx + m[6] * ny + m[10] * nz;
          const len = Math.hypot(wx, wy, wz) || 1;
          wx /= len;
          wy /= len;
          wz /= len;
          vertices[base + 3] = wx;
          vertices[base + 4] = wy;
          vertices[base + 5] = wz;
        } else {
          vertices[base + 4] = 1;
        }

        if (uv) {
          readVec(bin, uv.accessor, uv.view, i, 2, t);
          vertices[base + 6] = normalizeComponent(t[0]!, uv.accessor.componentType, uv.accessor.normalized);
          vertices[base + 7] = normalizeComponent(t[1]!, uv.accessor.componentType, uv.accessor.normalized);
        }

        if (color) {
          readVec(bin, color.accessor, color.view, i, 4, c);
          for (let k = 0; k < 4; k++) {
            vertices[base + 8 + k] = normalizeComponent(c[k]!, color.accessor.componentType, color.accessor.normalized);
          }
        } else {
          vertices[base + 8] = 1;
          vertices[base + 9] = 1;
          vertices[base + 10] = 1;
          vertices[base + 11] = 1;
        }
      }

      let indices: Uint32Array<ArrayBuffer>;
      if (primitive.indices !== undefined) {
        const indexData = accessorData(primitive.indices);
        const indexCount = indexData.accessor.count;
        indices = new Uint32Array(indexCount);
        const offsetBase = indexData.view.byteOffset ?? 0;
        const byteOffset = offsetBase + (indexData.accessor.byteOffset ?? 0);
        const size = componentSize(indexData.accessor.componentType);
        for (let i = 0; i < indexCount; i++) {
          indices[i] = readComponent(bin, byteOffset + i * size, indexData.accessor.componentType);
        }
      } else {
        indices = new Uint32Array(count);
        for (let i = 0; i < count; i++) indices[i] = i;
      }

      const material = primitive.material !== undefined ? json.materials?.[primitive.material] : undefined;
      primitives.push({
        vertices,
        indices,
        alphaMode: alphaMode(material),
        doubleSided: Boolean(material?.doubleSided),
      });
    }
  }

  return {
    primitives,
    imageBytes,
    mimeType: imageInfo?.mimeType ?? 'image/png',
  };
}
