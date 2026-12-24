import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import type { ArchiveHistoryDocument, ArchiveHistoryGeneration } from '../src/lib/contracts/archive-history.ts';
import type { HistoryFile } from '../data/archive-history-model.ts';
import type { VerifiedHistoryDownloads } from '../data/history-download-contract.js';
import { readHistoryRepository } from '../data/archive-history-git.ts';

const run = promisify(execFile);

/** Explicit paths prevent measuring stale workspace data. */
export interface HistoryQueryOptions {
  candidateRoot?: string;
  sourceRoot?: string;
}

/** Cold reads observed in fresh Node function processes. */
export interface HistoryQueryMeasurements {
  cases: Array<{ name: string; bytesRead: number; kind: 'historical' | 'latest'; cold: true; freshProcess: true }>;
  revision: string;
  generation: string;
}

type QueryCase = { name: string; id: string; revision?: string; expectedStatus: number };

// Instrument reads before loading the candidate's Node handler.
const coldRequestScript = `
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const originalReadFile = fs.readFile;
let bytesRead = 0;
fs.readFile = async function(filename, ...args) {
  const value = await originalReadFile.call(this, filename, ...args);
  const name = filename instanceof URL ? fileURLToPath(filename) : String(filename);
  const relative = path.relative(process.cwd(), name).replaceAll('\\\\', '/');
  if (relative.startsWith('data/archive-history') && relative.endsWith('.json')) {
    bytesRead += typeof value === 'string' ? Buffer.byteLength(value) : value.byteLength;
  }
  return value;
};
syncBuiltinESMExports();
const { default: handler } = await import(process.env.HISTORY_QUERY_HANDLER);
const query = JSON.parse(process.env.HISTORY_QUERY_CASE);
const server = createServer(async (req, res) => {
  req.query = Object.fromEntries(new URL(req.url, 'http://localhost').searchParams);
  try { await handler(req, res); } catch { res.statusCode = 500; res.end('Unhandled download error'); }
});
const listening = Promise.withResolvers();
server.once('error', listening.reject);
server.listen(0, '127.0.0.1', listening.resolve);
await listening.promise;
try {
  const parameters = new URLSearchParams({ id: query.id });
  if (query.revision !== undefined) parameters.set('rev', query.revision);
  const endpoint = 'http://127.0.0.1:' + server.address().port + '/api/download?' + parameters;
  const response = await fetch(endpoint, { redirect: 'manual' });
  await response.arrayBuffer();
  if (response.status !== query.expectedStatus) throw new Error(query.name + ': unexpected HTTP ' + response.status);
  if (response.status === 302 && !response.headers.get('location')) throw new Error('Missing redirect target');
  console.log(JSON.stringify({ bytesRead }));
} finally {
  server.closeAllConnections();
  const closed = Promise.withResolvers();
  server.close((error) => error ? closed.reject(error) : closed.resolve());
  await closed.promise;
}
`;

function snapshot(
  index: VerifiedHistoryDownloads,
  id: string,
  revision: string,
): { file: HistoryFile | null; depth: number } {
  const changes = index.items[id]!;
  let cursor: string | null = revision;
  let depth = 0;
  const visited = new Set<string>();
  while (cursor !== null) {
    if (!Object.hasOwn(index.firstParents, cursor) || visited.has(cursor))
      throw new Error('Invalid candidate first-parent graph');
    visited.add(cursor);
    if (Object.hasOwn(changes, cursor)) return { file: changes[cursor] ?? null, depth };
    cursor = index.firstParents[cursor]!;
    depth++;
  }
  return { file: null, depth };
}

/**
 * Measure genuine historical and latest HTTP requests.
 * Missing source cases fail instead of fabricating coverage.
 */
export async function measureHistoryQueries(options: HistoryQueryOptions = {}): Promise<HistoryQueryMeasurements> {
  const root = path.resolve(options.candidateRoot ?? process.cwd());
  const descriptor: ArchiveHistoryGeneration = JSON.parse(
    await readFile(path.join(root, 'data/archive-history-generation.json'), 'utf8'),
  );
  const index: VerifiedHistoryDownloads = JSON.parse(
    await readFile(path.join(root, 'data/archive-history-downloads.json'), 'utf8'),
  );
  const functions = JSON.parse(await readFile(path.join(root, 'data/function-index.json'), 'utf8')) as {
    revision: string;
    items: Record<string, { filename?: string }>;
  };
  if (
    descriptor.version !== 1 ||
    index.version !== 1 ||
    descriptor.revision !== index.revision ||
    descriptor.generation !== index.generation ||
    descriptor.revision !== functions.revision ||
    !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(descriptor.revision) ||
    !/^[a-f0-9]{64}$/.test(descriptor.generation)
  ) {
    throw new Error('Query candidate has inconsistent history generation or archive revision');
  }
  const ids = Object.keys(index.items)
    .filter((id) => Object.hasOwn(functions.items, id))
    .sort();
  if (ids.some((id) => !/^sub-\d+(?:-\d+)?$/.test(id))) throw new Error('Invalid candidate stable manuscript ID');
  const firstId = ids.find((id) => snapshot(index, id, index.revision).file !== null && functions.items[id]!.filename);
  if (!firstId) throw new Error('Query case unavailable: downloadable current manuscript');
  const documents: ArchiveHistoryDocument[] = [];
  for (const id of ids) {
    const document: ArchiveHistoryDocument = JSON.parse(
      await readFile(path.join(root, 'archive/data/history', descriptor.generation, id + '.json'), 'utf8'),
    );
    if (
      document.version !== 1 ||
      document.subId !== id ||
      document.revision !== descriptor.revision ||
      document.generation !== descriptor.generation ||
      !Array.isArray(document.entries)
    ) {
      throw new Error('Query candidate public history does not match its generation');
    }
    documents.push(document);
  }
  const cases: QueryCase[] = [{ name: 'first', id: firstId, revision: index.revision, expectedStatus: 302 }];
  let deepest = { id: firstId, revision: index.revision, depth: -1 };
  let missing: QueryCase | undefined;
  for (const id of ids) {
    for (const revision of Object.keys(index.firstParents)) {
      const found = snapshot(index, id, revision);
      if (found.file && found.depth > deepest.depth) deepest = { id, revision, depth: found.depth };
      if (!found.file && !missing) missing = { name: 'missing', id, revision, expectedStatus: 404 };
    }
  }
  cases.push({ name: 'deepest', id: deepest.id, revision: deepest.revision, expectedStatus: 302 });
  let merge: QueryCase | undefined;
  for (const document of documents) {
    const entry = document.entries.find(
      (entry) => entry.parents.length > 1 && snapshot(index, document.subId, entry.revision).file,
    );
    if (entry) {
      merge = { name: 'merge', id: document.subId, revision: entry.revision, expectedStatus: 302 };
      break;
    }
  }
  let metadata: QueryCase | undefined;
  if (options.sourceRoot) {
    // Metadata and no-content merges need not have public rows.
    const repository = await readHistoryRepository(path.resolve(options.sourceRoot), descriptor.revision);
    try {
      const byRevision = new Map(repository.commits.map((commit) => [commit.revision, commit]));
      for (const commit of repository.commits) {
        if (!merge && commit.parents.length > 1) {
          const id = ids.find((id) => snapshot(index, id, commit.revision).file !== null);
          if (id) merge = { name: 'merge', id, revision: commit.revision, expectedStatus: 302 };
        }
        if (!metadata && commit.parents.length === 1) {
          const currentFiles = await repository.getFiles(commit.tree);
          const parentFiles = await repository.getFiles(byRevision.get(commit.parents[0]!)!.tree);
          for (const id of ids) {
            if (Object.hasOwn(index.items[id]!, commit.revision)) continue;
            const file = snapshot(index, id, commit.revision).file;
            if (!file) continue;
            const prefix = file.path.slice(0, file.path.lastIndexOf('/') + 1);
            if (
              currentFiles.get(prefix + 'info.json')?.oid !== parentFiles.get(prefix + 'info.json')?.oid ||
              currentFiles.get(prefix + '.meta.json')?.oid !== parentFiles.get(prefix + '.meta.json')?.oid
            ) {
              metadata = { name: 'metadata', id, revision: commit.revision, expectedStatus: 302 };
              break;
            }
          }
        }
        if (merge && metadata) break;
      }
    } finally {
      await repository.close();
    }
  }
  if (!merge) throw new Error('Query case unavailable: genuine merge (provide sourceRoot for no-event merges)');
  cases.push(merge);
  if (!metadata) throw new Error('Query case unavailable: genuine metadata-only manuscript change');
  cases.push(metadata);
  if (!missing) {
    let absentRevision = '0'.repeat(descriptor.revision.length);
    while (Object.hasOwn(index.firstParents, absentRevision)) {
      absentRevision = (BigInt('0x' + absentRevision) + 1n).toString(16).padStart(descriptor.revision.length, '0');
    }
    missing = { name: 'missing', id: firstId, revision: absentRevision, expectedStatus: 404 };
  }
  cases.push(missing, { name: 'latest', id: firstId, expectedStatus: 302 });
  const measured: HistoryQueryMeasurements['cases'] = [];
  for (const query of cases) {
    const { stdout } = await run(
      process.execPath,
      ['--no-experimental-strip-types', '--input-type=module', '-e', coldRequestScript],
      {
        cwd: root,
        windowsHide: true,
        timeout: 5000,
        maxBuffer: 1024 * 1024,
        env: {
          ...process.env,
          UPSTASH_REDIS_REST_URL: '',
          UPSTASH_REDIS_REST_TOKEN: '',
          HISTORY_QUERY_HANDLER: pathToFileURL(path.join(root, 'api/download.js')).href,
          HISTORY_QUERY_CASE: JSON.stringify(query),
        },
      },
    );
    const result = JSON.parse(stdout.trim()) as { bytesRead: number };
    if (
      !Number.isSafeInteger(result.bytesRead) ||
      result.bytesRead < 0 ||
      (query.name === 'latest' ? result.bytesRead !== 0 : result.bytesRead === 0)
    ) {
      throw new Error('Query cold-read instrumentation failed: ' + query.name);
    }
    measured.push({
      name: query.name,
      bytesRead: result.bytesRead,
      kind: query.name === 'latest' ? 'latest' : 'historical',
      cold: true,
      freshProcess: true,
    });
  }
  return { cases: measured, revision: descriptor.revision, generation: descriptor.generation };
}
