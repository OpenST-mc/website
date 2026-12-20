import { test, expect } from '@playwright/test';
import type { ArchiveItem } from '../src/lib/contracts/types';

test('legacy favorites keep shared and missing names and migrate only unique names', async ({ page, request }) => {
  const catalog = (await (await request.get('/archive/data/database.json')).json()) as ArchiveItem[];
  const items = catalog.slice(0, 4);
  items[0]!.id = items[1]!.id = 'shared';
  items[1]!.category = 'other';
  items[2]!.id = 'unique';
  await page.route('**/database.*.json', (route) => route.fulfill({ json: items }));
  await page.addInitScript(() => localStorage.setItem('openst_favs', JSON.stringify(['shared', 'unique', 'missing'])));
  await page.goto('/archive');
  const save = page.getByRole('button', { name: '收藏', exact: true });
  await expect(page.getByRole('button', { name: /^查看 / })).toHaveCount(4);
  await save.last().click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('openst_favs')!))).toEqual([
    'shared',
    items[2]!.sub_id,
    'missing',
    items[3]!.sub_id,
  ]);
  await page.getByRole('button', { name: '我的收藏 (4)' }).click();
  await expect(page.getByRole('button', { name: '取消收藏' })).toHaveCount(4);
  await page.getByRole('button', { name: '取消收藏' }).first().click();
  await expect(page.getByRole('button', { name: /^查看 / })).toHaveCount(2);
});

test('catalog retry clears the error, can fail again and recovers without navigation', async ({ page }) => {
  let attempts = 0;
  let documents = 0;
  page.on('request', (request) => {
    if (request.isNavigationRequest()) documents++;
  });
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/database.*.json', async (route) => {
    attempts++;
    if (attempts === 2) await pending;
    if (attempts <= 2) await route.fulfill({ status: 503, json: {} });
    else await route.continue();
  });
  await page.goto('/archive');
  const retry = page.getByRole('button', { name: '重试' });
  await retry.click();
  await expect.poll(() => attempts).toBe(2);
  await expect(retry).toBeHidden();
  release();
  await expect(retry).toBeVisible();
  expect(documents).toBe(1);
  await retry.click();
  await expect.poll(() => attempts).toBe(3);
  await page.getByRole('button', { name: '下一页' }).click();
  await expect(page.getByRole('spinbutton', { name: '跳转页码' })).toHaveValue('2');
  expect(documents).toBe(1);
});

test('opening a deep link reuses the catalog preload', async ({ page, request }) => {
  const catalog = (await (await request.get('/archive/data/database.json')).json()) as ArchiveItem[];
  const item = catalog[0]!;
  const requests: string[] = [];
  page.on('request', (request) => {
    if (/\/database\.[^/]+\.json$/.test(request.url())) requests.push(request.url());
  });

  await page.goto(`/archive?${item.sub_id}`);
  await expect(page.getByRole('dialog', { name: item.name })).toBeVisible();
  const preload = page.locator('link[rel=preload][as=fetch][href*="/database."]');
  await expect(preload).toHaveCount(1);
  const url = await preload.evaluate((link: HTMLLinkElement) => link.href);
  expect(requests).toEqual([url]);
  expect(
    await page.evaluate(
      (url) =>
        performance
          .getEntriesByName(url, 'resource')
          .map((entry) => (entry as PerformanceResourceTiming).initiatorType),
      url,
    ),
  ).toEqual(['link']);
});

test.describe('mobile archive', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('unfavorited cards show a favorite button before the first tap', async ({ page }) => {
    await page.goto('/archive');
    const favorite = page.getByRole('button', { name: '收藏', exact: true }).first();
    await expect(favorite).toHaveCSS('opacity', '1');
    await favorite.tap();
    await expect(page.getByRole('button', { name: '取消收藏' })).toBeVisible();
  });
});

test('archive pagination, tags, search, favorites and history use the loaded catalog', async ({ page, request }) => {
  const catalog = (await (await request.get('/archive/data/database.json')).json()) as ArchiveItem[];
  const item = catalog.find((entry) => entry.sub_id === 'sub-1782403150143')!;
  const tag = '1.19+';
  await page.route('**/api/auth/session', (route) => route.fulfill({ json: null }));
  await page.route('**/api/stats?*', (route) => route.fulfill({ json: { count: 1 } }));
  await page.goto('/archive', { waitUntil: 'networkidle' });

  const openItem = page.getByRole('button', { name: `查看 ${item.name}`, exact: true });
  await expect(openItem).toBeVisible();
  const cardImage = openItem.getByRole('img', { name: item.name });
  await expect.poll(() => cardImage.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  expect(await cardImage.evaluate((img: HTMLImageElement) => img.currentSrc)).toContain('%5B1.19%2B%5D');
  await page.getByRole('button', { name: '下一页' }).click();
  await expect(page.getByRole('spinbutton', { name: '跳转页码' })).toHaveValue('2');
  await expect(openItem).toHaveCount(0);
  const firstResult = page.getByRole('button', { name: /^查看 / }).first();
  await expect(firstResult).toBeInViewport();
  await page.getByRole('button', { name: '上一页' }).click();
  await expect(openItem).toBeInViewport();

  const jump = page.getByRole('spinbutton', { name: '跳转页码' });
  await jump.scrollIntoViewIfNeeded();
  await jump.fill('2');
  await jump.press('Enter');
  await expect(openItem).toHaveCount(0);
  await expect(firstResult).toBeInViewport();
  await page.getByRole('button', { name: '上一页' }).click();

  await page.getByRole('button', { name: tag, exact: true }).click();
  const unrelated = catalog.find((entry) => !entry.tags.includes(tag))!;
  await expect(page.getByRole('button', { name: `查看 ${unrelated.name}`, exact: true })).toHaveCount(0);
  await expect(openItem).toBeVisible();
  await page.getByRole('button', { name: '清除所有筛选' }).click();

  await page.getByPlaceholder('搜索存档/作者/简介/标签...').fill(item.name);
  await expect(openItem).toBeVisible();
  await expect(page.getByRole('button', { name: /^查看 / })).toHaveCount(1);
  await page.getByRole('button', { name: '收藏', exact: true }).click();
  await page.getByRole('button', { name: '清空搜索' }).click();
  const favorites = page.getByRole('button', { name: '我的收藏 (1)' });
  await favorites.click();
  await expect(page.getByRole('button', { name: /^查看 / })).toHaveCount(1);

  await openItem.focus();
  await page.keyboard.press('Enter');
  const detail = page.getByRole('dialog', { name: item.name, exact: true });
  await expect(detail.getByRole('button', { name: '关闭' })).toBeFocused();
  await expect(page).toHaveURL(new RegExp(`\\?${item.sub_id}$`));
  const openZoom = detail.getByRole('button', { name: `放大预览图：${item.name}` });
  await expect.poll(() => openZoom.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  expect(await openZoom.evaluate((img: HTMLImageElement) => img.currentSrc)).toContain('%5B1.19%2B%5D');
  await page.keyboard.press('Tab');
  await expect(openZoom).toBeFocused();
  await page.keyboard.press('Enter');
  const zoom = page.getByRole('dialog', { name: `图片预览：${item.name}` });
  const original = new URL(item.original || item.preview, page.url()).href;
  const fullImage = zoom.getByRole('img', { name: item.name });
  const fullImageUrl = await fullImage.evaluate((img: HTMLImageElement) => img.src);
  expect(fullImageUrl).toContain('%5B1.19%2B%5D');
  expect(decodeURIComponent(fullImageUrl)).toBe(decodeURIComponent(original));
  await expect.poll(() => fullImage.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(zoom.getByRole('button', { name: '关闭' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(zoom.getByRole('button', { name: '关闭' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(zoom).toBeHidden();
  await expect(openZoom).toBeFocused();

  await page.goBack();
  await expect(detail).toBeHidden();
  await expect(openItem).toBeFocused();
  await page.goForward();
  await expect(detail.getByRole('button', { name: '关闭' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(detail).toBeHidden();
  await page.reload();
  await expect(favorites).toBeVisible();
});
