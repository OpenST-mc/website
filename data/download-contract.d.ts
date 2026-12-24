/** Original-byte assets exported by archive's Go tooling. */
export interface DownloadManifest {
  version: number;
  revision: string;
  revisions: Record<string, string>;
  trees: Record<string, Record<string, string>>;
  files: Record<string, { sha256: string; size: number }>;
}

/** A checked download target or an explicit lookup failure. */
export type OriginalDownload =
  | { status: 200; url: string; filename: string; sha256: string; size: number }
  | { status: 400 | 404; error: string };

/** Check original paths at build and HTTP boundaries. */
export declare function safeProjectionPath(value: string): boolean;

/** Resolve exact published revisions without a raw-blob fallback. */
export declare function resolveOriginalDownload(
  manifest: DownloadManifest,
  revision: unknown,
  relative: unknown,
): OriginalDownload;
