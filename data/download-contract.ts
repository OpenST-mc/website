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

function safeProjectionPath(value: string): boolean {
  return (
    !/[\\:]/.test(value) &&
    !Array.from(value).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127) &&
    value.split('/').every((part) => part !== '' && part !== '.' && part !== '..') &&
    value.toLowerCase().endsWith('.litematic')
  );
}

/** Resolve exact published revisions without a raw-blob fallback. */
export function resolveOriginalDownload(
  manifest: DownloadManifest,
  revision: unknown,
  relative: unknown,
): OriginalDownload {
  if (
    typeof revision !== 'string' ||
    !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(revision) ||
    typeof relative !== 'string' ||
    !safeProjectionPath(relative)
  ) {
    return { status: 400, error: 'Invalid projection revision or path' };
  }
  const tree = Object.hasOwn(manifest.revisions, revision) ? manifest.revisions[revision] : undefined;
  const entries = tree ? manifest.trees[tree] : undefined;
  const blob = entries && Object.hasOwn(entries, relative) ? entries[relative] : undefined;
  const file = blob ? manifest.files[blob] : undefined;
  if (!file) return { status: 404, error: 'Projection revision not published' };
  const filename = relative.split('/').at(-1)!;
  const encoded = encodeURIComponent(filename).replace(
    /[!'()*]/g,
    (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase(),
  );
  return {
    status: 200,
    filename,
    sha256: file.sha256,
    size: file.size,
    url: '/downloads/' + file.sha256 + '/' + encoded,
  };
}
