import { readFile, truncate, writeFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import JSZip from 'jszip';
import type { ArchiveItem } from '../src/lib/types';

const preview = {
  name: 'test.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jK2sAAAAASUVORK5CYII=',
    'base64',
  ),
};
const projection = {
  name: 'test.litematic',
  mimeType: 'application/octet-stream',
  buffer: Buffer.from('Sample projection file'),
};

test('submission validates the packed size, then preserves inputs for a failed upload retry', async ({
  page,
}, info) => {
  const issueUrl = 'https://github.com/OpenST-mc/Submissions/issues/42';
  const totalLimit = info.outputPath('large.litematic');
  const relayLimit = info.outputPath('relay-limit.litematic');
  await writeFile(totalLimit, '');
  await truncate(totalLimit, 50 * 1024 * 1024);
  await writeFile(relayLimit, '');
  await truncate(relayLimit, 20 * 1024 * 1024 + 1);

  let signedIn = false;
  let tokenRequests = 0;
  let uploadAttempts = 0;
  let issueRequests = 0;
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({ json: signedIn ? { user: { name: 'QA user' } } : null }),
  );
  await page.route('**/api/auth/csrf', (route) => route.fulfill({ json: { csrfToken: 'test-csrf' } }));
  await page.route('**/api/auth/signin/github', async (route) => {
    expect(new URLSearchParams(route.request().postData() ?? '').get('callbackUrl')).toBe('/upload');
    signedIn = true;
    await route.fulfill({ json: { url: '/upload' } });
  });
  await page.route('**/api/upload-token', (route) => {
    tokenRequests += 1;
    return route.fulfill({ json: { token: 'test-token', login: 'qa' } });
  });
  await page.route('https://api.openstmc.com/api/archive-upload', async (route) => {
    const request = route.request();
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'content-type, x-openst-upload-token, x-openst-upload-user',
    };
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    uploadAttempts += 1;
    const form = await new Response(new Uint8Array(request.postDataBuffer()!), {
      headers: { 'content-type': request.headers()['content-type']! },
    }).formData();
    const archive = form.get('zip') as File;
    if (archive.size > 20 * 1024 * 1024) {
      await route.fulfill({ status: 500, headers: cors, body: 'Internal Server Error' });
      return;
    }
    const zip = await JSZip.loadAsync(await archive.arrayBuffer());
    expect(await zip.file('Test build/test.litematic')?.async('nodebuffer')).toEqual(projection.buffer);
    expect(await zip.file('Test build/preview.png')?.async('nodebuffer')).toEqual(preview.buffer);
    expect(JSON.parse((await zip.file('Test build/info.json')?.async('text')) ?? '')).toMatchObject({
      name: 'Test build',
      author: 'Test author',
      description: '## Test Markdown',
    });
    await route.fulfill({
      status: uploadAttempts === 2 ? 503 : 200,
      headers: cors,
      json:
        uploadAttempts === 2
          ? { error: 'Internal Server Error' }
          : { success: true, filePath: 'fixture-file', downloadUrl: 'https://api.openstmc.com/dl/fixture-file' },
    });
  });
  await page.route('**/api/submit-issue', async (route) => {
    issueRequests += 1;
    const payload = route.request().postDataJSON();
    expect(payload).toMatchObject({
      title: '[档案馆] Test build @Test author',
      body: expect.stringContaining('## Test Markdown'),
    });
    expect(payload.body).toContain('[点击下载投稿全量包](https://api.openstmc.com/dl/fixture-file)');
    await route.fulfill({ json: { success: true, issueNumber: 42, html_url: issueUrl } });
  });

  await page.goto('/upload');
  const signIn = page.getByRole('button', { name: '使用 GitHub 账号登录' });
  await expect(signIn).toBeVisible();
  await signIn.click();
  await expect(page.getByRole('button', { name: '注销登录' })).toBeVisible();

  const submit = page.getByRole('button', { name: '确认并提交投稿' });
  const image = page.locator('input[accept="image/*"]');
  const archive = page.locator('input[accept=".litematic,.zip"]');
  await expect(submit).toBeDisabled();
  await page.getByPlaceholder('作品名称').fill('Test build');
  await page.getByPlaceholder('你的名称').fill('Test author');
  await page.locator('textarea').fill('## Test Markdown');
  await expect(page.getByRole('heading', { name: 'Test Markdown' })).toBeVisible();
  await image.setInputFiles({ ...preview, name: 'test.txt' });
  await expect(page.getByText(/预览图格式不支持/)).toBeVisible();
  await image.setInputFiles(preview);
  await archive.setInputFiles(totalLimit);
  await submit.click();
  await expect(page.getByText(/投稿总大小超过 50MB 限制/)).toBeVisible();
  expect(tokenRequests).toBe(0);

  await archive.setInputFiles(relayLimit);
  await submit.click();
  await expect(page.getByText(/可能已发送到 Telegram 审核群/)).toBeVisible();
  await expect(page.getByPlaceholder('作品名称')).toHaveValue('Test build');
  await expect(submit).toBeEnabled();
  expect(issueRequests).toBe(0);

  await archive.setInputFiles(projection);
  await submit.click();
  await expect(page.getByText(/Worker 文件中继失败（HTTP 503）/)).toBeVisible();
  await expect(page.getByPlaceholder('作品名称')).toHaveValue('Test build');
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(page.getByRole('heading', { name: '投递成功！' })).toBeVisible();
  await expect(page.getByRole('link', { name: '查看审核 Issue' })).toHaveAttribute('href', issueUrl);
  expect(uploadAttempts).toBe(3);
  expect(issueRequests).toBe(1);
});

test('admin packer downloads the entered metadata and files and clears the form', async ({ page }) => {
  await page.goto('/admin_tools', { waitUntil: 'networkidle' });
  await page.getByPlaceholder('作品名称').fill('Staff build');
  await page.getByPlaceholder('作者').fill('Staff author');
  await page.getByPlaceholder('Markdown 简介...').fill('## Staff Markdown');
  await expect(page.getByRole('heading', { name: 'Staff Markdown' })).toBeVisible();
  await page.locator('input[accept="image/*"]').setInputFiles(preview);
  await page.locator('input[accept=".litematic"]').setInputFiles(projection);
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Pack & Download' }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe('Staff build.zip');
  const zip = await JSZip.loadAsync(await readFile(await download.path()));
  expect(await zip.file('Staff build/test.litematic')?.async('nodebuffer')).toEqual(projection.buffer);
  expect(await zip.file('Staff build/preview.png')?.async('nodebuffer')).toEqual(preview.buffer);
  expect(JSON.parse((await zip.file('Staff build/info.json')?.async('text')) ?? '')).toMatchObject({
    name: 'Staff build',
    author: 'Staff author',
    description: '## Staff Markdown',
  });
  await expect(page.getByPlaceholder('作品名称')).toHaveValue('');
  await expect(page.locator('input[accept="image/*"]')).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Pack & Download' })).toBeDisabled();
});

test('admin editor replaces the live preview and saves edited metadata', async ({ page, request }) => {
  const catalog = (await (await request.get('/archive/data/database.json')).json()) as ArchiveItem[];
  const item = catalog.find((entry) => entry.preview.includes('+'))!;
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({ json: { user: { name: 'QA admin', isAdmin: true } } }),
  );
  await page.route('**/api/admin/edit-state', async (route) => {
    throw new Error(`Unexpected Worker endpoint: ${route.request().url()}`);
  });
  await page.route('**/api/admin/update-preview', async (route) => {
    const request = route.request();
    expect(new URL(request.url()).hostname).toBe('localhost');
    expect(request.method()).toBe('POST');
    const form = await new Response(new Uint8Array(request.postDataBuffer()!), {
      headers: { 'content-type': request.headers()['content-type']! },
    }).formData();
    expect(form.get('folder')).toBe(item!.sub_id);
    const file = form.get('file') as File;
    expect(file.name).toBe(preview.name);
    expect(Buffer.from(await file.arrayBuffer())).toEqual(preview.buffer);
    await route.fulfill({
      json: { success: true, newName: 'preview.png', cleanup: 1 },
    });
  });
  await page.route('**/api/admin/update-info', async (route) => {
    expect(route.request().postDataJSON()).toEqual({
      folder: item!.sub_id,
      newInfo: {
        name: 'Edited build',
        author: item!.author.trim() || '匿名',
        tags: [...new Set(item!.tags.map((tag) => tag.trim()).filter(Boolean))],
        description: '## Edited Markdown',
      },
    });
    await route.fulfill({ json: { success: true } });
  });

  await page.goto(`/admin_tools/admin_edit?folder=${encodeURIComponent(item!.id)}`);
  const name = page.getByRole('textbox').first();
  await expect(name).toHaveValue(item!.name);
  const originalPreview = page.getByRole('img', { name: `${item.name} 预览图` });
  await expect.poll(() => originalPreview.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await name.fill('Edited build');
  await page.locator('textarea').fill('## Edited Markdown');
  await expect(page.getByRole('heading', { name: 'Edited Markdown' })).toBeVisible();
  const chooserEvent = page.waitForEvent('filechooser');
  await page.getByText('更换预览图', { exact: true }).click();
  await (await chooserEvent).setFiles(preview);
  await expect(page.getByRole('img', { name: 'Edited build 预览图' })).toHaveAttribute('src', /^blob:/);
  await expect(page.getByText(/预览图上传成功/)).toBeVisible();
  await page.getByRole('button', { name: '提交修改' }).click();
  await expect(page.getByText(/信息已提交/)).toBeVisible();
  await expect(page).toHaveURL(/\/archive\/?$/);
});
