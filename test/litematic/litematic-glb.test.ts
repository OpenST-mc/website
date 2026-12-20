// @vitest-environment node
import { MeshConfig, MeshResult, ResourcePack, Schematic } from "nucleation";
import { expect, it } from "vite-plus/test";

import { decodeLayer } from "../../src/features/litematic-preview/engine/decode-layer";

it("transfers the textured stone and water primitives of a Nucleation layer in world coordinates", () => {
  const layer = Schematic.create("layer");
  layer.setBlock(1, 2, 3, "minecraft:stone");
  layer.setBlock(4, 2, 3, "minecraft:water");
  const glb = MeshResult.createOrEmpty(
    layer,
    ResourcePack.builtinProcedural(),
    MeshConfig.create(),
  ).toGlbBytes();
  const bytes = new Uint8Array(glb.len());
  glb.copyInto(0, bytes as unknown as number[]);
  const decoded = structuredClone(decodeLayer(bytes.buffer), { transfer: [bytes.buffer] });
  const { atlas, primitives, scale, translation } = decoded;
  expect(Array.from(atlas.slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  expect(primitives.map((p) => p.material.alphaMode)).toEqual(["OPAQUE", "BLEND"]);
  const [stone, water] = primitives;
  for (const primitive of primitives) {
    for (const view of [
      primitive.position,
      primitive.normal,
      primitive.color,
      primitive.uv,
      primitive.indices,
    ]) {
      expect(view.buffer).toBe(atlas.buffer);
    }
  }
  expect(Array.from(stone!.indices.slice(0, 6))).toEqual([0, 2, 1, 0, 3, 2]);
  expect(Array.from(stone!.normal.slice(0, 3))).toEqual([0, -127, 0]);
  expect(Array.from(stone!.color.slice(0, 4))).toEqual([255, 255, 255, 255]);
  expect(stone!.uv).toHaveLength(48);
  expect(stone!.uv[2]! - stone!.uv[0]!).toBeGreaterThan(0);
  const corner = Array.from(stone!.position.slice(0, 3), (v, i) => v * scale[i]! + translation[i]!);
  expect(corner).toEqual([expect.closeTo(0.5), expect.closeTo(1.5), expect.closeTo(3.5)]);
  expect(water!.position[0]! * scale[0]! + translation[0]!).toBeCloseTo(3.5);
});
