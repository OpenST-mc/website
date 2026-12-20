// @vitest-environment node
import JSZip from 'jszip';
import { afterEach, expect, it, vi } from 'vite-plus/test';
import { submitIssue } from '../../src/lib/http/api.ts';
import { proxyHeaders, signUploadToken } from '../../src/lib/auth/proxy-sign.ts';
import { TestBucket } from '../helpers/r2.ts';

const { default: worker } = await import(/* @vite-ignore */ `${process.cwd()}/workers/src/index.js`);
const secret = 'test-secret';
const origin = 'https://openstmc.com';
const api = 'https://api.openstmc.com';

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each([19, 21])('stores and downloads a %i MiB ZIP with temporary review resources', async (size) => {
  const bucket = new TestBucket();
  const env = { WORKER_PROXY_SECRET: secret, SUBMISSION_BUCKET: bucket };
  let issueBody: string | undefined;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/submit-issue') {
      const rawBody = init?.body;
      if (typeof rawBody !== 'string') throw new Error('Expected fetch body to be a string');
      const body = new TextEncoder().encode(rawBody);
      const request = new Request(api + url, init);
      const headers = await proxyHeaders(request, secret, body.buffer, 'editor');
      for (const [name, value] of Object.entries(headers)) request.headers.set(name, value);
      return worker.fetch(request, env);
    }
    if (url.endsWith('/issues')) {
      const rawBody = init?.body;
      if (typeof rawBody !== 'string') throw new Error('Expected fetch body to be a string');
      issueBody = JSON.parse(rawBody).body;
      return Response.json({ number: 42 });
    }
    throw new Error(`Unexpected external request: ${url}`);
  });
  const { token } = await signUploadToken(secret, 'octocat');
  const headers = { origin, 'x-openst-upload-token': token, 'x-openst-upload-user': 'octocat' };
  const archive = new JSZip();
  archive.file('test.litematic', new Uint8Array(size * 1024 * 1024));
  const zip = await archive.generateAsync({ type: 'blob' });
  const form = new FormData();
  form.set('name', 'Test');
  form.set('zip', zip, 'archive.zip');
  form.set('preview', new Blob(['preview'], { type: 'image/png' }), 'preview.png');
  const request = new Request(`${api}/api/archive-upload`, { method: 'POST', headers, body: form });
  const response = await worker.fetch(request, env);
  expect(response.status).toBe(200);
  const result = await response.json();
  expect(result).toMatchObject({
    success: true,
    downloadUrl: expect.any(String),
    previewUrl: expect.any(String),
    expiresAt: expect.any(String),
  });
  expect(result).not.toHaveProperty('filePath');
  const download = await worker.fetch(new Request(result.downloadUrl), env);
  expect(Buffer.from(await download.arrayBuffer()).equals(Buffer.from(await zip.arrayBuffer()))).toBe(true);
  const image = await worker.fetch(new Request(result.previewUrl), env);
  expect(image.headers.get('content-type')).toBe('image/png');
  expect(await image.text()).toBe('preview');
  const instructions =
    `**存档审核**: [下载投稿全量包](${result.downloadUrl})\n` +
    `[查看预览图](${result.previewUrl})\n临时文件保留 7 天，到期时间：${result.expiresAt}`;
  const body = `## 机器投递: Test\n\n> [!IMPORTANT]\n> ${instructions}\n\nDetails`;
  expect((await submitIssue({ title: 'Test', body, labels: ['档案馆'] })).status).toBe(200);
  expect(issueBody).toBe(body);
});
