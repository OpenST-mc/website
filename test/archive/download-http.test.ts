// @vitest-environment node
import { afterAll, beforeAll, expect, it, vi } from 'vite-plus/test';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { downloadMiddleware } from '../../scripts/download-middleware.ts';
import type { DownloadManifest } from '../../data/download-contract.ts';

const root = process.cwd();
execFileSync(process.execPath, ['data/build.ts']);
const manifest: DownloadManifest = JSON.parse(readFileSync('data/litematic-downloads.json', 'utf8'));
const database: { sub_id: string; id: string; category: string; filename: string }[] = JSON.parse(
  readFileSync('archive/data/database.json', 'utf8'),
);
const server = createServer(downloadMiddleware(root, path.join(root, 'content/.cache/litematic/downloads/assets')));
let origin = '';

beforeAll(async () => {
  vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing local server address');
  origin = 'http://127.0.0.1:' + address.port;
});

afterAll(async () => {
  vi.unstubAllEnvs();
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
});

async function expectOriginal(
  url: string,
  relative: string,
  expected: { sha256: string; size: number },
): Promise<void> {
  const response = await fetch(origin + url);
  expect(response.status).toBe(200);
  expect(response.redirected).toBe(true);
  const bytes = Buffer.from(await response.arrayBuffer());
  expect(bytes.length).toBe(expected.size);
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(expected.sha256);
  expect(bytes.subarray(0, 8).toString()).not.toBe('OSTLTM01');
  const disposition = response.headers.get('content-disposition') ?? '';
  expect(decodeURIComponent(disposition.split("UTF-8''")[1] ?? '')).toBe(relative.split('/').at(-1));
  expect(response.headers.get('x-content-sha256')).toBe(expected.sha256);
}

it('downloads every current litematic through the actual API and static route', async () => {
  const tree = manifest.trees[manifest.revisions[manifest.revision]!]!;
  for (const item of database.filter((entry) => entry.filename.toLowerCase().endsWith('.litematic'))) {
    const relative = item.category + '/' + item.id + '/' + item.filename;
    const file = manifest.files[tree[relative]!]!;
    expect(file).toBeDefined();
    await expectOriginal('/api/download?id=' + encodeURIComponent(item.sub_id), relative, file);
  }
}, 30_000);

it('downloads every unique reachable historical Git blob with its original filename', async () => {
  const seen = new Set<string>();
  for (const [revision, tree] of Object.entries(manifest.revisions)) {
    for (const [relative, blob] of Object.entries(manifest.trees[tree]!)) {
      if (seen.has(blob)) continue;
      seen.add(blob);
      await expectOriginal(
        '/api/download?' + new URLSearchParams({ rev: revision, path: relative }),
        relative,
        manifest.files[blob]!,
      );
    }
  }
  expect(seen.size).toBe(Object.keys(manifest.files).length);
}, 30_000);

it('keeps aliases/raw original and serves HEAD without a body', async () => {
  const item = database.find((entry) => entry.filename.toLowerCase().endsWith('.litematic'))!;
  const relative = item.category + '/' + item.id + '/' + item.filename;
  const tree = manifest.trees[manifest.revisions[manifest.revision]!]!;
  const file = manifest.files[tree[relative]!]!;
  await expectOriginal('/api/download?' + new URLSearchParams({ id: item.id, raw: '1' }), relative, file);
  const head = await fetch(origin + '/api/download?id=' + item.sub_id, { method: 'HEAD' });
  expect(head.status).toBe(200);
  expect(head.headers.get('content-length')).toBe(String(file.size));
  expect((await head.arrayBuffer()).byteLength).toBe(0);
});

it('rejects unpublished history, traversal, ambiguous parameters and unsupported methods', async () => {
  for (const [query, status] of [
    [new URLSearchParams({ rev: '0'.repeat(40), path: 'old.litematic' }), 404],
    [new URLSearchParams({ rev: manifest.revision, path: '../old.litematic' }), 400],
    [new URLSearchParams({ rev: manifest.revision, path: 'old.litematic', id: 'sub-1' }), 400],
    [new URLSearchParams({ rev: manifest.revision }), 400],
  ] as const) {
    expect((await fetch(origin + '/api/download?' + query)).status).toBe(status);
  }
  expect((await fetch(origin + '/api/download?id=x&id=y')).status).toBe(400);
  expect((await fetch(origin + '/api/download?id=x', { method: 'POST' })).status).toBe(405);
});
