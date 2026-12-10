export type ViewerMessage =
  | { kind: 'bounds'; min: number[]; max: number[]; counts: Record<string, number> }
  | { kind: 'layer'; y: number; glb: ArrayBuffer }
  | { kind: 'done' }
  | { kind: 'error'; message: string };

// Diplomat types byte slices as arrays but copies typed arrays too.
function slice(bytes: Uint8Array): number[] {
  return bytes as unknown as number[];
}

self.onmessage = async ({ data }: MessageEvent<Blob>) => {
  try {
    const { MeshConfig, MeshResult, ResourcePack, Schematic } = await import('nucleation');
    const [bytes, packResponse] = await Promise.all([
      data.arrayBuffer(),
      fetch(new URL('./models.zip', import.meta.url)),
    ]);
    if (!packResponse.ok) throw new Error('材质包加载失败');
    const pack = ResourcePack.fromBytes(slice(new Uint8Array(await packResponse.arrayBuffer())));
    const schematic = Schematic.fromLitematic(slice(new Uint8Array(bytes)));
    const config = MeshConfig.create();
    const regions: { contentBounds: { min: number[]; max: number[] } | null }[] = JSON.parse(
      schematic.renderRegionsJson(),
    );
    const bounds = regions.flatMap((region) => region.contentBounds ?? []);
    if (!bounds.length) throw new Error('投影没有方块');
    const min = [0, 1, 2].map((i) => Math.min(...bounds.map((b) => b.min[i]!))) as [number, number, number];
    const max = [0, 1, 2].map((i) => Math.max(...bounds.map((b) => b.max[i]!))) as [number, number, number];
    self.postMessage({
      kind: 'bounds',
      min,
      max,
      counts: JSON.parse(schematic.countBlocksJson()),
    } satisfies ViewerMessage);
    for (let y = min[1]; y <= max[1]; y++) {
      const layer = Schematic.create('layer');
      layer.copyRegion(schematic, min[0], y, min[2], max[0], y, max[2], min[0], y, min[2], '["minecraft:air"]');
      const mesh = MeshResult.createOrEmpty(layer, pack, config);
      layer.clearContents();
      if (!mesh.vertexCount()) continue;
      const glb = mesh.toGlbBytes();
      const output = new Uint8Array(glb.len());
      glb.copyInto(0, slice(output));
      self.postMessage({ kind: 'layer', y, glb: output.buffer } satisfies ViewerMessage, { transfer: [output.buffer] });
    }
    self.postMessage({ kind: 'done' } satisfies ViewerMessage);
  } catch (error) {
    self.postMessage({ kind: 'error', message: String(error) } satisfies ViewerMessage);
  }
};
