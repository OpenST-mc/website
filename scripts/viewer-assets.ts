import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** Public prefix for versioned viewer engine resources. */
export const viewerResourceUrl = '/Extra-Function/litematic-preview/resource/';
/** Filesystem directory containing the viewer engine resources. */
export const viewerResourceDir = 'apps/extra/litematic-preview/resource';
/** Engine assets that must be published together for one version. */
export const viewerEngineFiles = [
  'mesh-worker.js',
  'nucleation.wasm',
  'models.zip',
  'nucleation.wasm.br',
  'models.zip.br',
];
/** Pattern accepted for immutable viewer engine version URLs. */
export const viewerVersionPattern = 'v-[a-f0-9]{16}';
/** Cache immutable engine resources by their content version. */
export const viewerCacheControl = 'public, max-age=31536000, immutable';

/** Derive a viewer version from its engine and built resources. */
export function viewerEngineVersion(root: string, options: { optional?: boolean } = {}): string {
  const hash = createHash('sha256');
  for (const file of viewerEngineFiles) {
    const filePath = path.join(root, viewerResourceDir, file);
    if (options.optional && !existsSync(filePath)) continue;
    hash.update(createHash('sha256').update(readFileSync(filePath)).digest());
  }
  return `v-${hash.digest('hex').slice(0, 16)}`;
}
