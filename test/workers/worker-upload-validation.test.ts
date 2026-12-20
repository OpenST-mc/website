// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vite-plus/test';
import { signUploadToken } from '../../src/lib/auth/proxy-sign.ts';
import { TestBucket } from '../helpers/r2.ts';
import { worker } from '../helpers/worker.ts';

const secret = 'upload-validation-secret';
const origin = 'https://openstmc.com';
let bucket: TestBucket;

beforeEach(() => {
  bucket = new TestBucket();
});

function validForm() {
  const form = new FormData();
  form.set('name', 'Test');
  form.set('zip', new File(['zip'], 'archive.zip', { type: 'application/zip' }));
  form.set('preview', new File(['image'], 'preview.png', { type: 'image/png' }));
  return form;
}

async function send(body: BodyInit, options: { headers?: HeadersInit; login?: string; configured?: boolean } = {}) {
  const login = options.login ?? crypto.randomUUID();
  const { token } = await signUploadToken(secret, login);
  const headers = new Headers({ origin, 'x-openst-upload-token': token, 'x-openst-upload-user': login });
  for (const [name, value] of new Headers(options.headers)) headers.set(name, value);
  const init = { method: 'POST', headers, body, duplex: 'half' };
  return worker.fetch(new Request('https://api.openstmc.com/api/archive-upload', init), {
    WORKER_PROXY_SECRET: secret,
    ...(options.configured === false ? {} : { SUBMISSION_BUCKET: bucket }),
  });
}

describe('archive upload boundary validation', () => {
  it.each(['name', 'zip', 'preview'])('rejects missing %s before storage writes', async (field) => {
    const form = validForm();
    form.delete(field);
    expect((await send(form)).status).toBe(400);
    expect(bucket.writes).toBe(0);
  });

  it.each([
    ['zip', 'not a file'],
    ['preview', 'not a file'],
    ['zip', new File(['zip'], 'archive.exe', { type: 'application/zip' })],
    ['preview', new File(['image'], 'preview.svg', { type: 'image/svg+xml' })],
    ['zip', new File([], 'empty.zip', { type: 'application/zip' })],
  ])('rejects invalid %s value', async (field, value) => {
    const form = validForm();
    form.set(field, value);
    expect((await send(form)).status).toBe(400);
    expect(bucket.writes).toBe(0);
  });

  it.each<[string, string]>([
    ['origin', 'https://attacker.example'],
    ['x-openst-upload-token', 'invalid'],
  ])('rejects unauthorized writes %s', async (name, value) => {
    const headers = { [name]: value };
    expect([401, 403]).toContain((await send(validForm(), { headers })).status);
    expect(bucket.writes).toBe(0);
  });

  it('handles malformed multipart data and wrong media types', async () => {
    expect(
      (await send('invalid', { headers: { 'content-type': 'multipart/form-data; boundary=broken' } })).status,
    ).toBe(400);
    expect((await send('invalid')).status).toBe(415);
    expect(bucket.writes).toBe(0);
  });

  it('reports an absent R2 binding', async () => {
    const response = await send(validForm(), { configured: false });
    expect(response.status).toBe(503);
    expect(response.headers.get('access-control-allow-origin')).toBe(origin);
  });

  it.each([-1, 0, 1])('enforces the actual 50 MiB multipart boundary at offset %i', async (offset) => {
    const boundary = 'openst-boundary';
    const prefix =
      '--openst-boundary\r\nContent-Disposition: form-data; name="name"\r\n\r\nTest\r\n' +
      '--openst-boundary\r\nContent-Disposition: form-data; name="preview"; filename="preview.png"\r\n' +
      'Content-Type: image/png\r\n\r\nimage\r\n' +
      '--openst-boundary\r\nContent-Disposition: form-data; name="zip"; filename="archive.zip"\r\n' +
      'Content-Type: application/zip\r\n\r\n';
    const suffix = '\r\n--openst-boundary--\r\n';
    const size = 50 * 1024 * 1024 + offset;
    const body = new Blob([prefix, new Uint8Array(size - prefix.length - suffix.length), suffix]);
    const response = await send(body.stream(), {
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}`, 'content-length': '1' },
    });
    expect(response.status).toBe(offset > 0 ? 413 : 200);
    expect(bucket.writes).toBe(offset > 0 ? 0 : 2);
  });

  it('enforces the existing per-uploader rate limit', async () => {
    for (let count = 0; count < 30; count += 1) {
      const response = await send(validForm(), {
        login: 'rate-limited-contributor',
        headers: { 'cf-connecting-ip': `rate-${count}` },
      });
      expect(response.status).toBe(200);
    }
    const response = await send(validForm(), {
      login: 'rate-limited-contributor',
      headers: { 'cf-connecting-ip': 'rate-final' },
    });
    expect(response.status).toBe(429);
    expect(bucket.writes).toBe(60);
  });
});
