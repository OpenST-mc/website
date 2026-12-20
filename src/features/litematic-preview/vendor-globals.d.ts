// Classic vendor scripts inject these globals at runtime.
// Reuse package declarations through type-only imports.
import type * as Deepslate from "deepslate";
import type * as GlMatrix from "gl-matrix";

import type { LitematicAssets } from "./types";

declare global {
  const deepslate: typeof Deepslate;
  const glMatrix: typeof GlMatrix;
  const assets: LitematicAssets;
  const OPAQUE_BLOCKS: ReadonlySet<string>;
  const NON_SELF_CULLING: ReadonlySet<string>;
  const TRANSPARENT_BLOCKS: ReadonlySet<string>;
}

export {};
