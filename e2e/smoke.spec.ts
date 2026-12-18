import { test, expect } from '@playwright/test';

// Require readable SSG content before JavaScript executes.
test('home page is server-rendered with head + content', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('OpenST | Portal');
  await expect(page.getByText('进入档案馆')).toBeVisible();
});

test('SSG HTML already contains the content before hydration', async ({ request }) => {
  const res = await request.get('/');
  expect(res.status()).toBe(200);
  const html = await res.text();
  expect(html).toContain('进入档案馆');
  expect(html).toContain('<title>OpenST | Portal</title>');
});
