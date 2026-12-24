import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ArchiveItem } from '../src/lib/contracts/types';
import type { ArchiveHistoryDocument, ArchiveHistoryGeneration } from '../src/lib/contracts/archive-history';

const generation: ArchiveHistoryGeneration = JSON.parse(readFileSync('data/archive-history-generation.json', 'utf8'));
const catalog: ArchiveItem[] = JSON.parse(readFileSync('archive/data/database.json', 'utf8'));
const item = catalog.find((entry) => entry.filename.toLowerCase().endsWith('.litematic'))!;
const historyPath = `/archive/data/history/${generation.generation}/${item.sub_id}.json`;
const historyDocument: ArchiveHistoryDocument = JSON.parse(readFileSync(path.join(process.cwd(), historyPath), 'utf8'));
const downloadable = historyDocument.entries.find((entry) =>
  entry.download?.filename.toLowerCase().endsWith('.litematic'),
)!;

// Keep unrelated session and stats requests local.
test.beforeEach(async ({ page }) => {
  await page.route('**/api/auth/session', (route) => route.fulfill({ json: null }));
  await page.route('**/api/stats?*', (route) => route.fulfill({ json: { count: 0 } }));
});

test('loads the actual manuscript history lazily and downloads the exact original revision', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/archive/data/history/')) requests.push(request.url());
  });
  await page.goto(`/archive?${item.sub_id}`);
  const detail = page.getByRole('dialog', { name: item.name, exact: true });
  const toggle = detail.getByRole('button', { name: '更改历史', exact: true });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(requests).toEqual([]);
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(detail.getByText(/仅记录主存档文件原始内容的变化/)).toHaveCount(0);
  await expect(detail.getByText(/更改：.*(?:目录位置|简介|标签|预览图)/)).toHaveCount(0);
  await expect(
    detail.getByRole('link', { name: `提交 ${historyDocument.entries[0]!.revision.slice(0, 8)}`, exact: true }),
  ).toBeVisible();
  expect(requests).toHaveLength(1);
  expect(new URL(requests[0]!).pathname).toBe(historyPath);
  await expect(detail.getByText(/早期身份按连续性推定/)).toHaveCount(0);
  if (historyDocument.entries.some((entry) => entry.identityBasis === 'inferred')) {
    await expect(detail.getByText('身份推定', { exact: true }).first()).toBeVisible();
  }
  const link = detail.locator(`a[href*="&rev=${downloadable.revision}"]`);
  const event = page.waitForEvent('download');
  await link.click();
  const download = await event;
  expect(download.suggestedFilename()).toBe(downloadable.download!.filename);
  const filename = await download.path();
  if (!filename) throw new Error('Missing historical browser download');
  expect(createHash('sha256').update(readFileSync(filename)).digest('hex')).toBe(downloadable.download!.sha256);
  await page.keyboard.press('Escape');
  await expect(detail).toBeHidden();
  expect(errors).toEqual([]);
});

test('history failure leaves latest download usable and recovers through the real page', async ({ page }) => {
  let attempts = 0;
  await page.route(`**${historyPath}`, (route) =>
    ++attempts === 1
      ? route.fulfill({ status: 503, json: { error: 'History temporarily unavailable' } })
      : route.continue(),
  );
  await page.goto(`/archive?${item.sub_id}`);
  const detail = page.getByRole('dialog', { name: item.name, exact: true });
  await detail.getByRole('button', { name: '更改历史', exact: true }).click();
  await expect(detail.getByRole('alert')).toContainText('历史加载失败');
  await expect(detail.getByRole('link', { name: '下载文件', exact: true })).toHaveAttribute(
    'href',
    /\/api\/download\?id=/,
  );
  await detail.getByRole('button', { name: '重试', exact: true }).click();
  await expect(
    detail.getByRole('link', { name: `提交 ${historyDocument.entries[0]!.revision.slice(0, 8)}`, exact: true }),
  ).toBeVisible();
  expect(attempts).toBe(2);
});

test.describe('mobile manuscript history', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test('keeps the expanded timeline inside the scrollable detail surface', async ({ page }) => {
    await page.goto(`/archive?${item.sub_id}`);
    const detail = page.getByRole('dialog', { name: item.name, exact: true });
    const toggle = detail.getByRole('button', { name: '更改历史', exact: true });
    await toggle.scrollIntoViewIfNeeded();
    await toggle.tap();
    await expect(
      detail.getByRole('link', { name: `提交 ${historyDocument.entries[0]!.revision.slice(0, 8)}`, exact: true }),
    ).toBeVisible();
    expect(await page.evaluate(() => globalThis.document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await detail.getByRole('button', { name: '关闭', exact: true }).tap();
    await expect(detail).toBeHidden();
  });
});
