// @vitest-environment node
import { afterAll, beforeAll, expect, it } from 'vite-plus/test';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { buildArchiveHistory } from '../../data/archive-history.ts';
import { buildHistoryGeneration } from '../../data/archive-history-generation.ts';
import { readHistoryRepository } from '../../data/archive-history-git.ts';
import type { DownloadManifest } from '../../data/download-contract.js';
import { createHistoryFixture, type HistoryFixture } from '../helpers/archive-history-fixture.ts';
import { measureHistoryQueries } from '../../scripts/history-query-driver.ts';
import codecFixture from '../fixtures/archive-history-codec.json' with { type: 'json' };

const id = 'sub-100';
const secondId = 'sub-200';
const noFileId = 'sub-300';
const oldPath = '装置/旧 名/原稿 #1.litematic';
const movedPath = '装置/新 名/原稿 #1.litematic';
const renamedPath = '装置/新 名/改名 #1.litematic';
const zipPath = '装置/新 名/新稿 #2.zip';
// Keep the canonical codec pair frozen at archive 320382e.
const original = Buffer.from(codecFixture.original, 'base64');
const stored = Buffer.from(codecFixture.stored, 'base64');
const storedSha256 = '4df0d621a97d3412f4f88b5e6f710958538e36a1fb99be65914c5784ae8142fd';
const zipBytes = Buffer.from('historical ZIP bytes\x00\xff', 'latin1');
const secondOriginal = gzipSync(Buffer.from([10, 0, 0, 1, 0, 1, 65, 1, 0]));
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
let fixture: HistoryFixture;
let root = '';
let first = '';
let moved = '';
let renamed = '';
let replaced = '';
let metadata = '';
let deleted = '';
let merge = '';
let manifest: DownloadManifest;
let privateBytes = '';
let descriptorBytes = '';
let origin = '';
let upstreamOrigin = '';
let child: ChildProcessWithoutNullStreams | undefined;

// Exercise a real Node handler with localhost assets.
const serverScript = `
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
// This import intentionally exercises the fresh Node-only loading boundary.
const { default: handler } = await import(process.env.HISTORY_HANDLER);
let counters = 0;
async function serveAsset(req, res) {
  try {
    const url = new URL(req.url, 'http://localhost');
    const asset = JSON.parse(await readFile('assets.json', 'utf8'))[url.pathname];
    if (!asset) { res.statusCode = 404; res.end(); return; }
    const bytes = await readFile(path.resolve(asset));
    res.setHeader('Content-Length', bytes.length);
    res.end(req.method === 'HEAD' ? undefined : bytes);
  } catch { res.statusCode = 500; res.end(); }
}
const upstream = createServer(serveAsset);
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'POST' && url.pathname !== '/api/download') {
    // Local Redis REST boundary: never contact a real statistics service.
    counters++;
    let body = '';
    for await (const chunk of req) body += chunk;
    const commands = JSON.parse(body);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(Array.isArray(commands[0]) ? commands.map(() => ({ result: 1 })) : { result: 1 }));
  } else if (url.pathname === '/__counters') {
    res.end(String(counters));
  } else if (url.pathname === '/api/download') {
    const query = {};
    for (const key of new Set(url.searchParams.keys())) {
      const values = url.searchParams.getAll(key);
      query[key] = values.length === 1 ? values[0] : values;
    }
    req.query = query;
    try { await handler(req, res); } catch { res.statusCode = 500; res.end('Unhandled handler error'); }
  } else {
    await serveAsset(req, res);
  }
});
upstream.listen(0, '127.0.0.1', () => server.listen(0, '127.0.0.1', () => {
  process.env.UPSTASH_REDIS_REST_URL = 'http://127.0.0.1:' + server.address().port;
  process.env.UPSTASH_REDIS_REST_TOKEN = 'local-fixture-token';
  console.log(JSON.stringify({ api: server.address().port, upstream: upstream.address().port }));
}));
process.on('SIGTERM', () => {
  server.closeAllConnections();
  upstream.closeAllConnections();
  upstream.close();
  server.close(() => process.exit());
});
`;

async function startServer(): Promise<void> {
  child = spawn(process.execPath, ['--no-experimental-strip-types', '--input-type=module', '-e', serverScript], {
    cwd: root,
    env: {
      ...process.env,
      UPSTASH_REDIS_REST_URL: '',
      UPSTASH_REDIS_REST_TOKEN: '',
      HISTORY_HANDLER: pathToFileURL(path.join(root, 'api/download.js')).href,
    },
    stdio: 'pipe',
    windowsHide: true,
    timeout: 60_000,
  });
  const processChild = child;
  let errors = '';
  processChild.stderr.on('data', (data) => {
    errors += data;
  });
  const [data] = await Promise.race([
    once(processChild.stdout, 'data'),
    once(processChild, 'exit').then(([code]) => {
      throw new Error(`HTTP fixture exited ${code}: ${errors}`);
    }),
  ]);
  const ports: { api: number; upstream: number } = JSON.parse(String(data).trim());
  origin = `http://127.0.0.1:${ports.api}`;
  upstreamOrigin = `http://127.0.0.1:${ports.upstream}`;
}

async function stopServer(): Promise<void> {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const processChild = child;
  const stopped = once(processChild, 'exit');
  processChild.kill();
  await stopped;
  child = undefined;
}

function query(values: Record<string, string>): string {
  return '/api/download?' + new URLSearchParams(values).toString();
}

async function request(values: Record<string, string>, method = 'GET'): Promise<Response> {
  return fetch(origin + query(values), { method, redirect: 'manual' });
}

beforeAll(async () => {
  fixture = createHistoryFixture();
  root = await mkdtemp(path.join(tmpdir(), 'openst-history-http-'));
  for (const [folder, stable, bytes] of [
    ['装置/旧 名', id, stored],
    ['装置/另一稿', secondId, secondOriginal],
  ] as const) {
    fixture.write(`${folder}/.meta.json`, JSON.stringify({ id: stable }));
    fixture.write(`${folder}/info.json`, JSON.stringify({ name: folder, description: 'First description' }));
    fixture.write(`${folder}/${stable === id ? '原稿 #1' : '现稿'}.litematic`, bytes);
  }
  fixture.write('装置/无主文件/.meta.json', JSON.stringify({ id: noFileId }));
  fixture.write('装置/无主文件/info.json', JSON.stringify({ name: 'No primary file' }));
  first = fixture.commit('Initial manuscripts');
  fixture.git('mv', '装置/旧 名', '装置/新 名');
  moved = fixture.commit('Rename folder');
  fixture.git('mv', movedPath, renamedPath);
  renamed = fixture.commit('Rename primary file');
  fixture.git('rm', renamedPath);
  fixture.write(zipPath, zipBytes);
  replaced = fixture.commit('Change primary file type');
  fixture.write('装置/新 名/info.json', JSON.stringify({ name: 'Updated name', description: 'Metadata only' }));
  metadata = fixture.commit('Only metadata changed');
  fixture.git('branch', 'side');
  fixture.git('rm', '-r', '装置/新 名');
  deleted = fixture.commit('Delete manuscript');
  fixture.git('restore', '--source', metadata, '--', '装置/新 名');
  fixture.commit('Restore manuscript');
  fixture.git('checkout', '--quiet', 'side');
  fixture.write('README.txt', 'Unrelated branch content');
  fixture.commit('Unrelated side branch');
  fixture.git('checkout', '--quiet', 'main');
  fixture.git('merge', '--no-ff', '--no-commit', 'side');
  merge = fixture.commit('No-event manuscript merge');
  const repository = await readHistoryRepository(fixture.root, merge);
  const assets: Record<string, string> = {};
  try {
    manifest = { version: 1, revision: merge, revisions: {}, trees: {}, files: {} };
    for (const commit of repository.commits) {
      manifest.revisions[commit.revision] = commit.tree;
      const entries: Record<string, string> = manifest.trees[commit.tree] ?? {};
      manifest.trees[commit.tree] = entries;
      for (const [relative, file] of await repository.getFiles(commit.tree)) {
        if (!/\.(?:litematic|zip|rar)$/.test(relative)) continue;
        const source = await repository.readBlob(file.oid);
        const bytes = source.equals(stored) ? original : source;
        const sha256 = hash(bytes);
        const asset = path.join(root, 'assets', sha256);
        await mkdir(path.dirname(asset), { recursive: true });
        await writeFile(asset, bytes);
        if (relative.endsWith('.litematic')) {
          entries[relative] = file.oid;
          manifest.files[file.oid] = { sha256, size: bytes.length };
          const filename = path.posix.basename(relative);
          const encoded = encodeURIComponent(filename).replace(
            /[!'()*]/g,
            (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase(),
          );
          assets[`/downloads/${sha256}/${encoded}`] = asset;
        } else {
          const encoded = relative.split('/').map(encodeURIComponent).join('/');
          const raw = `https://raw.githubusercontent.com/OpenST-mc/archive/${commit.revision}/${encoded}`;
          assets[new URL(raw).pathname] = asset;
          assets[new URL('https://cdn.openstmc.com/' + raw.replace('https://', 'https:/')).pathname] = asset;
        }
      }
    }
    const build = await buildArchiveHistory(repository, manifest);
    const generated = buildHistoryGeneration(build);
    privateBytes = generated.downloads;
    descriptorBytes = JSON.stringify(generated.descriptor);
    await mkdir(path.join(root, 'data'), { recursive: true });
    await mkdir(path.join(root, 'api'), { recursive: true });
    await mkdir(path.join(root, 'archive/data/history', generated.descriptor.generation), { recursive: true });
    for (const [stable, document] of Object.entries(generated.documents)) {
      await writeFile(
        path.join(root, 'archive/data/history', generated.descriptor.generation, stable + '.json'),
        document,
      );
    }
    await writeFile(path.join(root, 'data/archive-history-downloads.json'), privateBytes);
    await writeFile(path.join(root, 'data/archive-history-generation.json'), descriptorBytes);
  } finally {
    await repository.close();
  }
  await writeFile(path.join(root, 'package.json'), '{"type":"module"}');
  await symlink(
    path.join(process.cwd(), 'node_modules'),
    path.join(root, 'node_modules'),
    process.platform === 'win32' ? 'junction' : 'dir',
  );
  for (const relative of [
    'api/download.js',
    'data/download-contract.js',
    'data/history-download-contract.js',
    'data/function-index.js',
  ]) {
    await cp(path.join(process.cwd(), relative), path.join(root, relative));
  }
  await writeFile(path.join(root, 'data/litematic-downloads.json'), JSON.stringify(manifest));
  await writeFile(
    path.join(root, 'data/function-index.json'),
    JSON.stringify({
      revision: merge,
      items: {
        [id]: { folderPath: '装置/新 名', filename: '新稿 #2.zip' },
        [secondId]: { folderPath: '装置/另一稿', filename: '现稿.litematic' },
        [noFileId]: { folderPath: '装置/无主文件' },
      },
      aliases: { 'known-folder': id },
    }),
  );
  await writeFile(path.join(root, 'assets.json'), JSON.stringify(assets));
  await startServer();
}, 15_000);

afterAll(async () => {
  await stopServer();
  fixture?.dispose();
  if (root) await rm(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
});

it('serves exact original bytes and historical Unicode filenames through GET/HEAD and legacy rev+path', async () => {
  const target = `/downloads/${hash(original)}/%E5%8E%9F%E7%A8%BF%20%231.litematic`;
  const requests: Array<Record<string, string>> = [
    { id, rev: first },
    { id: 'known-folder', rev: moved, raw: '1' },
    { rev: first, path: oldPath },
  ];
  for (const values of requests) {
    const redirected = await request(values);
    expect(redirected.status).toBe(302);
    expect(redirected.headers.get('location')).toBe(target);
    expect(redirected.headers.get('cache-control')).toBe('no-store');
    const file = await fetch(origin + query(values));
    expect(new URL(file.url).pathname).toBe(target);
    const bytes = Buffer.from(await file.arrayBuffer());
    expect(bytes.equals(original)).toBe(true);
    expect(hash(bytes)).not.toBe(storedSha256);
    const head = await request(values, 'HEAD');
    expect(head.status).toBe(302);
    expect(head.headers.get('location')).toBe(target);
    expect(await head.text()).toBe('');
  }
  const assetHead = await fetch(origin + target, { method: 'HEAD' });
  expect(assetHead.headers.get('content-length')).toBe(String(original.length));
  expect(await assetHead.text()).toBe('');
  const renamedTarget = `/downloads/${hash(original)}/%E6%94%B9%E5%90%8D%20%231.litematic`;
  const renameRedirect = await request({ id, rev: renamed });
  expect(renameRedirect.headers.get('location')).toBe(renamedTarget);
  const renameFile = await fetch(origin + query({ id, rev: renamed }));
  expect(new URL(renameFile.url).pathname).toBe(renamedTarget);
  expect(Buffer.from(await renameFile.arrayBuffer()).equals(original)).toBe(true);
});

it('also follows complete original-storage projection downloads without changing their bytes', async () => {
  const requests: Array<Record<string, string>> = [{ id: secondId, rev: first }, { id: secondId }];
  for (const values of requests) {
    const file = await fetch(origin + query(values));
    expect(file.status).toBe(200);
    expect(decodeURIComponent(new URL(file.url).pathname.split('/').at(-1)!)).toBe('现稿.litematic');
    expect(Buffer.from(await file.arrayBuffer()).equals(secondOriginal)).toBe(true);
    const head = await fetch(origin + query(values), { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(head.headers.get('content-length')).toBe(String(secondOriginal.length));
    expect(await head.text()).toBe('');
  }
});

it('pins exact revision downloads after type and metadata changes and no-event merges', async () => {
  const descriptor = JSON.parse(descriptorBytes);
  const document = JSON.parse(
    await readFile(path.join(root, 'archive/data/history', descriptor.generation, id + '.json'), 'utf8'),
  ) as { entries: Array<{ revision: string }> };
  expect(document.entries.some((entry) => [moved, renamed, metadata, merge].includes(entry.revision))).toBe(false);
  const privateIndex = JSON.parse(privateBytes);
  expect(Object.hasOwn(privateIndex.items[id], metadata)).toBe(false);
  expect(Object.hasOwn(privateIndex.items[id], merge)).toBe(false);
  for (const rev of [replaced, metadata, merge]) {
    const suffix = `${rev}/%E8%A3%85%E7%BD%AE/%E6%96%B0%20%E5%90%8D/%E6%96%B0%E7%A8%BF%20%232.zip`;
    for (const method of ['GET', 'HEAD']) {
      const cdn = await request({ id, rev }, method);
      expect(cdn.status).toBe(302);
      expect(cdn.headers.get('location')).toBe(
        'https://cdn.openstmc.com/https:/raw.githubusercontent.com/OpenST-mc/archive/' + suffix,
      );
      const raw = await request({ id, rev, raw: '1' }, method);
      expect(raw.status).toBe(302);
      expect(raw.headers.get('location')).toBe('https://raw.githubusercontent.com/OpenST-mc/archive/' + suffix);
      expect(await raw.text()).toBe('');
      // Replay only the approved authority to localhost.
      // Preserve the full encoded revision/path without using GitHub.
      for (const response of [cdn, raw]) {
        const location = new URL(response.headers.get('location')!);
        const file = await fetch(upstreamOrigin + location.pathname, { method });
        expect(file.status).toBe(200);
        expect(file.headers.get('content-length')).toBe(String(zipBytes.length));
        const bytes = Buffer.from(await file.arrayBuffer());
        if (method === 'HEAD') expect(bytes.byteLength).toBe(0);
        else expect(bytes.equals(zipBytes)).toBe(true);
      }
    }
  }
});

it('distinguishes missing snapshots, revisions and unknown aliases from malformed requests', async () => {
  const failures: Array<[Record<string, string>, number]> = [
    [{ id, rev: deleted }, 404],
    [{ id, rev: '0'.repeat(40) }, 404],
    [{ id: noFileId, rev: first }, 404],
    [{ id: noFileId }, 404],
    [{ id: 'unknown-alias', rev: first }, 404],
    [{ id: '__proto__', rev: first }, 404],
    [{ id: '../escape', rev: first }, 400],
    [{ id: 'bad\u007f', rev: first }, 400],
    [{ id, rev: first.slice(0, 8) }, 400],
    [{ id, rev: first, path: oldPath }, 400],
    [{ id, path: oldPath }, 400],
    [{ rev: first, path: '../escape.litematic' }, 400],
    [{ rev: first }, 400],
    [{}, 400],
    [{ id: 'unknown-alias' }, 404],
  ];
  for (const [values, status] of failures) {
    for (const method of ['GET', 'HEAD']) {
      const response = await request(values, method);
      expect(response.status).toBe(status);
      expect(response.headers.get('location')).toBeNull();
      const body = await response.text();
      if (method === 'HEAD') expect(body).toBe('');
      else expect(JSON.parse(body)).toEqual({ error: expect.any(String) });
    }
  }
  const repeated = await fetch(origin + query({ id, rev: first }) + '&rev=' + moved, { redirect: 'manual' });
  expect(repeated.status).toBe(400);
  const post = await request({ id, rev: first }, 'POST');
  expect(post.status).toBe(405);
  expect(post.headers.get('allow')).toBe('GET, HEAD');
});

it('does not count historical GETs or any HEAD, but still counts a latest GET', async () => {
  const before = Number(await (await fetch(origin + '/__counters')).text());
  expect((await request({ id, rev: first })).status).toBe(302);
  expect((await request({ id, rev: merge }, 'HEAD')).status).toBe(302);
  expect((await request({ id }, 'HEAD')).status).toBe(302);
  expect(Number(await (await fetch(origin + '/__counters')).text())).toBe(before);
  expect((await request({ id })).status).toBe(302);
  expect(Number(await (await fetch(origin + '/__counters')).text())).toBe(before + 1);
});

it('fails closed on corrupt private metadata while the same process still serves latest downloads', async () => {
  type MutableIndex = {
    version: number;
    generation: string;
    firstParents: Record<string, string | null>;
    items: Record<string, Record<string, { path: string; filename: string; size: number; sha256: string }>>;
  };
  const mutations: Array<(index: MutableIndex) => void> = [
    (index) => {
      index.generation = '0'.repeat(64);
    },
    (index) => {
      index.version = 2;
    },
    (index) => {
      delete index.items[id];
    },
    (index) => {
      index.firstParents[first] = merge;
    },
    (index) => {
      index.firstParents[first] = '0'.repeat(40);
    },
    (index) => {
      index.items[id]![first]!.path = '../unsafe.litematic';
    },
    (index) => {
      index.items[id]![first]!.filename = 'wrong.litematic';
    },
    (index) => {
      index.items[id]![first]!.size = -1;
    },
    (index) => {
      index.items[id]![first]!.sha256 = 'not-a-hash';
    },
  ];
  try {
    for (const mutate of mutations) {
      await stopServer();
      const index = JSON.parse(privateBytes);
      mutate(index);
      await writeFile(path.join(root, 'data/archive-history-downloads.json'), JSON.stringify(index));
      await startServer();
      for (const method of ['GET', 'HEAD']) {
        const historical = await request({ id, rev: first }, method);
        expect(historical.status).toBe(503);
        if (method === 'HEAD') expect(await historical.text()).toBe('');
        const latest = await request({ id }, method);
        expect(latest.status).toBe(302);
        expect(latest.headers.get('location')).toContain(merge + '/');
      }
    }
    await stopServer();
    await writeFile(path.join(root, 'data/archive-history-downloads.json'), '{broken JSON');
    await startServer();
    expect((await request({ id, rev: first })).status).toBe(503);
    expect((await request({ id })).status).toBe(302);
    // Invalid data must not poison the generation cache.
    await writeFile(path.join(root, 'data/archive-history-downloads.json'), privateBytes);
    expect((await request({ id, rev: first })).status).toBe(302);
    await stopServer();
    const descriptor = JSON.parse(descriptorBytes);
    descriptor.revision = first;
    await writeFile(path.join(root, 'data/archive-history-generation.json'), JSON.stringify(descriptor));
    await startServer();
    expect((await request({ id, rev: first })).status).toBe(503);
    expect((await request({ id })).status).toBe(302);
  } finally {
    await stopServer();
    await writeFile(path.join(root, 'data/archive-history-downloads.json'), privateBytes);
    await writeFile(path.join(root, 'data/archive-history-generation.json'), descriptorBytes);
    await startServer();
  }
}, 15_000);

it('starts and serves current downloads even when the history runtime module is missing', async () => {
  await stopServer();
  const helper = path.join(root, 'data/history-download-contract.js');
  try {
    await rm(helper);
    await startServer();
    for (const method of ['GET', 'HEAD']) {
      const current = await request({ id }, method);
      expect(current.status).toBe(302);
      const historical = await request({ id, rev: first }, method);
      expect(historical.status).toBe(503);
      if (method === 'HEAD') expect(await historical.text()).toBe('');
    }
  } finally {
    await stopServer();
    await cp(path.join(process.cwd(), 'data/history-download-contract.js'), helper);
    await startServer();
  }
});

it('never falls back to stored or raw litematic bytes when exact manifest association or hashes fail', async () => {
  try {
    for (const corruption of ['revision', 'path', 'hash', 'size']) {
      await stopServer();
      const broken: DownloadManifest = JSON.parse(JSON.stringify(manifest));
      if (corruption === 'revision') delete broken.revisions[first];
      if (corruption === 'path') delete broken.trees[broken.revisions[first]!]![oldPath];
      const blob = manifest.trees[manifest.revisions[first]!]![oldPath]!;
      if (corruption === 'hash') broken.files[blob]!.sha256 = '0'.repeat(64);
      if (corruption === 'size') broken.files[blob]!.size++;
      await writeFile(path.join(root, 'data/litematic-downloads.json'), JSON.stringify(broken));
      await startServer();
      for (const method of ['GET', 'HEAD']) {
        const response = await request({ id, rev: first, raw: '1' }, method);
        expect(response.status).toBe(503);
        expect(response.headers.get('location')).toBeNull();
        if (method === 'HEAD') expect(await response.text()).toBe('');
      }
      expect((await request({ id })).status).toBe(302);
    }
  } finally {
    await stopServer();
    await writeFile(path.join(root, 'data/litematic-downloads.json'), JSON.stringify(manifest));
    await startServer();
  }
}, 10_000);

it('refuses to pretend a no-event merge is measured without public or source graph evidence', async () => {
  await expect(measureHistoryQueries({ candidateRoot: root })).rejects.toThrow('Query case unavailable: genuine merge');
});

it('measures real cold private reads in fresh HTTP handler processes and leaves latest at zero', async () => {
  const measurements = await measureHistoryQueries({ candidateRoot: root, sourceRoot: fixture.root });
  expect(measurements.revision).toBe(merge);
  expect(measurements.generation).toBe(JSON.parse(descriptorBytes).generation);
  const expectedBytes = Buffer.byteLength(privateBytes) + Buffer.byteLength(descriptorBytes);
  expect(measurements.cases.map((entry) => entry.name)).toEqual([
    'first',
    'deepest',
    'merge',
    'metadata',
    'missing',
    'latest',
  ]);
  for (const entry of measurements.cases) {
    expect(entry.cold).toBe(true);
    expect(entry.freshProcess).toBe(true);
    expect(entry.bytesRead).toBe(entry.kind === 'latest' ? 0 : expectedBytes);
  }
}, 10_000);
