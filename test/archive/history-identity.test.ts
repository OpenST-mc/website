// @vitest-environment node
import { afterEach, expect, it } from 'vite-plus/test';
import { rmSync } from 'node:fs';
import path from 'node:path';
import { createHistoryFixture, type HistoryFixture } from '../helpers/archive-history-fixture.ts';
import { readHistoryRepository } from '../../data/archive-history-git.ts';
import { resolveHistoryIdentities } from '../../data/archive-history-identity.ts';
import type { DownloadManifest } from '../../data/download-contract.js';
import { createHash } from 'node:crypto';
import codecFixture from '../fixtures/archive-history-codec.json' with { type: 'json' };

const fixtures: HistoryFixture[] = [];
function fixture(): HistoryFixture {
  const value = createHistoryFixture();
  fixtures.push(value);
  return value;
}
function manuscript(value: HistoryFixture, folder: string, id: string | null, name = 'Example'): void {
  value.write(
    `${folder}/info.json`,
    JSON.stringify({ name, author: 'Builder', tags: ['tag'], description: 'Original' }),
  );
  value.write(`${folder}/archive.zip`, 'archive original');
  value.write(`${folder}/preview.png`, 'preview original');
  if (id) value.write(`${folder}/.meta.json`, JSON.stringify({ id }));
}
async function identities(value: HistoryFixture, originals?: DownloadManifest) {
  const reader = await readHistoryRepository(value.root);
  try {
    return await resolveHistoryIdentities(reader, originals);
  } finally {
    await reader.close();
  }
}
afterEach(() => {
  for (const value of fixtures.splice(0)) value.dispose();
});

it('keeps same-named folders in different categories separate', async () => {
  const value = fixture();
  manuscript(value, 'one/shared', 'sub-1', 'First');
  manuscript(value, 'two/shared', 'sub-2', 'Second');
  const revision = value.commit('Two independent submissions');
  const result = await identities(value);
  expect(result.byCommit.get(revision)?.get('sub-1')?.name).toBe('First');
  expect(result.byCommit.get(revision)?.get('sub-2')?.folder).toBe('two/shared');
});

it('labels pre-ID history as inferred across a uniquely supported move', async () => {
  const value = fixture();
  manuscript(value, 'old', null);
  const first = value.commit('Legacy submission');
  value.git('mv', 'old', 'new');
  const moved = value.commit('Move legacy source');
  value.write('new/.meta.json', JSON.stringify({ id: 'sub-1' }));
  const current = value.commit('Assign stable identity');
  const result = await identities(value);
  expect(result.byCommit.get(first)?.get('sub-1')).toMatchObject({ folder: 'old', identityBasis: 'inferred' });
  expect(result.byCommit.get(moved)?.get('sub-1')?.identityBasis).toBe('inferred');
  expect(result.byCommit.get(current)?.get('sub-1')?.identityBasis).toBe('explicit');
});

it('does not attach a new explicit ID to the former occupant of its path', async () => {
  const value = fixture();
  manuscript(value, 'same', 'sub-1', 'Old');
  const first = value.commit('Old occupant');
  manuscript(value, 'same', 'sub-2', 'New');
  const current = value.commit('New identity');
  const result = await identities(value);
  expect(result.byCommit.get(first)?.has('sub-2')).toBe(false);
  expect(result.byCommit.get(current)?.get('sub-2')?.name).toBe('New');
});

it('keeps copies with a different explicit ID separate from their source', async () => {
  const value = fixture();
  manuscript(value, 'original', 'sub-1');
  const first = value.commit('Source');
  manuscript(value, 'copy', 'sub-2');
  value.commit('Independent copy');
  const result = await identities(value);
  expect(result.byCommit.get(first)?.has('sub-2')).toBe(false);
  expect(result.byCommit.get(result.revision)?.size).toBe(2);
});

it('retains explicit identity across a deletion gap and restoration', async () => {
  const value = fixture();
  manuscript(value, 'first', 'sub-1');
  const first = value.commit('First');
  rmSync(path.join(value.root, 'first'), { recursive: true });
  const removed = value.commit('Remove');
  manuscript(value, 'restored', 'sub-1');
  const current = value.commit('Restore');
  const result = await identities(value);
  expect(result.byCommit.get(first)?.get('sub-1')?.folder).toBe('first');
  expect(result.byCommit.get(removed)?.has('sub-1')).toBe(false);
  expect(result.byCommit.get(current)?.get('sub-1')?.folder).toBe('restored');
});

it('rejects duplicate IDs even when the source bytes are identical', async () => {
  const value = fixture();
  manuscript(value, 'one', 'sub-1');
  manuscript(value, 'two', 'sub-1');
  value.commit('Duplicate identity');
  await expect(identities(value)).rejects.toThrow('Duplicate historical ID');
});

it('preserves canonical metadata IDs despite stale client fields', async () => {
  const value = fixture();
  manuscript(value, 'one', 'sub-1');
  value.write('one/info.json', JSON.stringify({ id: 'sub-2', name: 'Canonical owner' }));
  const revision = value.commit('Legacy client field remains');
  const result = await identities(value);
  expect(result.byCommit.get(revision)?.get('sub-1')).toMatchObject({
    name: 'Canonical owner',
    identityBasis: 'explicit',
  });
  expect(result.byCommit.get(revision)?.has('sub-2')).toBe(false);
});

it('links a different pre-metadata client ID only through inferred continuity', async () => {
  const value = fixture();
  manuscript(value, 'one', null);
  value.write('one/info.json', JSON.stringify({ id: 'sub-2', name: 'Legacy source' }));
  const legacy = value.commit('Old client ID');
  value.write('one/.meta.json', JSON.stringify({ id: 'sub-1' }));
  const current = value.commit('Canonical archive ID assigned');
  const result = await identities(value);
  expect(result.byCommit.get(legacy)?.get('sub-1')?.identityBasis).toBe('inferred');
  expect(result.byCommit.get(legacy)?.has('sub-2')).toBe(false);
  expect(result.byCommit.get(current)?.get('sub-1')?.identityBasis).toBe('explicit');
});

it('rejects corrupt identity metadata instead of treating it as legacy absence', async () => {
  const value = fixture();
  manuscript(value, 'one', 'sub-1');
  value.write('one/.meta.json', '{broken');
  value.commit('Corrupt identity');
  await expect(identities(value)).rejects.toThrow('Cannot parse one/.meta.json');
});

it('accepts a legacy info ID without inventing a new stable identity', async () => {
  const value = fixture();
  manuscript(value, 'one', null);
  value.write('one/info.json', JSON.stringify({ id: 'sub-3', name: 'Legacy', tags: [] }));
  const revision = value.commit('Legacy stable field');
  expect((await identities(value)).byCommit.get(revision)?.get('sub-3')?.identityBasis).toBe('explicit');
});

it('fails ambiguous no-ID moves rather than selecting the first matching blob', async () => {
  const value = fixture();
  manuscript(value, 'old-a', null);
  manuscript(value, 'old-b', null);
  value.commit('Identical legacy items');
  rmSync(path.join(value.root, 'old-a'), { recursive: true });
  rmSync(path.join(value.root, 'old-b'), { recursive: true });
  manuscript(value, 'new', 'sub-1');
  value.commit('Ambiguous move');
  await expect(identities(value)).rejects.toThrow('Ambiguous historical move');
});

it('fails a moved legacy predecessor when all continuity anchors were rewritten', async () => {
  const value = fixture();
  manuscript(value, 'old', null);
  value.commit('Unidentified legacy source');
  rmSync(path.join(value.root, 'old'), { recursive: true });
  manuscript(value, 'new', 'sub-1', 'Rewritten');
  value.write('new/archive.zip', 'replacement');
  value.write('new/preview.png', 'replacement');
  value.commit('Unverifiable replacement');
  await expect(identities(value)).rejects.toThrow('Unresolved legacy identity');
});

it('does not reconnect a disconnected canonical history using a weak legacy ID', async () => {
  const value = fixture();
  manuscript(value, 'old', 'sub-1');
  value.commit('Old canonical owner');
  rmSync(path.join(value.root, 'old'), { recursive: true });
  value.commit('Delete owner');
  manuscript(value, 'unrelated', null, 'Unrelated');
  value.write('unrelated/info.json', JSON.stringify({ id: 'sub-1', name: 'Unrelated' }));
  value.commit('Reuse client ID without continuity');
  await expect(identities(value)).rejects.toThrow('Unanchored legacy ID conflicts with canonical identity');
});

it('allows a verified canonical move while an unrelated unidentified item is deleted', async () => {
  const value = fixture();
  manuscript(value, 'known', 'sub-1');
  manuscript(value, 'unidentified', null, 'Unrelated');
  const first = value.commit('Known and unrelated legacy item');
  value.git('mv', 'known', 'moved');
  rmSync(path.join(value.root, 'unidentified'), { recursive: true });
  const moved = value.commit('Move known and remove unrelated');
  const result = await identities(value);
  expect(result.byCommit.get(first)?.get('sub-1')?.folder).toBe('known');
  expect(result.byCommit.get(moved)?.get('sub-1')?.folder).toBe('moved');
});

it('allows parallel restorations sharing a genuine identity ancestor', async () => {
  const value = fixture();
  manuscript(value, 'one', 'sub-1');
  const initial = value.commit('Original identity ancestor');
  rmSync(path.join(value.root, 'one'), { recursive: true });
  const deleted = value.commit('Deleted before branching');
  value.git('branch', 'other', deleted);
  manuscript(value, 'one', 'sub-1', 'Main restoration');
  const main = value.commit('Restore on main');
  value.git('checkout', '--quiet', 'other');
  manuscript(value, 'one', 'sub-1', 'Other restoration');
  const other = value.commit('Restore on other');
  value.git('merge', '--no-ff', '--strategy=ours', 'main', '--message', 'Merge restorations');
  const result = await identities(value);
  for (const revision of [initial, main, other]) expect(result.byCommit.get(revision)?.has('sub-1')).toBe(true);
});

it('uses original litematic bytes rather than storage blobs as movement evidence', async () => {
  const value = fixture();
  const original = Buffer.from(codecFixture.original, 'base64');
  const stored = Buffer.from(codecFixture.stored, 'base64');
  manuscript(value, 'old', null);
  value.write('old/original.litematic', original);
  const first = value.commit('Legacy original');
  const originalBlob = value.git('rev-parse', `${first}:old/original.litematic`);
  value.git('mv', 'old', 'moved');
  value.write('moved/original.litematic', stored);
  value.write('moved/preview.png', 'replacement preview');
  const moved = value.commit('Move with storage normalization and preview replacement');
  const storedBlob = value.git('rev-parse', `${moved}:moved/original.litematic`);
  value.write('moved/.meta.json', JSON.stringify({ id: 'sub-1' }));
  value.commit('Assign canonical identity');
  const file = { sha256: createHash('sha256').update(original).digest('hex'), size: original.length };
  const manifest: DownloadManifest = {
    version: 1,
    revision: value.git('rev-parse', 'HEAD'),
    revisions: {},
    trees: {},
    files: { [originalBlob]: file, [storedBlob]: file },
  };
  const result = await identities(value, manifest);
  expect(result.byCommit.get(first)?.get('sub-1')?.identityBasis).toBe('inferred');
  expect(result.byCommit.get(moved)?.get('sub-1')?.folder).toBe('moved');
});

it('rejects independent branch creations that reuse one ID after merging', async () => {
  const value = fixture();
  const root = value.commit('Empty base');
  value.git('branch', 'other', root);
  manuscript(value, 'one', 'sub-1', 'Main origin');
  value.commit('Main origin');
  value.git('checkout', '--quiet', 'other');
  manuscript(value, 'one', 'sub-1', 'Other origin');
  value.commit('Other origin');
  value.git('merge', '--no-ff', '--strategy=ours', 'main', '--message', 'Merge independent origins');
  await expect(identities(value)).rejects.toThrow('Independent historical creations reuse sub-1');
});
