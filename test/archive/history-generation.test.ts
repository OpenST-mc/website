import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vite-plus/test';
import { buildHistoryGeneration, canonicalHistoryJson } from '../../data/archive-history-generation.ts';
import type { ArchiveHistoryBuild } from '../../data/archive-history-model.ts';

const revision = 'a'.repeat(40);
const id = 'sub-1700000000000';

function emptyBuild(): ArchiveHistoryBuild {
  return {
    revision,
    histories: {},
    downloads: { version: 1, revision, firstParents: { [revision]: null }, items: {} },
    sourcePreviews: {},
    metrics: {
      gitProcesses: 1,
      treesRead: 0,
      blobsRead: 0,
      bytesRead: 0,
      commits: 1,
      edges: 0,
      manuscripts: 0,
      projections: 0,
    },
  };
}
function populatedBuild(): ArchiveHistoryBuild {
  const build = emptyBuild();
  build.histories[id] = {
    version: 1,
    revision,
    subId: id,
    entries: [
      {
        revision,
        parents: [],
        baselineRevision: null,
        committedAt: '2020-01-01T00:00:00.000Z',
        contributor: '作者',
        subject: 'Initial\r\ncontent',
        kind: 'created',
        identityBasis: 'inferred',
        changes: ['created'],
        download: { filename: '旧 文件.zip', sha256: 'b'.repeat(64), size: 22 },
      },
    ],
  };
  build.downloads.items[id] = {
    [revision]: {
      path: '目录/旧 文件.zip',
      filename: '旧 文件.zip',
      blob: 'c'.repeat(40),
      sha256: 'b'.repeat(64),
      size: 22,
    },
  };
  const preview = { path: '目录/image.png', sha256: 'd'.repeat(64), size: 69 };
  const key = createHash('sha256')
    .update(JSON.stringify([preview.path, preview.sha256, preview.size]))
    .digest('hex');
  build.sourcePreviews[key] = preview;
  return build;
}

describe('history generation canonical bytes', () => {
  it('pins UTF-8 key order, lossless string content and compact integer encoding', () => {
    expect(canonicalHistoryJson({ '\u{1f600}': 3, '\ue000': 2, z: 'e\u0301\r\né', a: [null, true, 0] })).toBe(
      '{"a":[null,true,0],"z":"é\\r\\né","\ue000":2,"\u{1f600}":3}',
    );
    expect(() => canonicalHistoryJson({ value: 0.1 })).toThrow('safe integer');
    expect(() => canonicalHistoryJson({ value: Number.MAX_SAFE_INTEGER + 1 })).toThrow('safe integer');
    expect(() => canonicalHistoryJson({ value: undefined })).toThrow('plain JSON');
  });

  it('serializes null-prototype dictionaries identically, including literal prototype keys', () => {
    const dictionary: Record<string, unknown> = Object.create(null);
    dictionary.z = Object.assign(Object.create(null), { b: 2, a: 1 });
    dictionary.a = 0;
    dictionary.__proto__ = 'literal key';
    expect(canonicalHistoryJson(dictionary)).toBe('{"__proto__":"literal key","a":0,"z":{"a":1,"b":2}}');

    const build = populatedBuild();
    const expected = buildHistoryGeneration(build);
    build.histories = Object.assign(Object.create(null), build.histories);
    build.downloads.firstParents = Object.assign(Object.create(null), build.downloads.firstParents);
    build.downloads.items = Object.assign(Object.create(null), build.downloads.items);
    build.downloads.items[id] = Object.assign(Object.create(null), build.downloads.items[id]);
    build.sourcePreviews = Object.assign(Object.create(null), build.sourcePreviews);
    expect(buildHistoryGeneration(build)).toEqual(expected);
  });

  it('pins the exact golden payload, inventory and self-reference-free root digest', () => {
    const generated = buildHistoryGeneration(emptyBuild());
    expect(generated.inventory).toEqual([
      {
        kind: 'downloads',
        path: 'downloads.json',
        sha256: 'a77ef1c9f3919ee300570e4ea3fc3310bbcc1c7e08d073ebd44b9b691653e76d',
        size: 143,
      },
    ]);
    expect(generated.descriptor).toEqual({
      version: 1,
      revision,
      generation: '166571f37285da882b849b7c7e7408860e71de6b0fcaeb01da92e062c9a693d1',
    });
    expect(generated.downloads).toBe(
      `{"firstParents":{"${revision}":null},"items":{},` +
        `"revision":"${revision}","version":1,"generation":"${generated.descriptor.generation}"}`,
    );
    expect(generated.documents).toEqual({});
  });

  it('hashes public/private maps, exact original descriptors and source previews', () => {
    const build = populatedBuild();
    const generated = buildHistoryGeneration(build);
    const originals = [{ subId: id, revision, path: '目录/旧 文件.zip', sha256: 'b'.repeat(64), size: 22 }];
    const sourcePreviews = Object.entries(build.sourcePreviews).map(([key, preview]) => ({ key, ...preview }));
    const expectedRoot = canonicalHistoryJson({
      domain: 'openst/archive-history/v1',
      repository: 'OpenST-mc/archive',
      revision,
      policies: { schema: 1, identity: 2, merge: 2, primaryFile: 2, normalization: 2 },
      inventory: generated.inventory,
      originals,
      sourcePreviews,
    });
    expect(generated.descriptor.generation).toBe(createHash('sha256').update(expectedRoot).digest('hex'));
    for (const artifact of generated.inventory) {
      const final = artifact.kind === 'downloads' ? generated.downloads : generated.documents[id]!;
      const document = JSON.parse(final);
      expect(document.generation).toBe(generated.descriptor.generation);
      delete document.generation;
      const payload = canonicalHistoryJson(document);
      expect(Buffer.byteLength(payload)).toBe(artifact.size);
      expect(createHash('sha256').update(payload).digest('hex')).toBe(artifact.sha256);
    }
  });

  it('ignores insertion order, metrics, staging paths, build times and compression details', () => {
    const build = populatedBuild();
    const expected = buildHistoryGeneration(build);
    const reordered = Object.fromEntries(Object.entries(build).reverse()) as unknown as ArchiveHistoryBuild;
    reordered.downloads = {
      ...build.downloads,
      firstParents: Object.fromEntries(Object.entries(build.downloads.firstParents).reverse()),
    };
    reordered.metrics = { ...build.metrics, bytesRead: 999999, gitProcesses: 12 };
    Object.assign(reordered, {
      stagingPath: 'C:/random/work',
      builtAt: Date.now(),
      gzipBytes: 123,
      deploymentId: 'random',
    });
    expect(buildHistoryGeneration(reordered)).toEqual(expected);
  });

  it.each(['revision', 'subject', 'contributor', 'identity', 'path', 'originalHash', 'originalSize', 'preview'])(
    'changes G when logical %s input changes',
    (field) => {
      const build = populatedBuild();
      const previous = buildHistoryGeneration(build).descriptor.generation;
      const entry = build.histories[id]!.entries[0]!;
      const file = build.downloads.items[id]![revision]!;
      if (field === 'revision') {
        build.revision = 'e'.repeat(40);
        build.downloads.revision = build.revision;
        build.histories[id]!.revision = build.revision;
      }
      if (field === 'subject') entry.subject += '!';
      if (field === 'contributor') entry.contributor += '!';
      if (field === 'identity') entry.identityBasis = 'explicit';
      if (field === 'path') file.path = 'another/file.zip';
      if (field === 'originalHash') file.sha256 = 'f'.repeat(64);
      if (field === 'originalSize') file.size++;
      if (field === 'preview') Object.values(build.sourcePreviews)[0]!.sha256 = 'f'.repeat(64);
      expect(buildHistoryGeneration(build).descriptor.generation).not.toBe(previous);
    },
  );

  it('fails mismatched artifact revisions before producing a generation', () => {
    const build = populatedBuild();
    build.downloads.revision = 'f'.repeat(40);
    expect(() => buildHistoryGeneration(build)).toThrow('revision mismatch');
  });
});
