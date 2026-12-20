import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { DownloadManifest } from '../data/download-contract.ts';

const manifest: DownloadManifest = JSON.parse(readFileSync('data/litematic-downloads.json', 'utf8'));
const current = manifest.trees[manifest.revisions[manifest.revision]!]!;
const database: { sub_id: string; category: string; id: string; filename: string }[] = JSON.parse(
  readFileSync('archive/data/database.json', 'utf8'),
);
const item = database.find((entry) => entry.filename.toLowerCase().endsWith('.litematic'))!;
const relative = item.category + '/' + item.id + '/' + item.filename;

test('browser downloads a current original projection with its filename', async ({ page }) => {
  await page.goto('/archive?' + item.sub_id);
  const event = page.waitForEvent('download');
  await page
    .locator('a[href="/api/download?id=' + item.sub_id + '"]')
    .first()
    .click();
  const download = await event;
  expect(download.suggestedFilename()).toBe(item.filename);
  const filename = await download.path();
  if (!filename) throw new Error('Missing browser download');
  const bytes = readFileSync(filename);
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(manifest.files[current[relative]!]!.sha256);
});

test('published output serves every unique historical projection through the API', async ({ request }) => {
  const seen = new Set<string>();
  for (const [revision, tree] of Object.entries(manifest.revisions)) {
    for (const [filePath, blob] of Object.entries(manifest.trees[tree]!)) {
      if (seen.has(blob)) continue;
      seen.add(blob);
      const response = await request.get('/api/download?' + new URLSearchParams({ rev: revision, path: filePath }));
      expect(response.status()).toBe(200);
      const bytes = await response.body();
      expect(bytes.length).toBe(manifest.files[blob]!.size);
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(manifest.files[blob]!.sha256);
    }
  }
  expect(seen.size).toBe(Object.keys(manifest.files).length);
});
