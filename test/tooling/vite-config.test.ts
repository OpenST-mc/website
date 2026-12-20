// @vitest-environment node
import { describe, expect, it } from 'vite-plus/test';
import { resolveConfigFromFile } from 'vite-plus';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));

describe('Vite configuration metadata', () => {
  it('loads lint and format settings before viewer assets are built', async () => {
    const temporaryRoot = path.join(root, 'temp-opencode');
    mkdirSync(temporaryRoot, { recursive: true });
    const fixture = mkdtempSync(path.join(temporaryRoot, 'vite-config-'));
    try {
      copyFileSync(path.join(root, 'vite.config.ts'), path.join(fixture, 'vite.config.ts'));
      mkdirSync(path.join(fixture, 'scripts'));
      for (const name of ['viewer-assets.ts', 'download-middleware.ts']) {
        copyFileSync(path.join(root, 'scripts', name), path.join(fixture, 'scripts', name));
      }

      const config = await resolveConfigFromFile(path.join(fixture, 'vite.config.ts'));

      expect(config).toHaveProperty('fmt.sortImports', true);
      expect(config).toHaveProperty('fmt.sortTailwindcss', true);
      expect(config).toHaveProperty('lint.rules.vite-plus/prefer-vite-plus-imports', 'error');
    } finally {
      rmSync(fixture, { recursive: true, force: true });
    }
  });
});
