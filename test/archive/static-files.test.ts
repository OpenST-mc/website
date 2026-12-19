// @vitest-environment node
import { expect, it } from 'vite-plus/test';
import path from 'node:path';
import { isPublicStaticPath } from '../../scripts/static-files.ts';

it('keeps archive images and projections while excluding native tools and private metadata', () => {
  const root = path.resolve('.');
  for (const relative of [
    'content/category/name/file.litematic',
    'content/category/name/preview.avif',
    'content/category/name/thumb.webp',
    'content/category/name/archive.zip',
    'assets/images/banner.png',
  ]) {
    expect(isPublicStaticPath(root, path.join(root, relative))).toBe(true);
  }
  for (const relative of [
    'content/.cache/litematic/precomp-0.4.7/precomp.exe',
    'content/.cache/litematic/downloads/manifest.json',
    'content/.git/config',
    'content/.github/workflows/build.yml',
    'content/cmd/litematic/main.go',
    'content/scripts/build.js',
    'content/test/fixtures/litematic-golden.json',
    'content/node_modules/sharp/package.json',
    'content/go.mod',
  ]) {
    expect(isPublicStaticPath(root, path.join(root, relative))).toBe(false);
  }
});
