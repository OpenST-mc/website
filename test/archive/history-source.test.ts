// @vitest-environment node
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { validateHistorySource } from '../../data/archive-history-source.ts';
import { readHistoryRepository } from '../../data/archive-history-git.ts';
import { createHistoryFixture, type HistoryFixture } from '../helpers/archive-history-fixture.ts';

const fixtures: HistoryFixture[] = [];
afterEach(() => {
  for (const fixture of fixtures.splice(0)) fixture.dispose();
});

function fixture(): HistoryFixture {
  const value = createHistoryFixture();
  fixtures.push(value);
  return value;
}

describe('immutable history source', () => {
  it('pins the selected commit and ignores staged, dirty, and untracked content', async () => {
    const source = fixture();
    source.write('原稿/info.json', '{"name":"stored"}');
    const revision = source.commit('stored revision');
    source.write('原稿/info.json', '{"name":"staged"}');
    source.git('add', '--all');
    source.write('原稿/info.json', '{"name":"dirty"}');
    source.write('untracked.txt', 'not in history');
    const repository = await readHistoryRepository(source.root, revision);
    try {
      const files = await repository.getFiles(repository.commits[0]!.tree);
      expect((await repository.readBlob(files.get('原稿/info.json')!.oid)).toString()).toBe('{"name":"stored"}');
      expect(files.has('untracked.txt')).toBe(false);
      source.commit('branch moved');
      expect(repository.revision).toBe(revision);
      expect(repository.commits.map((commit) => commit.revision)).toEqual([revision]);
      expect(source.git('rev-parse', 'HEAD')).not.toBe(revision);
    } finally {
      await repository.close();
    }
  });

  it('rejects a missing source directory and missing selected commit', async () => {
    const source = fixture();
    source.commit('root');
    await expect(validateHistorySource(path.join(source.root, 'does-not-exist'))).rejects.toThrow(/source Git/);
    await expect(validateHistorySource(source.root, 'f'.repeat(40))).rejects.toThrow(/source Git/);
  });

  it('rejects shallow boundaries instead of treating them as roots', async () => {
    const source = fixture();
    source.write('info.json', '{}');
    source.commit('root');
    const revision = source.commit('child');
    writeFileSync(path.join(source.root, '.git/shallow'), revision + '\n');
    await expect(validateHistorySource(source.root)).rejects.toThrow(/shallow/);
  });

  it.each(['parent', 'tree', 'blob'] as const)('rejects a missing reachable %s object', async (kind) => {
    const source = fixture();
    source.write('info.json', '{"name":"root"}');
    const parent = source.commit('root');
    source.write('info.json', '{"name":"child"}');
    const revision = source.commit('child');
    const oid =
      kind === 'parent'
        ? parent
        : source.git('rev-parse', kind === 'tree' ? `${revision}^{tree}` : `${revision}:info.json`);
    rmSync(path.join(source.root, '.git/objects', oid.slice(0, 2), oid.slice(2)));
    await expect(validateHistorySource(source.root, revision)).rejects.toThrow(/missing|broken|invalid|unable/i);
  });

  it('rejects a corrupt object before returning a repository', async () => {
    const source = fixture();
    source.write('data.bin', Buffer.from([0, 255, 13, 10]));
    const revision = source.commit('binary');
    const oid = source.git('rev-parse', `${revision}:data.bin`);
    const filename = path.join(source.root, '.git/objects', oid.slice(0, 2), oid.slice(2));
    rmSync(filename);
    writeFileSync(filename, 'corrupt compressed object');
    await expect(readHistoryRepository(source.root)).rejects.toThrow(/corrupt|inflate|object|error/i);
  });

  it('checks production tools only when requested and reports a missing Go executable', async () => {
    const source = fixture();
    source.write('go.mod', 'module example.invalid/history\n\ngo 1.24.0\n');
    const revision = source.commit('tool requirement');
    expect((await validateHistorySource(source.root)).revision).toBe(revision);
    await expect(
      validateHistorySource(source.root, revision, {
        checkGo: true,
        goExecutable: path.join(source.root, 'missing-go-executable'),
      }),
    ).rejects.toThrow(/compatible local Go tool/);
  });
});
