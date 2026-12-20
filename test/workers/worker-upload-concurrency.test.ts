// @vitest-environment node
import { afterEach, expect, it, vi } from 'vite-plus/test';
import { signUploadToken } from '../../src/lib/auth/proxy-sign.ts';
import { TestBucket } from '../helpers/r2.ts';
import { worker } from '../helpers/worker.ts';

afterEach(() => vi.restoreAllMocks());

it('bounds concurrent archive and Wiki upload memory and releases the slot', async () => {
  const bucket = new TestBucket();
  const env = { WORKER_PROXY_SECRET: 'concurrency-test', SUBMISSION_BUCKET: bucket };
  const { token } = await signUploadToken(env.WORKER_PROXY_SECRET, 'contributor');
  const headers = {
    origin: 'https://openstmc.com',
    'x-openst-upload-token': token,
    'x-openst-upload-user': 'contributor',
  };
  function request(path = '/api/archive-upload') {
    const form = new FormData();
    form.set('name', 'Test');
    form.set('zip', new File(['zip'], 'archive.zip', { type: 'application/zip' }));
    form.set('preview', new File(['image'], 'preview.png', { type: 'image/png' }));
    return new Request(`https://api.openstmc.com${path}`, { method: 'POST', headers, body: form });
  }
  let release: () => void = () => {};
  let started: () => void = () => {};
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  const writing = new Promise<void>((resolve) => {
    started = resolve;
  });
  const put = bucket.put.bind(bucket);
  vi.spyOn(bucket, 'put').mockImplementationOnce(async (...args) => {
    started();
    await waiting;
    return put(...args);
  });
  const first = worker.fetch(request(), env);
  await writing;
  try {
    for (const path of ['/api/archive-upload', '/api/wiki/submit-archive']) {
      const response = await worker.fetch(request(path), env);
      expect(response.status).toBe(503);
      expect(response.headers.get('retry-after')).toBe('1');
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(response.headers.get('access-control-allow-origin')).toBe('https://openstmc.com');
    }
  } finally {
    release();
  }
  expect((await first).status).toBe(200);
  expect((await worker.fetch(request(), env)).status).toBe(200);
});
