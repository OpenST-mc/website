import { isSubId } from './schema.ts';

/** Evidence supporting a historical manuscript's identity. */
export type IdentityBasis = 'explicit' | 'inferred';

/** One primary file content change at a reachable Git commit. */
export interface ArchiveHistoryEntry {
  revision: string;
  parents: string[];
  baselineRevision: string | null;
  committedAt: string;
  contributor: string;
  subject: string;
  kind: 'created' | 'updated' | 'deleted' | 'restored' | 'merge';
  identityBasis: IdentityBasis;
  changes: ('created' | 'deleted' | 'file')[];
  download: { filename: string; sha256: string; size: number } | null;
}

/** Public manuscript history for one immutable generation. */
export interface ArchiveHistoryDocument {
  version: 1;
  revision: string;
  generation: string;
  subId: string;
  entries: ArchiveHistoryEntry[];
}

/** Client descriptor binding history to the site's revision. */
export interface ArchiveHistoryGeneration {
  version: 1;
  revision: string;
  generation: string;
}

const oid = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const sha256 = /^[a-f0-9]{64}$/;
const isoTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const changeTokens = ['created', 'deleted', 'file'];
const kinds = ['created', 'updated', 'deleted', 'restored', 'merge'];

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown, allowEmpty = false): value is string {
  if (typeof value !== 'string' || (!allowEmpty && !value.trim())) return false;
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if ((code < 32 && code !== 9 && code !== 10 && code !== 13) || code === 127) return false;
  }
  return true;
}

function commit(value: unknown): value is string {
  return typeof value === 'string' && oid.test(value);
}

function entry(value: unknown): value is ArchiveHistoryEntry {
  if (!record(value) || !commit(value.revision) || !Array.isArray(value.parents)) return false;
  if (!value.parents.every(commit) || new Set(value.parents).size !== value.parents.length) return false;
  if (value.parents.includes(value.revision)) return false;
  if (value.baselineRevision !== (value.parents[0] ?? null)) return false;
  if (typeof value.committedAt !== 'string' || !isoTime.test(value.committedAt)) return false;
  const time = new Date(value.committedAt);
  if (
    !Number.isFinite(time.getTime()) ||
    time.toISOString().replace('.000Z', 'Z') !== value.committedAt.replace('.000Z', 'Z')
  )
    return false;
  if (!text(value.contributor, true) || !text(value.subject, true)) return false;
  if (typeof value.kind !== 'string' || !kinds.includes(value.kind)) return false;
  if ((value.kind === 'merge') !== value.parents.length > 1) return false;
  if (value.identityBasis !== 'explicit' && value.identityBasis !== 'inferred') return false;
  if (
    !Array.isArray(value.changes) ||
    !value.changes.every((token) => typeof token === 'string' && changeTokens.includes(token))
  )
    return false;
  if (new Set(value.changes).size !== value.changes.length) return false;
  if (value.download === null) return true;
  if (!record(value.download) || !text(value.download.filename)) return false;
  const filename = value.download.filename;
  if (/[\\/]/.test(filename) || filename === '.' || filename === '..') return false;
  for (let index = 0; index < filename.length; index++) {
    const code = filename.charCodeAt(index);
    if (code < 32 || code === 127) return false;
  }
  return (
    value.kind !== 'deleted' &&
    typeof value.download.sha256 === 'string' &&
    sha256.test(value.download.sha256) &&
    typeof value.download.size === 'number' &&
    Number.isSafeInteger(value.download.size) &&
    value.download.size >= 0
  );
}

/** Validate a history generation descriptor. */
export function parseArchiveHistoryGeneration(raw: unknown): ArchiveHistoryGeneration {
  if (
    !record(raw) ||
    raw.version !== 1 ||
    !commit(raw.revision) ||
    typeof raw.generation !== 'string' ||
    !sha256.test(raw.generation)
  ) {
    throw new Error('稿件历史代际描述无效，请刷新页面后重试');
  }
  return { version: 1, revision: raw.revision, generation: raw.generation };
}

/**
 * Validate history rows and require the requested manuscript ID,
 * content revision and generation.
 */
export function parseArchiveHistory(
  raw: unknown,
  expected: ArchiveHistoryGeneration & { subId: string },
): ArchiveHistoryDocument {
  const descriptor = parseArchiveHistoryGeneration(raw);
  if (
    !record(raw) ||
    !isSubId(raw.subId) ||
    !isSubId(expected.subId) ||
    raw.subId !== expected.subId ||
    descriptor.revision !== expected.revision ||
    descriptor.generation !== expected.generation ||
    !Array.isArray(raw.entries) ||
    !raw.entries.every(entry) ||
    new Set(raw.entries.map((row) => row.revision)).size !== raw.entries.length
  ) {
    throw new Error('稿件历史无效或与当前页面版本不一致，请刷新页面后重试');
  }
  return { ...descriptor, subId: raw.subId, entries: raw.entries };
}
