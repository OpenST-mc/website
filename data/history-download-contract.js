// @ts-check
import { readFile } from 'node:fs/promises';

const oid = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const sha256 = /^[a-f0-9]{64}$/;
/** @type {import('./history-download-contract.js').VerifiedHistoryDownloads | null} */
let cached = null;

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function object(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** @param {unknown} value @returns {value is string} */
function safePath(value) {
  if (
    typeof value !== 'string' ||
    /[\\:]/.test(value) ||
    value.split('/').some((part) => part === '' || part === '.' || part === '..')
  )
    return false;
  // Lone surrogates cannot be encoded as a GitHub URL path.
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code < 32 || code === 127) return false;
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(++index);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
    } else if (code >= 0xdc00 && code <= 0xdfff) return false;
  }
  return true;
}

/** @param {unknown} value @returns {boolean} */
function validFile(value) {
  return (
    object(value) &&
    safePath(value.path) &&
    typeof value.filename === 'string' &&
    value.filename === value.path.slice(value.path.lastIndexOf('/') + 1) &&
    /\.(?:litematic|zip|rar)$/i.test(value.filename) &&
    typeof value.blob === 'string' &&
    oid.test(value.blob) &&
    typeof value.sha256 === 'string' &&
    sha256.test(value.sha256) &&
    typeof value.size === 'number' &&
    Number.isSafeInteger(value.size) &&
    value.size >= 0
  );
}

/** @param {unknown} descriptor @param {unknown} index @param {string} revision
 * @returns {index is import('./history-download-contract.js').VerifiedHistoryDownloads} */
function validGeneration(descriptor, index, revision) {
  if (
    !object(descriptor) ||
    descriptor.version !== 1 ||
    descriptor.revision !== revision ||
    !oid.test(revision) ||
    typeof descriptor.generation !== 'string' ||
    !sha256.test(descriptor.generation) ||
    !object(index) ||
    index.version !== 1 ||
    index.revision !== revision ||
    index.generation !== descriptor.generation ||
    !object(index.firstParents) ||
    !object(index.items)
  )
    return false;
  const parents = index.firstParents;
  if (!Object.hasOwn(parents, revision)) return false;
  for (const [commit, parent] of Object.entries(parents)) {
    if (
      !oid.test(commit) ||
      (parent !== null && (typeof parent !== 'string' || !oid.test(parent) || !Object.hasOwn(parents, parent)))
    )
      return false;
  }
  // Reject cycles even in chains not used by this query.
  const finished = new Set();
  for (const start of Object.keys(parents)) {
    if (finished.has(start)) continue;
    const pending = new Set();
    /** @type {string | null} */
    let cursor = start;
    while (cursor !== null && !finished.has(cursor)) {
      if (pending.has(cursor)) return false;
      pending.add(cursor);
      cursor = /** @type {string | null} */ (parents[cursor]);
    }
    for (const commit of pending) finished.add(commit);
  }
  for (const [id, changes] of Object.entries(index.items)) {
    if (id.length > 200 || !/^sub-\d+(?:-\d+)?$/.test(id) || !object(changes)) return false;
    for (const [commit, file] of Object.entries(changes)) {
      if (!Object.hasOwn(parents, commit) || (file !== null && !validFile(file))) return false;
    }
  }
  return true;
}

/** Resolve an exact reachable tree using verified file deltas.
 * Keep historical data out of latest-download initialization.
 * @param {string} archiveRevision @param {string} id @param {string} revision
 * @returns {Promise<import('./history-download-contract.js').HistoricalDownload>} */
export async function resolveHistoryDownload(archiveRevision, id, revision) {
  if (!cached || cached.revision !== archiveRevision) {
    try {
      const [descriptorBytes, indexBytes] = await Promise.all([
        readFile(new URL('./archive-history-generation.json', import.meta.url)),
        readFile(new URL('./archive-history-downloads.json', import.meta.url)),
      ]);
      const descriptor = JSON.parse(descriptorBytes.toString('utf8'));
      const index = JSON.parse(indexBytes.toString('utf8'));
      if (!validGeneration(descriptor, index, archiveRevision)) return { status: 'invalidGeneration' };
      cached = index;
    } catch {
      return { status: 'invalidGeneration' };
    }
  }
  if (!Object.hasOwn(cached.items, id)) return { status: 'invalidGeneration' };
  if (!Object.hasOwn(cached.firstParents, revision)) return { status: 'absent' };
  const changes = /** @type {Record<string, import('./archive-history-model.ts').HistoryFile | null>} */ (
    cached.items[id]
  );
  /** @type {string | null} */
  let cursor = revision;
  while (cursor !== null) {
    if (Object.hasOwn(changes, cursor)) {
      const file = changes[cursor];
      return file ? { status: 'found', file } : { status: 'absent' };
    }
    cursor = /** @type {string | null} */ (cached.firstParents[cursor]);
  }
  return { status: 'absent' };
}
