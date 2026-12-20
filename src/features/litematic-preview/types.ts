// Share minimal typed boundaries with deepslate and the WebGL
// renderer.
// Keep these imperative preview models independent of React state.
import type { Identifier } from "deepslate";

/** Typed NBT payload shared across decoding operations. */
export interface NbtTag {
  type: string;
  value: unknown;
}

/** Named NBT fields used at the preview decoding boundary. */
export type NbtCompound = Record<string, NbtTag>;

/** Raw NBT fields expected from an uploaded litematic file. */
export interface RawLitematicNbt {
  value: NbtCompound;
}

/** Minecraft block name and optional plain property values. */
export interface BlockPaletteEntry {
  Name: string;
  // After stripNBTTyping, Properties contains plain property values.
  Properties?: Record<string, unknown>;
}

/** Palette, dimensions and packed block data for one subregion. */
export interface LitematicRegion {
  name: string;
  width: number;
  height: number;
  depth: number;
  size: [number, number, number];
  position: [number, number, number];
  packedData: Array<[number, number]>;
  nbits: number;
  blockPalette: BlockPaletteEntry[];
}

/** Normalized regions and metadata used by the preview engine. */
export interface Litematic {
  regions: LitematicRegion[];
}

/** A decoded structure and its offset in world coordinates. */
export interface StructurePlacement {
  structure: unknown;
  position: [number, number, number];
}

/** Vendor assets exposed to the preview's resource adapter. */
export interface LitematicAssets {
  blockstates: Record<string, unknown>;
  models: Record<string, unknown>;
  textures: Record<string, [number, number, number, number]>;
}

/** Resource adapters shared with the deepslate renderer. */
export interface DeepslateResources {
  getBlockDefinition(id: string): unknown;
  getBlockModel(id: string): unknown;
  // The renderer supplies an Identifier; parsing it again would
  // corrupt it.
  getTextureUV(id: Identifier): unknown;
  getTextureAtlas(): ImageData;
  getBlockFlags(id: string): {
    opaque: boolean;
    self_culling: boolean;
    semi_transparent: boolean;
  };
  getBlockProperties(id: string): null;
  getDefaultBlockProperties(id: string): null;
}
