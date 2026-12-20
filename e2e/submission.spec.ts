import { readFile, truncate, writeFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import JSZip from 'jszip';
import type { ArchiveItem } from '../src/lib/contracts/types';

const previewInput = 'input[accept=".png,.jpg,.jpeg,.webp"]';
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
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  const totalLimit = info.outputPath('large.litematic');
  await writeFile(totalLimit, '');
  await truncate(totalLimit, 50 * 1024 * 1024);

  let signedIn = false;
  let tokenRequests = 0;
  let uploadAttempts = 0;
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
    const zip = await JSZip.loadAsync(await (form.get('zip') as File).arrayBuffer());
    expect(await zip.file('Test build/test.litematic')?.async('nodebuffer')).toEqual(projection.buffer);
    expect(await zip.file('Test build/preview.png')?.async('nodebuffer')).toEqual(preview.buffer);
    expect(JSON.parse((await zip.file('Test build/info.json')?.async('text')) ?? '')).toMatchObject({
      name: 'Test build',
      author: 'Test author',
      description: '## Test Markdown',
    });
    await route.fulfill({
      status: uploadAttempts === 1 ? 503 : 200,
      headers: cors,
      json: {
        success: true,
        downloadUrl: 'https://api.openstmc.com/tmp/submissions/12345678-1234-4234-8234-123456789abc/archive.zip',
        previewUrl: 'https://api.openstmc.com/tmp/submissions/12345678-1234-4234-8234-123456789abc/preview.png',
        expiresAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
      },
    });
  });
  await page.route('**/api/submit-issue', async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({
      title: '[档案馆] Test build @Test author',
      body: expect.stringContaining('## Test Markdown'),
    });
    expect(route.request().postDataJSON().body).toContain('临时文件保留 7 天');
    expect(route.request().postDataJSON().body).toContain('/archive.zip');
    expect(route.request().postDataJSON().body).toContain('/preview.png');
    expect(route.request().postDataJSON().body).not.toContain('Telegram');
    await route.fulfill({ json: { html_url: issueUrl } });
  });

  await page.goto('/upload');
  const signIn = page.getByRole('button', { name: '使用 GitHub 账号登录' });
  await expect(signIn).toBeVisible();
  await signIn.click();
  await expect(page.getByRole('button', { name: '注销登录' })).toBeVisible();

  const submit = page.getByRole('button', { name: '确认并提交投稿' });
  const image = page.locator(previewInput);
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

  await archive.setInputFiles(projection);
  await submit.focus();
  await expect(submit).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText(/临时文件上传失败（HTTP 503）/)).toBeVisible();
  await expect(page.getByPlaceholder('作品名称')).toHaveValue('Test build');
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(page.getByRole('heading', { name: '投递成功！' })).toBeVisible();
  await expect(page.getByRole('link', { name: '查看审核 Issue' })).toHaveAttribute('href', issueUrl);
  expect(uploadAttempts).toBe(2);
  expect(pageErrors).toEqual([]);
});

test('admin packer downloads the entered metadata and files and clears the form', async ({ page }) => {
  await page.goto('/admin_tools', { waitUntil: 'networkidle' });
  await page.getByPlaceholder('作品名称').fill('Staff build');
  await page.getByPlaceholder('作者').fill('Staff author');
  await page.getByPlaceholder('Markdown 简介...').fill('## Staff Markdown');
  await expect(page.getByRole('heading', { name: 'Staff Markdown' })).toBeVisible();
  await page.locator(previewInput).setInputFiles(preview);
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
  await expect(page.locator(previewInput)).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Pack & Download' })).toBeDisabled();
});

test('admin editor replaces the live preview and saves edited metadata', async ({ page, request }) => {
  const [item] = (await (await request.get('/archive/data/database.json')).json()) as ArchiveItem[];
  const revision = 'a'.repeat(40);
  const previewRevision = 'b'.repeat(40);
  const grant = 'test-preview-grant';
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({ json: { user: { name: 'QA admin', isAdmin: true } } }),
  );
  await page.route('**/api/admin/upload-grant', async (route) => {
    expect(route.request().postDataJSON()).toEqual({
      action: 'update-preview',
      folder: item!.sub_id,
      revision,
      name: preview.name,
    });
    await route.fulfill({ json: { grant } });
  });
  await page.route('https://api.openstmc.com/api/admin/update-preview', async (route) => {
    const request = route.request();
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'authorization, content-type',
    };
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers });
      return;
    }
    expect(request.method()).toBe('POST');
    expect(request.headers()['authorization']).toBe(`Upload ${grant}`);
    expect(request.postDataBuffer()).toEqual(preview.buffer);
    await route.fulfill({ headers, json: { success: true, revision: previewRevision } });
  });
  await page.route('**/api/admin/update-info', async (route) => {
    const input = route.request().postDataJSON();
    if (input.mode === 'edit-state') {
      expect(input).toEqual({ mode: 'edit-state', folder: item!.id });
      return route.fulfill({ json: { ...item, id: item!.sub_id, folder: item!.id, revision } });
    }
    expect(input).toEqual({
      folder: item!.sub_id,
      revision: previewRevision,
      newInfo: { name: 'Edited build', description: '## Edited Markdown' },
    });
    await route.fulfill({ json: { success: true } });
  });

  await page.goto(`/admin_tools/admin_edit?folder=${encodeURIComponent(item!.id)}`);
  const name = page.getByRole('textbox').first();
  await expect(name).toHaveValue(item!.name);
  await name.fill('Edited build');
  await page.locator('textarea').fill('## Edited Markdown');
  await expect(page.getByRole('heading', { name: 'Edited Markdown' })).toBeVisible();
  const chooserEvent = page.waitForEvent('filechooser');
  await page.getByText('更换预览图', { exact: true }).click();
  await expect(page.locator(previewInput)).toBeAttached();
  await (await chooserEvent).setFiles(preview);
  await expect(page.getByRole('img', { name: 'Edited build 预览图' })).toHaveAttribute('src', /^blob:/);
  await expect(page.getByText(/预览图上传成功/)).toBeVisible();
  await page.getByRole('button', { name: '提交修改' }).click();
  await expect(page.getByText(/信息已提交/)).toBeVisible();
  await expect(page).toHaveURL(/\/archive\/?$/);
});
