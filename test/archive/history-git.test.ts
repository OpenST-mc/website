// @vitest-environment node
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import path from 'node:path';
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

function object(source: HistoryFixture, type: string, bytes: Buffer | string): string {
  return execFileSync('git', ['-C', source.root, 'hash-object', '-t', type, '-w', '--stdin'], {
    input: bytes,
    encoding: 'utf8',
    windowsHide: true,
  }).trim();
}

function treeEntry(mode: string, name: string, oid: string): Buffer {
  return Buffer.concat([Buffer.from(`${mode} ${name}\0`), Buffer.from(oid, 'hex')]);
}

function commitObject(
  source: HistoryFixture,
  tree: string,
  parents: string[],
  timestamp: number,
  subject: string,
): string {
  const parentLines = parents.map((parent) => `parent ${parent}\n`).join('');
  return object(
    source,
    'commit',
    `tree ${tree}\n${parentLines}author 作者 Name <private@example.invalid> ${timestamp} +0000\n` +
      `committer 作者 Name <private@example.invalid> ${timestamp} +0000\n\n${subject}\n`,
  );
}

describe('persistent raw history objects', () => {
  it.each(['sha1', 'sha256'])(
    'reads %s binary trees with Unicode, control characters, shared trees, and symlinks',
    async (format) => {
      const source = fixture();
      if (format === 'sha256') {
        rmSync(path.join(source.root, '.git'), { recursive: true, force: true });
        source.git('init', '--quiet', '--object-format=sha256', '--initial-branch=main');
      }
      const bytes = Buffer.concat([
        Buffer.from([0, 10, 255, 13, 0]),
        Buffer.alloc(140_000, 173),
        Buffer.from('\ntrailer\0'),
      ]);
      const blob = object(source, 'blob', bytes);
      const link = object(source, 'blob', 'first/原稿.bin');
      const childTree = object(source, 'tree', treeEntry('100755', '原稿.bin', blob));
      const rootTree = object(
        source,
        'tree',
        Buffer.concat([
          treeEntry('100644', '\t tab\nname.bin', blob),
          treeEntry('40000', 'first', childTree),
          treeEntry('120000', 'link', link),
          treeEntry('40000', 'second', childTree),
          treeEntry('100644', '组合 e\u0301.bin', blob),
        ]),
      );
      const revision = commitObject(source, rootTree, [], 1_577_836_800, '原始 bytes');
      source.git('update-ref', 'HEAD', revision);
      // Historical reads must not execute a configured smudge filter.
      source.git('config', 'filter.history.smudge', 'command-that-does-not-exist');
      const repository = await readHistoryRepository(source.root);
      try {
        expect(repository.revision).toBe(revision);
        expect(revision).toHaveLength(format === 'sha1' ? 40 : 64);
        const [files, sameFiles] = await Promise.all([repository.getFiles(rootTree), repository.getFiles(rootTree)]);
        expect(files).toBe(sameFiles);
        expect([...files.keys()].sort()).toEqual(
          ['\t tab\nname.bin', 'first/原稿.bin', 'link', 'second/原稿.bin', '组合 e\u0301.bin'].sort(),
        );
        expect(files.get('first/原稿.bin')).toEqual({ oid: blob, mode: '100755' });
        expect(files.get('link')).toEqual({ oid: link, mode: '120000' });
        const [first, second] = await Promise.all([repository.readBlob(blob), repository.readBlob(blob)]);
        expect(first).toEqual(bytes);
        expect(first).toBe(second);
        expect((await repository.readBlob(link)).toString()).toBe('first/原稿.bin');
        expect(repository.metrics.treesRead).toBe(2);
        expect(repository.metrics.blobsRead).toBe(2);
        expect(repository.metrics.gitProcesses).toBeLessThanOrEqual(12);
      } finally {
        await repository.close();
      }
      await expect(repository.readBlob(blob)).rejects.toThrow(/closed/);
    },
  );

  it('orders the complete DAG before ancestors despite skewed timestamps and breaks ties by full ID', async () => {
    const source = fixture();
    const tree = object(source, 'tree', Buffer.alloc(0));
    const root = commitObject(source, tree, [], 2_000_000_000, 'future ancestor');
    const left = commitObject(source, tree, [root], 1_500_000_000, 'left');
    const right = commitObject(source, tree, [root], 1_500_000_000, 'right');
    const merge = commitObject(source, tree, [left, right], 1_000_000_000, 'merge');
    source.git('update-ref', 'HEAD', merge);
    const repository = await readHistoryRepository(source.root);
    try {
      expect(repository.commits.map((commit) => commit.revision)).toEqual([merge, ...[left, right].sort(), root]);
      expect(repository.commits[0]!.parents).toEqual([left, right]);
      expect(repository.commits[0]!.committedAt).toBe('2001-09-09T01:46:40.000Z');
      expect(repository.commits[0]!.contributor).toBe('作者 Name');
      expect(repository.commits[0]!.subject).toBe('merge');
      expect(JSON.stringify(repository.commits)).not.toContain('private@example.invalid');
    } finally {
      await repository.close();
    }
  });

  it('keeps Git process count constant and caches unchanged trees throughout the history', async () => {
    const source = fixture();
    source.write('稿件/info.json', '{"name":"same"}');
    const revision = source.commit('root');
    const rootTree = source.git('rev-parse', `${revision}^{tree}`);
    let last = revision;
    for (let index = 0; index < 24; index++)
      last = commitObject(source, rootTree, [last], 1_577_836_800 + index, `commit ${index}`);
    source.git('update-ref', 'HEAD', last);
    const repository = await readHistoryRepository(source.root);
    try {
      const maps = await Promise.all(repository.commits.map((commit) => repository.getFiles(commit.tree)));
      expect(repository.commits).toHaveLength(25);
      expect(maps.every((map) => map === maps[0])).toBe(true);
      expect(repository.metrics.treesRead).toBe(2);
      expect(repository.metrics.gitProcesses).toBeLessThanOrEqual(12);
      const processCount = repository.metrics.gitProcesses;
      await repository.readBlob(maps[0]!.get('稿件/info.json')!.oid);
      expect(repository.metrics.gitProcesses).toBe(processCount);
    } finally {
      await repository.close();
    }
  });

  it('reports an object removed after validation rather than returning an empty snapshot', async () => {
    const source = fixture();
    source.write('info.json', '{}');
    source.commit('root');
    const repository = await readHistoryRepository(source.root);
    try {
      const tree = repository.commits[0]!.tree;
      rmSync(path.join(source.root, '.git/objects', tree.slice(0, 2), tree.slice(2)));
      await expect(repository.getFiles(tree)).rejects.toThrow(/missing/);
    } finally {
      await repository.close();
    }
  });
});
