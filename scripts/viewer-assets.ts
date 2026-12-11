import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

export const viewerResourceUrl = '/Extra-Function/litematic-preview/resource/';
export const viewerResourceDir = 'apps/extra/litematic-preview/resource';
export const viewerEngineFiles = [
  'mesh-worker.js',
  'nucleation.wasm',
  'models.zip',
  'nucleation.wasm.br',
  'models.zip.br',
];
export const viewerVersionPattern = 'v-[a-f0-9]{16}';
export const viewerCacheControl = 'public, max-age=31536000, immutable';

export function viewerEngineSource(file: string): string {
  return file.replace(/^nucleation\.wasm(?=$|\.br$)/, 'viewer.wasm');
}

export function viewerEngineVersion(root: string): string {
  const hash = createHash('sha256');
  for (const file of viewerEngineFiles) {
    hash.update(
      createHash('sha256')
        .update(readFileSync(path.join(root, viewerResourceDir, viewerEngineSource(file))))
        .digest(),
    );
  }
  return `v-${hash.digest('hex').slice(0, 16)}`;
}
