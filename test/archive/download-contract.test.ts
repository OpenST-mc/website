// @vitest-environment node
import { describe, expect, it } from 'vite-plus/test';
import { resolveOriginalDownload, type DownloadManifest } from '../../data/download-contract.ts';

const revision = 'a'.repeat(40);
const sha256 = 'b'.repeat(64);
const filename = "投影 [1]'s.litematic";
const relative = '中文 空格/' + filename;
const manifest: DownloadManifest = {
  version: 1,
  revision,
  revisions: { [revision]: 'tree' },
  trees: { tree: { [relative]: 'blob' } },
  files: { blob: { sha256, size: 742 } },
};

describe('original projection download contract', () => {
  it('resolves original bytes by exact historical revision and filename', () => {
    const result = resolveOriginalDownload(manifest, revision, relative);
    expect(result).toEqual({
      status: 200,
      sha256,
      size: 742,
      filename,
      url: '/downloads/' + sha256 + '/%E6%8A%95%E5%BD%B1%20%5B1%5D%27s.litematic',
    });
  });

  it('rejects invalid revisions, ambiguous arrays and unsafe paths', () => {
    for (const [rev, name] of [
      ['HEAD', relative],
      [[revision], relative],
      [revision, '../file.litematic'],
      [revision, '/file.litematic'],
      [revision, 'a\\file.litematic'],
      [revision, 'a//file.litematic'],
      [revision, 'a/./file.litematic'],
      [revision, 'a/\r\nfile.litematic'],
      [revision, 'a/C:file.litematic'],
      [revision, 'preview.png'],
    ]) {
      expect(resolveOriginalDownload(manifest, rev, name).status).toBe(400);
    }
  });

  it('never substitutes current bytes for a missing historical file', () => {
    expect(resolveOriginalDownload(manifest, 'c'.repeat(40), relative).status).toBe(404);
    expect(resolveOriginalDownload(manifest, revision, 'deleted.litematic').status).toBe(404);
  });
});
