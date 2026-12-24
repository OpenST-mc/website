// @ts-check

/**
 * Check original projection paths at build and HTTP boundaries.
 * @param {string} value
 * @returns {boolean}
 */
export function safeProjectionPath(value) {
  if (/[\\:]/.test(value)) return false;
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code < 32 || code === 127) return false;
  }
  return (
    value.split('/').every((part) => part !== '' && part !== '.' && part !== '..') &&
    value.toLowerCase().endsWith('.litematic')
  );
}

/**
 * Resolve exact published revisions without a raw-blob fallback.
 * Keep this boundary as JavaScript for the Node function package.
 *
 * @param {import('./download-contract.js').DownloadManifest} manifest
 * @param {unknown} revision
 * @param {unknown} relative
 * @returns {import('./download-contract.js').OriginalDownload}
 */
export function resolveOriginalDownload(manifest, revision, relative) {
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
  const filename = relative.slice(relative.lastIndexOf('/') + 1);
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
