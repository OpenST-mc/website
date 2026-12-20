import { gzipNbt, inflateNbt } from "../../../lib/litematic/convert";
import { parseNbtRoot } from "../../../lib/litematic/nbt";
import { decodeLayer, type LayerData } from "./decode-layer";

/**
 * Worker messages for bounds, layer data, completion and failures.
 */
export type ViewerMessage =
  | { kind: "bounds"; min: number[]; max: number[]; counts: Record<string, number> }
  | { kind: "layer"; y: number; layer: LayerData }
  | { kind: "done" }
  | { kind: "error"; message: string };

// Diplomat types byte slices as arrays but copies typed arrays too.
function slice(bytes: Uint8Array): number[] {
  return bytes as unknown as number[];
}

function normalizeLitematic(buffer: ArrayBuffer): Uint8Array {
  const bytes = new Uint8Array(buffer);
  const root = parseNbtRoot(inflateNbt(bytes));
  if (Object.hasOwn(root.value, "Metadata")) return bytes;
  root.value.Metadata = { type: "compound", value: {} };
  return gzipNbt(root);
}

const resources = Promise.all([
  import("./nucleation"),
  fetch(new URL("./models.zip", import.meta.url)).then((response) => {
    if (!response.ok) throw new Error("材质包加载失败");
    return response.arrayBuffer();
  }),
]);
// Report fetch errors even before a remote model arrives.
void resources.catch((error) => {
  self.postMessage({ kind: "error", message: String(error) } satisfies ViewerMessage);
});

self.onmessage = async ({ data }: MessageEvent<Blob>) => {
  try {
    const [[{ MeshConfig, MeshResult, ResourcePack, Schematic }, packBytes], bytes] =
      await Promise.all([resources, data.arrayBuffer().then(normalizeLitematic)]);
    const pack = ResourcePack.fromBytes(slice(new Uint8Array(packBytes)));
    const schematic = Schematic.fromLitematic(slice(bytes));
    const config = MeshConfig.create();
    const regions: { contentBounds: { min: number[]; max: number[] } | null }[] = JSON.parse(
      schematic.renderRegionsJson(),
    );
    const bounds = regions.flatMap((region) => region.contentBounds ?? []);
    if (!bounds.length) throw new Error("投影没有方块");
    const min = [0, 1, 2].map((i) => Math.min(...bounds.map((b) => b.min[i]!))) as [
      number,
      number,
      number,
    ];
    const max = [0, 1, 2].map((i) => Math.max(...bounds.map((b) => b.max[i]!))) as [
      number,
      number,
      number,
    ];
    self.postMessage({
      kind: "bounds",
      min,
      max,
      counts: JSON.parse(schematic.countBlocksJson()),
    } satisfies ViewerMessage);
    for (let y = min[1]; y <= max[1]; y++) {
      const layer = Schematic.create("layer");
      layer.copyRegion(
        schematic,
        min[0],
        y,
        min[2],
        max[0],
        y,
        max[2],
        min[0],
        y,
        min[2],
        '["minecraft:air"]',
      );
      const mesh = MeshResult.createOrEmpty(layer, pack, config);
      layer.clearContents();
      if (!mesh.vertexCount()) continue;
      const glb = mesh.toGlbBytes();
      const output = new Uint8Array(glb.len());
      glb.copyInto(0, slice(output));
      self.postMessage(
        { kind: "layer", y, layer: decodeLayer(output.buffer) } satisfies ViewerMessage,
        {
          transfer: [output.buffer],
        },
      );
    }
    self.postMessage({ kind: "done" } satisfies ViewerMessage);
  } catch (error) {
    self.postMessage({ kind: "error", message: String(error) } satisfies ViewerMessage);
  }
};
