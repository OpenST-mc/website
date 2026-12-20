import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import type { ArchiveItem } from '../src/lib/contracts/types';

// Reject serious or critical axe violations on key pages (WCAG 2
// A/AA).
// Maintainer exception (2026-10): retain dark colors and waive
// color-contrast.
const a11yPages = ['/', '/health', '/admin_tools', '/archive'];

for (const path of a11yPages) {
  test(`axe: no serious/critical violations on ${path}`, async ({ page }) => {
    await page.goto(path);
    // Wait for the home page's font-loading skeleton to disappear;
    // its background-clip text can confuse axe contrast detection.
    await page
      .waitForFunction(() => document.body.classList.contains('ready'), undefined, { timeout: 5000 })
      .catch(() => undefined);

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .disableRules(['color-contrast'])
      .analyze();
    const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    if (serious.length > 0) {
      console.log(
        `[a11y] ${path} ` +
          JSON.stringify(
            serious.map((v) => ({
              id: v.id,
              nodes: v.nodes.map((n) => ({
                target: n.target,
                why: n.failureSummary?.split('\n')[1]?.trim(),
                html: n.html.slice(0, 140),
              })),
            })),
          ),
      );
    }
    expect(serious.map((v) => v.id)).toEqual([]);
  });
}

// Require keyboard-accessible cards, Escape dismissal and managed
// focus.
test('archive detail modal supports keyboard open/close', async ({ page }) => {
  await page.goto('/archive');
  const firstCard = page.getByRole('button', { name: /^查看 / }).first();
  await firstCard.click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('archive sidebar drawer opens and closes with Escape on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 800 });
  await page.goto('/archive');
  await page.getByRole('button', { name: '打开筛选菜单' }).click();

  const drawer = page.getByRole('dialog', { name: '筛选菜单' });
  await expect(drawer).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
});

test('image preview keeps Escape and focus in the topmost native dialog', async ({ page }) => {
  await page.goto('/archive');
  const trigger = page.getByRole('button', { name: /^查看 / }).first();
  await trigger.click();
  const details = page.locator('dialog.detail-modal-container');
  await expect(details).toBeVisible();
  const image = details.getByRole('button', { name: /^放大预览图/ });
  await image.focus();
  await image.press('Enter');
  const zoom = page.getByRole('dialog', { name: /^图片预览/ });
  await expect(zoom).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(zoom.locator(':focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(zoom).toBeHidden();
  await expect(details).toBeVisible();
  await expect(image).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(details).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('download acceleration toggles from its visible switch track and persists', async ({ page, request }) => {
  const catalog = (await (await request.get('/archive/data/database.json')).json()) as ArchiveItem[];
  const item = catalog.find((entry) => entry.filename.endsWith('.zip'))!;
  await page.goto(`/archive?${item.sub_id}`);
  const checkbox = page.getByRole('checkbox', { name: 'GitHub 下载加速' });
  const download = page.getByRole('link', { name: '下载文件' });
  const track = checkbox.locator('..');
  await expect(checkbox).toBeChecked();
  const accelerated = `/api/download?id=${encodeURIComponent(item.sub_id)}`;
  await expect(download).toHaveAttribute('href', accelerated);
  await track.click();
  await expect(checkbox).not.toBeChecked();
  await expect(download).toHaveAttribute('href', `${accelerated}&raw=1`);
  await track.click();
  await expect(checkbox).toBeChecked();
  await expect(download).toHaveAttribute('href', accelerated);
  await checkbox.focus();
  await checkbox.press('Space');
  await expect(checkbox).not.toBeChecked();
  await page.reload();
  await expect(checkbox).not.toBeChecked();
  await expect(download).toHaveAttribute('href', `${accelerated}&raw=1`);
});

test('browser history closes the image preview together with its details', async ({ page }, info) => {
  await page.goto('/archive');
  const trigger = page.getByRole('button', { name: /^查看 / }).first();
  await trigger.click();
  await page.getByRole('button', { name: /^放大预览图/ }).click();
  const zoom = page.getByRole('dialog', { name: /^图片预览/ });
  await expect(zoom).toBeVisible();
  await page.screenshot({ path: info.outputPath('zoom-before-history.png') });
  await page.goBack();
  await expect(page).toHaveURL(/\/archive\/?$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await page.locator('body').evaluate((body) => body.style.overflow)).toBe('');
  await expect(trigger).toBeFocused();
  await page.screenshot({ path: info.outputPath('archive-after-history.png') });
  await page.goForward();
  await expect(page.locator('dialog.detail-modal-container')).toBeVisible();
  await expect(zoom).toHaveCount(0);
});

for (const width of [320, 768, 1024, 1440]) {
  test(`submission controls fit a ${width}px viewport`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/api/auth/session', (route) => route.fulfill({ json: { user: { name: 'Layout tester' } } }));
    await page.goto('/upload');
    await expect(page.getByRole('textbox', { name: '作品名称' })).toBeVisible();
    for (const control of await page.getByRole('textbox').all()) {
      const box = await control.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    }
    await page.screenshot({ path: info.outputPath(`submission-${width}.png`), fullPage: true });
  });
}
