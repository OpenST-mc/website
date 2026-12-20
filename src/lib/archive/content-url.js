/**
 * Encode a raw archive path while preserving directory separators.
 * @param {string | null | undefined} path
 */
export function getSafePath(path) {
  return path ? path.split('/').map(encodeURIComponent).join('/') : '';
}
