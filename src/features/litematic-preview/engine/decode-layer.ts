// Nucleation emits one quantized mesh and one PNG atlas per layer.
// These are internal WASM outputs, not arbitrary uploaded glTF files.
interface LayerDocument {
  nodes: [{ mesh: number; scale: number[]; translation: number[] }];
  meshes: {
    primitives: {
      attributes: { POSITION: number; NORMAL: number; TEXCOORD_0: number; COLOR_0: number };
      indices: number;
      material: number;
    }[];
  }[];
  materials: {
    alphaMode: "OPAQUE" | "MASK" | "BLEND";
    alphaCutoff?: number;
    doubleSided: boolean;
  }[];
  images: [{ bufferView: number }];
  bufferViews: { byteOffset: number; byteLength: number }[];
  accessors: {
    bufferView: number;
    byteOffset: number;
    componentType: number;
    count: number;
    min?: number[];
    max?: number[];
  }[];
}

/**
 * Transferable geometry and textures decoded from one viewer layer.
 */
export type LayerData = ReturnType<typeof decodeLayer>;

/** Decode GLB layer geometry into transferable typed array views. */
export function decodeLayer(buffer: ArrayBuffer) {
  // 12-byte GLB header, then JSON and BIN chunks with 8-byte headers.
  const jsonLength = new DataView(buffer).getUint32(12, true);
  const doc: LayerDocument = JSON.parse(
    new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength)),
  );
  const bin = 28 + jsonLength;
  const image = doc.bufferViews[doc.images[0].bufferView]!;
  const atlas = new Uint8Array(buffer, bin + image.byteOffset, image.byteLength);
  const { mesh, scale, translation } = doc.nodes[0];

  function accessor(index: number) {
    const entry = doc.accessors[index]!;
    const offset = bin + doc.bufferViews[entry.bufferView]!.byteOffset + entry.byteOffset;
    return { ...entry, offset };
  }

  const primitives = doc.meshes[mesh]!.primitives.map((primitive) => {
    const { POSITION, NORMAL, TEXCOORD_0, COLOR_0 } = primitive.attributes;
    const position = accessor(POSITION);
    const indices = accessor(primitive.indices);
    const indexArrayType = indices.componentType === 5125 ? Uint32Array : Uint16Array;
    const vertices = position.count;
    return {
      position: new Int16Array(buffer, position.offset, vertices * 3),
      min: position.min!,
      max: position.max!,
      normal: new Int8Array(buffer, accessor(NORMAL).offset, vertices * 3),
      uv: new Float32Array(buffer, accessor(TEXCOORD_0).offset, vertices * 2),
      color: new Uint8Array(buffer, accessor(COLOR_0).offset, vertices * 4),
      indices: new indexArrayType(buffer, indices.offset, indices.count),
      material: doc.materials[primitive.material]!,
    };
  });
  return { atlas, scale, translation, primitives };
}
