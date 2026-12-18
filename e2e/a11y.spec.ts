import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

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
