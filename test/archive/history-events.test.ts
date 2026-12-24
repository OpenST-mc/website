// @vitest-environment node
import { afterEach, expect, it } from 'vite-plus/test';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';
import { createHistoryFixture, type HistoryFixture } from '../helpers/archive-history-fixture.ts';
import { readHistoryRepository } from '../../data/archive-history-git.ts';
import { buildArchiveHistory } from '../../data/archive-history.ts';
import type { DownloadManifest } from '../../data/download-contract.js';

const fixtures: HistoryFixture[] = [];
function fixture(): HistoryFixture {
  const value = createHistoryFixture();
  fixtures.push(value);
  return value;
}
function info(value: HistoryFixture, description = 'Base', name = 'Example'): void {
  value.write('one/info.json', JSON.stringify({ name, description, author: 'Builder', tags: ['b', 'a'] }));
}
function manuscript(value: HistoryFixture): void {
  info(value);
  value.write('one/.meta.json', JSON.stringify({ id: 'sub-1' }));
  value.write('one/main.zip', 'first original archive');
  value.write('one/preview.webp', 'only original preview');
}
async function history(value: HistoryFixture, originals?: DownloadManifest) {
  const reader = await readHistoryRepository(value.root);
  try {
    return await buildArchiveHistory(reader, originals);
  } finally {
    await reader.close();
  }
}
afterEach(() => {
  for (const value of fixtures.splice(0)) value.dispose();
});

it('keeps independent file histories without recording another manuscript metadata edit', async () => {
  const value = fixture();
  manuscript(value);
  value.write('two/info.json', JSON.stringify({ name: 'Two', author: 'Other', tags: [] }));
  value.write('two/.meta.json', JSON.stringify({ id: 'sub-2' }));
  value.write('two/main.rar', 'second original archive');
  const root = value.commit('Create two');
  info(value, 'Changed description');
  value.write('two/main.rar', 'changed second archive');
  const changed = value.commit('Change two independently');
  const result = await history(value);
  expect(result.histories['sub-1']?.entries.map((entry) => [entry.revision, entry.changes])).toEqual([
    [root, ['created']],
  ]);
  expect(result.histories['sub-2']?.entries[0]).toMatchObject({ revision: changed, changes: ['file'] });
  expect(result.downloads.items['sub-1']?.[changed]).toBeUndefined();
  expect(result.downloads.firstParents[changed]).toBe(root);
});

it('ignores metadata and source previews as well as generated derivatives', async () => {
  const value = fixture();
  manuscript(value);
  const root = value.commit('Original');
  value.write('one/info.json', '{"tags":["a","b"],"author":"Builder","description":"Base","name":"Example"}\n');
  value.write('one/thumb.webp', 'new derived thumbnail');
  value.write('one/responsive-new/display.webp', 'new derived image');
  value.commit('Regenerate only');
  value.write(
    'one/info.json',
    JSON.stringify({
      name: 'Renamed manuscript',
      author: 'Another author',
      description: 'New description',
      tags: ['different'],
    }),
  );
  value.commit('Edit metadata without changing the archive');
  value.write('one/preview.webp', 'new original preview');
  value.commit('Edit original preview');
  const result = await history(value);
  expect(result.histories['sub-1']?.entries.map((entry) => [entry.revision, entry.changes])).toEqual([
    [root, ['created']],
  ]);
  expect(Object.values(result.sourcePreviews)).toHaveLength(2);
});

it('keeps original filenames through moves, replacement and file type changes', async () => {
  const value = fixture();
  manuscript(value);
  const first = value.commit('ZIP original');
  value.git('mv', 'one/main.zip', 'one/new name.rar');
  const renamed = value.commit('Rename primary type');
  value.git('mv', 'one', 'moved');
  const moved = value.commit('Move manuscript');
  const result = await history(value);
  expect(result.downloads.items['sub-1']?.[first]?.filename).toBe('main.zip');
  expect(result.downloads.items['sub-1']?.[renamed]?.filename).toBe('new name.rar');
  expect(result.downloads.items['sub-1']?.[moved]?.path).toBe('moved/new name.rar');
  expect(result.histories['sub-1']?.entries.map((entry) => entry.revision)).toEqual([first]);
});

it('records a move when the original archive bytes also change', async () => {
  const value = fixture();
  manuscript(value);
  const first = value.commit('Original');
  value.git('mv', 'one', 'moved');
  value.write('moved/main.zip', 'changed original archive');
  const changed = value.commit('Move and edit archive');
  const result = await history(value);
  expect(result.histories['sub-1']?.entries.map((entry) => [entry.revision, entry.changes])).toEqual([
    [changed, ['file']],
    [first, ['created']],
  ]);
  expect(result.histories['sub-1']?.entries[0]?.download?.sha256).toBe(
    createHash('sha256').update('changed original archive').digest('hex'),
  );
  expect(result.downloads.items['sub-1']?.[changed]?.path).toBe('moved/main.zip');
});

it('allows an empty file history and distinguishes first attachment from restoration', async () => {
  const value = fixture();
  info(value);
  value.write('one/.meta.json', JSON.stringify({ id: 'sub-1' }));
  value.commit('Metadata without an archive');
  expect((await history(value)).histories['sub-1']?.entries).toEqual([]);
  value.write('one/main.zip', 'first original archive');
  const created = value.commit('First attached file');
  rmSync(path.join(value.root, 'one/main.zip'));
  const deleted = value.commit('Remove attached file');
  value.write('one/main.zip', 'first original archive');
  const restored = value.commit('Restore attached file');
  expect((await history(value)).histories['sub-1']?.entries.map((entry) => [entry.revision, entry.kind])).toEqual([
    [restored, 'restored'],
    [deleted, 'deleted'],
    [created, 'created'],
  ]);
});

it('represents deletion, absence of a primary file, and explicit restoration without latest substitution', async () => {
  const value = fixture();
  manuscript(value);
  const first = value.commit('Original');
  rmSync(path.join(value.root, 'one/main.zip'));
  const noFile = value.commit('Remove primary file');
  rmSync(path.join(value.root, 'one'), { recursive: true });
  value.commit('Delete manuscript');
  manuscript(value);
  const restored = value.commit('Restore manuscript');
  const result = await history(value);
  expect(result.histories['sub-1']?.entries.map((entry) => [entry.revision, entry.kind])).toEqual([
    [restored, 'restored'],
    [noFile, 'deleted'],
    [first, 'created'],
  ]);
  expect(result.histories['sub-1']?.entries.find((entry) => entry.revision === noFile)?.download).toBeNull();
  expect(result.downloads.items['sub-1']?.[noFile]).toBeNull();
});

it('retains revert and reapplication as distinct real commits', async () => {
  const value = fixture();
  manuscript(value);
  value.commit('Original');
  value.write('one/main.zip', 'changed archive');
  const edit = value.commit('Edit archive');
  value.write('one/main.zip', 'first original archive');
  const revert = value.commit('Revert archive');
  value.write('one/main.zip', 'changed archive');
  const again = value.commit('Reapply archive');
  expect((await history(value)).histories['sub-1']?.entries.slice(0, 3).map((entry) => entry.revision)).toEqual([
    again,
    revert,
    edit,
  ]);
});

it('does not duplicate an ordinary merge while preserving side-branch changes', async () => {
  const value = fixture();
  manuscript(value);
  const root = value.commit('Original');
  value.git('branch', 'side', root);
  value.write('one/main.zip', 'Main archive edit');
  const main = value.commit('Main edit');
  value.git('checkout', '--quiet', 'side');
  value.write('one/main.zip', 'Side file edit');
  const side = value.commit('Side archive');
  value.git('checkout', '--quiet', 'main');
  value.git('merge', '--no-ff', '--strategy=ours', 'side', '--message', 'Merge unchanged result');
  const merge = value.git('rev-parse', 'HEAD');
  const result = await history(value);
  const revisions = result.histories['sub-1']!.entries.map((entry) => entry.revision);
  expect(revisions).toContain(main);
  expect(revisions).toContain(side);
  expect(revisions).not.toContain(merge);
  expect(new Set(revisions).size).toBe(revisions.length);
  expect(result.downloads.firstParents[merge]).toBe(main);
});

it('omits a metadata combination merge when its archive already matches another parent', async () => {
  const value = fixture();
  manuscript(value);
  const root = value.commit('Original');
  value.git('branch', 'side', root);
  info(value, 'Main');
  const main = value.commit('Main description');
  value.git('checkout', '--quiet', 'side');
  value.write('one/main.zip', 'side archive');
  const side = value.commit('Side file');
  value.git('checkout', '--quiet', 'main');
  value.git('merge', '--no-ff', '--no-commit', 'side');
  const merge = value.commit('Combine parent results');
  const result = await history(value);
  expect(result.histories['sub-1']?.entries.map((entry) => entry.revision)).toEqual([side, root]);
  expect(result.downloads.firstParents[merge]).toBe(main);
  expect(result.downloads.items['sub-1']?.[merge]?.sha256).toBe(
    createHash('sha256').update('side archive').digest('hex'),
  );
});

it('suppresses a merge equal to its non-first parent but keeps its exact download snapshot', async () => {
  const value = fixture();
  manuscript(value);
  const root = value.commit('Original');
  value.git('branch', 'side', root);
  info(value, 'Main');
  value.commit('Main description');
  value.git('checkout', '--quiet', 'side');
  value.write('one/main.zip', 'side archive');
  const side = value.commit('Side file');
  value.git('checkout', '--quiet', 'main');
  value.git('merge', '--no-ff', '--no-commit', 'side');
  info(value);
  const merge = value.commit('Use side result');
  const result = await history(value);
  expect(result.histories['sub-1']?.entries.some((entry) => entry.revision === merge)).toBe(false);
  expect(result.downloads.items['sub-1']?.[merge]?.sha256).toBe(result.downloads.items['sub-1']?.[side]?.sha256);
});

it('ignores hidden backup archives when selecting the downloadable primary file', async () => {
  const value = fixture();
  manuscript(value);
  value.write('one/.backup.zip', 'private backup, not the primary file');
  value.commit('Source with a hidden backup');
  const result = await history(value);
  expect(result.histories['sub-1']?.entries[0]?.download?.filename).toBe('main.zip');
  expect(Object.values(result.downloads.items['sub-1']!).some((file) => file?.filename.startsWith('.'))).toBe(false);
});

it('retains original preview identity evidence without adding preview-only file versions', async () => {
  const value = fixture();
  manuscript(value);
  const selected = `preview${String.fromCodePoint(0x1f600)}.png`;
  const other = 'preview\uFF10.png';
  value.write(`one/${selected}`, 'selected original');
  value.write(`one/${other}`, 'other original');
  const root = value.commit('Multiple source previews');
  value.write(`one/${selected}`, 'changed selected original');
  value.commit('Edit actual source preview');
  const result = await history(value);
  expect(result.histories['sub-1']?.entries.map((entry) => entry.revision)).toEqual([root]);
  expect(Object.values(result.sourcePreviews).every((preview) => !preview.path.endsWith(other))).toBe(true);
});

it('keeps a merge resolution distinct from each parent', async () => {
  const value = fixture();
  manuscript(value);
  const root = value.commit('Original');
  value.git('branch', 'side', root);
  value.write('one/main.zip', 'Main archive');
  const main = value.commit('Main archive');
  value.git('checkout', '--quiet', 'side');
  value.write('one/main.zip', 'Side archive');
  const side = value.commit('Side archive');
  value.git('checkout', '--quiet', 'main');
  expect(() => value.git('merge', '--no-ff', '--no-commit', 'side')).toThrow();
  value.write('one/main.zip', 'Resolved archive');
  const merge = value.commit('Resolve archive');
  const result = await history(value);
  const entries = result.histories['sub-1']!.entries;
  expect(entries[0]).toMatchObject({ revision: merge, kind: 'merge', changes: ['file'] });
  expect(entries.map((entry) => entry.revision)).toEqual([merge, side, main, root]);
});

it('handles fast-forward history without synthesizing a merge event', async () => {
  const value = fixture();
  manuscript(value);
  const root = value.commit('Original');
  value.git('checkout', '--quiet', '-b', 'side');
  value.write('one/main.zip', 'Fast-forwarded archive');
  const changed = value.commit('Side edit');
  value.git('checkout', '--quiet', 'main');
  value.git('merge', '--ff-only', 'side');
  const result = await history(value);
  expect(result.histories['sub-1']?.entries.map((entry) => entry.revision)).toEqual([changed, root]);
  expect(result.histories['sub-1']?.entries.some((entry) => entry.kind === 'merge')).toBe(false);
});

it('records a three-parent combination without duplicating its ancestors', async () => {
  const value = fixture();
  manuscript(value);
  const root = value.commit('Original');
  value.git('branch', 'side-a', root);
  value.git('branch', 'side-b', root);
  info(value, 'Main');
  const main = value.commit('Main description');
  value.git('checkout', '--quiet', 'side-a');
  value.write('one/main.zip', 'side-a file');
  const sideA = value.commit('First side');
  value.git('checkout', '--quiet', 'side-b');
  value.write('one/preview.webp', 'side-b original preview');
  const sideB = value.commit('Second side');
  value.git('checkout', '--quiet', 'main');
  value.git('merge', '--no-ff', '--no-commit', 'side-a', 'side-b');
  value.write('one/main.zip', 'Combined archive distinct from all three parents');
  const merge = value.commit('Octopus combination');
  const result = await history(value);
  const entries = result.histories['sub-1']!.entries;
  expect(entries[0]).toMatchObject({
    revision: merge,
    parents: [main, sideA, sideB],
    kind: 'merge',
    changes: ['file'],
  });
  expect(new Set(entries.map((entry) => entry.revision))).toEqual(new Set([merge, sideA, root]));
});

it('orders descendants before ancestors even when the child timestamp moves backward', async () => {
  const value = fixture();
  manuscript(value);
  const root = value.commit('Original');
  value.write('one/main.zip', 'Changed archive');
  value.commit('Changed archive');
  execFileSync('git', ['-C', value.root, 'commit', '--amend', '--no-edit', '--quiet'], {
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'History Contributor',
      GIT_AUTHOR_EMAIL: 'history@example.invalid',
      GIT_COMMITTER_NAME: 'History Contributor',
      GIT_COMMITTER_EMAIL: 'history@example.invalid',
      GIT_AUTHOR_DATE: '1990-01-01T00:00:00Z',
      GIT_COMMITTER_DATE: '1990-01-01T00:00:00Z',
    },
    windowsHide: true,
  });
  const changed = value.git('rev-parse', 'HEAD');
  const entries = (await history(value)).histories['sub-1']!.entries;
  expect(entries.map((entry) => entry.revision)).toEqual([changed, root]);
  expect(Date.parse(entries[0]!.committedAt)).toBeLessThan(Date.parse(entries[1]!.committedAt));
});
