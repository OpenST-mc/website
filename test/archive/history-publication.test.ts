// @vitest-environment node
import { afterEach, expect, it } from 'vite-plus/test';
import fs from 'node:fs';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHistoryFixture, type HistoryFixture } from '../helpers/archive-history-fixture.ts';
import { readHistoryRepository } from '../../data/archive-history-git.ts';
import { buildArchiveHistory } from '../../data/archive-history.ts';
import {
  activateHistoryArtifacts,
  stageArchiveHistory,
  verifyHistoryPublication,
} from '../../scripts/prepare-archive-history.ts';
import { archiveContentMiddleware } from '../../scripts/download-middleware.ts';
import { isPublicArchiveEntry } from '../../scripts/static-files.ts';

const roots: string[] = [];
const fixtures: HistoryFixture[] = [];
function temporary(): string {
  const root = fs.mkdtempSync(path.join(tmpdir(), 'openst-history-publication-'));
  roots.push(root);
  return root;
}
afterEach(() => {
  for (const fixture of fixtures.splice(0)) fixture.dispose();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});
async function publication() {
  const fixture = createHistoryFixture();
  fixtures.push(fixture);
  fixture.write('one/info.json', JSON.stringify({ name: 'One', tags: [] }));
  fixture.write('one/.meta.json', JSON.stringify({ id: 'sub-1' }));
  fixture.write('one/main.zip', 'original');
  fixture.commit('Original');
  const reader = await readHistoryRepository(fixture.root);
  const root = temporary();
  try {
    const model = await buildArchiveHistory(reader);
    const staged = stageArchiveHistory(root, model, ['sub-1']);
    activateHistoryArtifacts(root, staged, {
      'data/function-index.json': JSON.stringify({ revision: model.revision, items: { 'sub-1': {} } }),
      'data/litematic-downloads.json': JSON.stringify({
        version: 1,
        revision: model.revision,
        revisions: {},
        trees: {},
        files: {},
      }),
      'archive/data/database.json': JSON.stringify([{ sub_id: 'sub-1' }]),
    });
    const output = temporary();
    fs.cpSync(path.join(root, 'archive'), path.join(output, 'archive'), { recursive: true });
    return { root, output, descriptor: staged.descriptor };
  } finally {
    await reader.close();
  }
}

it('verifies complete public histories with matching catalog and private metadata', async () => {
  const { root, output } = await publication();
  expect(verifyHistoryPublication(root, output)).toEqual([]);
});

it('rejects a mixed source revision even when every history document exists', async () => {
  const { root, output } = await publication();
  const filename = path.join(root, 'data/litematic-downloads.json');
  const manifest = JSON.parse(fs.readFileSync(filename, 'utf8'));
  manifest.revision = 'f'.repeat(40);
  fs.writeFileSync(filename, JSON.stringify(manifest));
  expect(verifyHistoryPublication(root, output)).toContain('History metadata mixes source generations');
});

it('rejects missing histories and unreferenced generations or files', async () => {
  const { root, output, descriptor } = await publication();
  const history = path.join(output, 'archive/data/history');
  fs.mkdirSync(path.join(history, 'f'.repeat(64)));
  expect(verifyHistoryPublication(root, output)).toContain('Unreferenced history generations were published');
  const filename = path.join(history, descriptor.generation, 'sub-1.json');
  fs.rmSync(filename);
  expect(
    verifyHistoryPublication(root, output).some((failure) => failure.includes('missing or unreferenced files')),
  ).toBe(true);
});

it('rejects catalog drift and copied history bytes from another generation', async () => {
  const { root, output, descriptor } = await publication();
  fs.writeFileSync(path.join(output, 'archive/data/database.json'), JSON.stringify([{ sub_id: 'sub-2' }]));
  const filename = path.join(output, 'archive/data/history', descriptor.generation, 'sub-1.json');
  const document = JSON.parse(fs.readFileSync(filename, 'utf8'));
  document.entries[0].subject = 'Tampered subject';
  fs.writeFileSync(filename, JSON.stringify(document));
  const failures = verifyHistoryPublication(root, output);
  expect(failures).toContain('Published catalog and complete histories differ');
  expect(failures).toContain('Published history bytes differ: sub-1');
});

it('serves pinned public files but not tools, Git internals or traversal', async () => {
  const root = temporary();
  const source = path.join(root, 'candidate');
  fs.mkdirSync(path.join(source, 'one'), { recursive: true });
  fs.mkdirSync(path.join(source, 'cmd'), { recursive: true });
  fs.writeFileSync(path.join(source, 'one/preview + space.png'), 'original preview');
  fs.writeFileSync(path.join(source, 'cmd/private.js'), 'private');
  const privateData = path.join(root, 'private/data');
  fs.mkdirSync(privateData, { recursive: true });
  fs.writeFileSync(path.join(privateData, 'archive-history-downloads.json'), 'private index');
  fs.symlinkSync(
    path.dirname(privateData),
    path.join(source, 'one/site'),
    process.platform === 'win32' ? 'junction' : 'dir',
  );
  expect(isPublicArchiveEntry(root, source, path.join(source, 'one/site/data/archive-history-downloads.json'))).toBe(
    false,
  );
  expect(isPublicArchiveEntry(root, source, path.join(source, 'one/preview + space.png/missing'))).toBe(false);
  const middleware = archiveContentMiddleware(root, source);
  const server = createServer((request, response) =>
    middleware(request, response, () => {
      response.statusCode = 404;
      response.end();
    }),
  );
  const listening = once(server, 'listening');
  server.listen(0, '127.0.0.1');
  await listening;
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing local server address');
  const origin = `http://127.0.0.1:${address.port}`;
  try {
    const url = `${origin}/content/one/preview%20%2B%20space.png`;
    const response = await fetch(url);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(await response.text()).toBe('original preview');
    const head = await fetch(url, { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect((await head.arrayBuffer()).byteLength).toBe(0);
    for (const relative of [
      'cmd/private.js',
      '.git/config',
      'one%2f..%2f..%2fprivate.txt',
      'one/site/data/archive-history-downloads.json',
      'one/preview%20%2B%20space.png/missing',
      'one/preview%20%2B%20space.png/missing/descendant',
    ]) {
      for (const method of ['GET', 'HEAD']) {
        const denied = await fetch(`${origin}/content/${relative}`, { method });
        expect(denied.status).toBe(404);
        expect((await denied.arrayBuffer()).byteLength).toBe(0);
      }
    }
  } finally {
    const closed = once(server, 'close');
    server.closeAllConnections();
    server.close();
    await closed;
  }
});
