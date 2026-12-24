// @vitest-environment node
import { afterEach, expect, it, vi } from 'vite-plus/test';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHistoryFixture, type HistoryFixture } from '../helpers/archive-history-fixture.ts';
import { readHistoryRepository } from '../../data/archive-history-git.ts';
import { buildArchiveHistory } from '../../data/archive-history.ts';
import { materializeArchiveOriginals } from '../../scripts/prepare-archive.ts';
import {
  activateHistoryArtifacts,
  lockArchiveBuild,
  stageArchiveHistory,
} from '../../scripts/prepare-archive-history.ts';

const fixtures: HistoryFixture[] = [];
const outputs: string[] = [];
function fixture(): HistoryFixture {
  const value = createHistoryFixture();
  fixtures.push(value);
  value.write('one/info.json', JSON.stringify({ name: 'One', tags: [] }));
  value.write('one/.meta.json', JSON.stringify({ id: 'sub-1' }));
  value.write('one/main.zip', 'original');
  value.commit('Create manuscript');
  return value;
}
function output(): string {
  const root = fs.mkdtempSync(path.join(tmpdir(), 'openst-history-build-'));
  outputs.push(root);
  return root;
}
async function build(value: HistoryFixture) {
  const reader = await readHistoryRepository(value.root);
  try {
    return await buildArchiveHistory(reader);
  } finally {
    await reader.close();
  }
}
afterEach(() => {
  vi.restoreAllMocks();
  for (const value of fixtures.splice(0)) value.dispose();
  for (const root of outputs.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

it('repeats a complete immutable generation without changing its bytes', async () => {
  const value = fixture();
  const root = output();
  const model = await build(value);
  const first = stageArchiveHistory(root, model, ['sub-1']);
  activateHistoryArtifacts(root, first);
  const descriptor = fs.readFileSync(path.join(root, 'data/archive-history-generation.json'), 'utf8');
  const next = stageArchiveHistory(root, model, ['sub-1']);
  activateHistoryArtifacts(root, next);
  expect(next.descriptor).toEqual(first.descriptor);
  expect(fs.readFileSync(path.join(root, 'data/archive-history-generation.json'), 'utf8')).toBe(descriptor);
  expect(fs.readdirSync(path.join(root, 'archive/data/history'))).toEqual([first.descriptor.generation]);
});

it('does not activate partial manuscript histories', async () => {
  const value = fixture();
  const root = output();
  const model = await build(value);
  expect(() => stageArchiveHistory(root, model, ['sub-1', 'sub-2'])).toThrow('complete manuscript histories differ');
  expect(fs.existsSync(path.join(root, 'data/archive-history-generation.json'))).toBe(false);
});

it('rejects corrupted immutable public artifacts before replacing active metadata', async () => {
  const value = fixture();
  const root = output();
  const model = await build(value);
  const staged = stageArchiveHistory(root, model, ['sub-1']);
  activateHistoryArtifacts(root, staged);
  const old = fs.readFileSync(path.join(root, 'data/archive-history-generation.json'), 'utf8');
  fs.writeFileSync(path.join(root, 'archive/data/history', staged.descriptor.generation, 'sub-1.json'), '{}');
  expect(() => stageArchiveHistory(root, model, ['sub-1'])).toThrow('immutable history generation differs');
  expect(fs.readFileSync(path.join(root, 'data/archive-history-generation.json'), 'utf8')).toBe(old);
});

it('rejects extra files and damaged private generation data', async () => {
  const value = fixture();
  const root = output();
  const model = await build(value);
  const staged = stageArchiveHistory(root, model, ['sub-1']);
  const generation = path.join(root, 'archive/data/history', staged.descriptor.generation);
  fs.writeFileSync(path.join(generation, 'unreferenced.json'), '{}');
  expect(() => stageArchiveHistory(root, model, ['sub-1'])).toThrow('immutable history generation is incomplete');
  fs.rmSync(path.join(generation, 'unreferenced.json'));
  fs.writeFileSync(
    path.join(root, '.cache/archive-history/generations', staged.descriptor.generation, 'downloads.json'),
    '{}',
  );
  expect(() => stageArchiveHistory(root, model, ['sub-1'])).toThrow('immutable private history generation differs');
});

it('restores previous complete metadata when descriptor activation fails', async () => {
  const value = fixture();
  const root = output();
  const first = stageArchiveHistory(root, await build(value), ['sub-1']);
  activateHistoryArtifacts(root, first, { 'data/function-index.json': 'previous index' });
  const before = fs.readFileSync(path.join(root, 'data/archive-history-downloads.json'), 'utf8');
  value.write('one/main.zip', 'new archive bytes');
  value.commit('Change file');
  const next = stageArchiveHistory(root, await build(value), ['sub-1']);
  const rename = fs.renameSync;
  vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
    if (String(to).endsWith('archive-history-generation.json')) throw new Error('injected disk failure');
    return rename(from, to);
  });
  expect(() => activateHistoryArtifacts(root, next, { 'data/function-index.json': 'new index' })).toThrow(
    'injected disk failure',
  );
  expect(fs.readFileSync(path.join(root, 'data/function-index.json'), 'utf8')).toBe('previous index');
  expect(fs.readFileSync(path.join(root, 'data/archive-history-downloads.json'), 'utf8')).toBe(before);
  expect(JSON.parse(fs.readFileSync(path.join(root, 'data/archive-history-generation.json'), 'utf8'))).toEqual(
    first.descriptor,
  );
});

it('materializes a missing long Unicode original from the exported byte asset', () => {
  const root = output();
  const relative = `${'目录'.repeat(12)}/${'原文件 '.repeat(12)}original.litematic`;
  const original = Buffer.from([31, 139, 8, 0, 0, 0, 0, 0, 0, 3]);
  const sha256 = createHash('sha256').update(original).digest('hex');
  const revision = 'a'.repeat(40);
  const blob = 'b'.repeat(40);
  const assets = path.join(root, '.cache/litematic/downloads/assets');
  fs.mkdirSync(assets, { recursive: true });
  fs.writeFileSync(path.join(assets, sha256), original);
  materializeArchiveOriginals(root, {
    version: 1,
    revision,
    revisions: { [revision]: 'tree' },
    trees: { tree: { [relative]: blob } },
    files: { [blob]: { sha256, size: original.length } },
  });
  expect(fs.readFileSync(path.join(root, relative))).toEqual(original);
});

it('admits only one writer without deleting another build lock', () => {
  const root = output();
  const release = lockArchiveBuild(root);
  expect(() => lockArchiveBuild(root)).toThrow();
  release();
  const next = lockArchiveBuild(root);
  next();
  expect(fs.existsSync(path.join(root, '.cache/archive-history/writer.lock'))).toBe(false);
});
