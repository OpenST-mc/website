// @vitest-environment node
import { describe, expect, it } from 'vite-plus/test';
import { resolveConfigFromFile } from 'vite-plus';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));

describe('Vite configuration metadata', () => {
  it('loads lint and format settings before viewer assets or archive data are generated', async () => {
    const temporaryRoot = path.join(root, 'temp-opencode');
    mkdirSync(temporaryRoot, { recursive: true });
    const fixture = mkdtempSync(path.join(temporaryRoot, 'vite-config-'));
    try {
      for (const file of [
        'vite.config.ts',
        'scripts/viewer-assets.ts',
        'scripts/download-middleware.ts',
        'scripts/static-files.ts',
        'scripts/prepare-archive.ts',
        'data/download-contract.js',
        'data/archive-history-source.ts',
      ]) {
        const target = path.join(fixture, file);
        mkdirSync(path.dirname(target), { recursive: true });
        copyFileSync(path.join(root, file), target);
      }

      const config = await resolveConfigFromFile(path.join(fixture, 'vite.config.ts'));

      expect(config).toHaveProperty('fmt.printWidth', 120);
      expect(config).toHaveProperty('lint.rules.vite-plus/prefer-vite-plus-imports', 'error');
    } finally {
      rmSync(fixture, { recursive: true, force: true });
    }
  });
});
