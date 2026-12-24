import { createHash } from 'node:crypto';
import type { ArchiveHistoryGeneration } from '../src/lib/contracts/archive-history.ts';
import type { ArchiveHistoryBuild } from './archive-history-model.ts';

/** Interpretation versions included in every generation identity. */
export const historyPolicyVersions = Object.freeze({
  schema: 1,
  identity: 2,
  merge: 2,
  primaryFile: 2,
  normalization: 2,
});

/** Generation-free canonical payload included in the root digest. */
export interface HistoryInventoryEntry {
  kind: string;
  path: string;
  sha256: string;
  size: number;
}

/** Immutable artifacts with caller-owned publication. */
export interface HistoryGenerationBuild {
  descriptor: ArchiveHistoryGeneration;
  documents: Record<string, string>;
  downloads: string;
  inventory: HistoryInventoryEntry[];
}

function compareUtf8(a: string, b: string): number {
  return Buffer.compare(Buffer.from(a), Buffer.from(b));
}

/** Canonical UTF-8 JSON with sorted keys and safe integers. */
export function canonicalHistoryJson(value: unknown): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value);
  if (Array.isArray(value)) return `[${value.map(canonicalHistoryJson).join(',')}]`;
  if (
    typeof value === 'object' &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
  ) {
    return `{${Object.keys(value)
      .sort(compareUtf8)
      .map((key) => `${JSON.stringify(key)}:${canonicalHistoryJson((value as Record<string, unknown>)[key])}`)
      .join(',')}}`;
  }
  throw new Error('History canonical JSON requires plain JSON values and safe integer numbers');
}

function sha256(bytes: string): string {
  return createHash('sha256').update(bytes, 'utf8').digest('hex');
}

/** Build a self-reference-free content generation without file IO. */
export function buildHistoryGeneration(build: ArchiveHistoryBuild): HistoryGenerationBuild {
  const payloads: Array<HistoryInventoryEntry & { bytes: string }> = [];
  const ids = Object.keys(build.histories).sort(compareUtf8);
  for (const id of ids) {
    const history = build.histories[id]!;
    if (history.revision !== build.revision || history.subId !== id)
      throw new Error('History payload revision or ID mismatch');
    const bytes = canonicalHistoryJson({
      version: history.version,
      revision: history.revision,
      subId: history.subId,
      entries: history.entries.map((entry) => ({
        revision: entry.revision,
        parents: entry.parents,
        baselineRevision: entry.baselineRevision,
        committedAt: entry.committedAt,
        contributor: entry.contributor,
        subject: entry.subject,
        kind: entry.kind,
        identityBasis: entry.identityBasis,
        changes: entry.changes,
        download:
          entry.download === null
            ? null
            : {
                filename: entry.download.filename,
                sha256: entry.download.sha256,
                size: entry.download.size,
              },
      })),
    });
    payloads.push({
      kind: 'history',
      path: `history/${id}.json`,
      sha256: sha256(bytes),
      size: Buffer.byteLength(bytes),
      bytes,
    });
  }
  if (build.downloads.revision !== build.revision) throw new Error('Download index revision mismatch');
  const items = Object.fromEntries(
    Object.entries(build.downloads.items).map(([id, changes]) => [
      id,
      Object.fromEntries(
        Object.entries(changes).map(([revision, file]) => [
          revision,
          file === null
            ? null
            : {
                path: file.path,
                filename: file.filename,
                blob: file.blob,
                sha256: file.sha256,
                size: file.size,
              },
        ]),
      ),
    ]),
  );
  const downloadPayload = canonicalHistoryJson({
    version: build.downloads.version,
    revision: build.revision,
    firstParents: build.downloads.firstParents,
    items,
  });
  payloads.push({
    kind: 'downloads',
    path: 'downloads.json',
    sha256: sha256(downloadPayload),
    size: Buffer.byteLength(downloadPayload),
    bytes: downloadPayload,
  });
  payloads.sort((a, b) => compareUtf8(a.kind, b.kind) || compareUtf8(a.path, b.path));
  const inventory = payloads.map(({ kind, path, sha256: hash, size }) => ({ kind, path, sha256: hash, size }));
  const originals = Object.keys(items)
    .sort(compareUtf8)
    .flatMap((id) =>
      Object.keys(items[id]!)
        .sort(compareUtf8)
        .flatMap((revision) => {
          const file = items[id]![revision];
          return file ? [{ subId: id, revision, path: file.path, sha256: file.sha256, size: file.size }] : [];
        }),
    );
  const sourcePreviews = Object.keys(build.sourcePreviews)
    .sort(compareUtf8)
    .map((key) => {
      const preview = build.sourcePreviews[key]!;
      return { key, path: preview.path, sha256: preview.sha256, size: preview.size };
    });
  const generation = sha256(
    canonicalHistoryJson({
      domain: 'openst/archive-history/v1',
      repository: 'OpenST-mc/archive',
      revision: build.revision,
      policies: historyPolicyVersions,
      inventory,
      originals,
      sourcePreviews,
    }),
  );
  // Append after hashing: generation never enters its own digest.
  const documents: Record<string, string> = {};
  for (const payload of payloads) {
    if (payload.kind === 'history') {
      const id = payload.path.slice('history/'.length, -'.json'.length);
      documents[id] = `${payload.bytes.slice(0, -1)},"generation":${JSON.stringify(generation)}}`;
    }
  }
  return {
    descriptor: { version: 1, revision: build.revision, generation },
    documents,
    downloads: `${downloadPayload.slice(0, -1)},"generation":${JSON.stringify(generation)}}`,
    inventory,
  };
}
