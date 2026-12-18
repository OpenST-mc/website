/** Maximum dimension of a generated detail image. */
export declare const PREVIEW_MAX: number;
/** Maximum dimension of a generated card thumbnail. */
export declare const THUMB_MAX: number;
/** Filename used for generated detail images. */
export declare const DISPLAY_FILE: string;
/** Filename used for generated card thumbnails. */
export declare const THUMB_FILE: string;

/** Source metadata used to decide whether resizing is necessary. */
export interface SourceImageMeta {
  format?: string;
  width?: number;
  height?: number;
}

/** Decide whether a bounded detail derivative is required. */
export declare function needsDisplay(meta: SourceImageMeta): boolean;

/** Generate bounded display and thumbnail files for an archive. */
export declare function ensureDerivatives(options: {
  dir: string;
  sourceFile: string;
}): Promise<{ display: string; thumb: string }>;
