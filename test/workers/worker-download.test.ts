// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { TestBucket } from '../helpers/r2.ts';
import { worker } from '../helpers/worker.ts';

const id = '12345678-1234-4234-8234-123456789abc';
const key = `submissions/tmp/${id}/archive.zip`;
const path = `/tmp/submissions/${id}/archive.zip`;
const expiresAt = '2026-12-27T12:00:00.000Z';
const origin = 'https://openstmc.com';
let bucket: TestBucket;

function download(method = 'GET', pathname = path, env: Record<string, unknown> = { SUBMISSION_BUCKET: bucket }) {
  return worker.fetch(new Request(`https://api.openstmc.com${pathname}`, { method, headers: { origin } }), env);
}

beforeEach(async () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse(expiresAt) - 1);
  bucket = new TestBucket();
  await bucket.put(key, new Blob(['original bytes']), {
    httpMetadata: { contentType: 'application/zip', contentDisposition: "attachment; filename*=UTF-8''test.zip" },
    customMetadata: { expiresAt },
  });
});

afterEach(() => vi.restoreAllMocks());

describe('temporary downloads', () => {
  it.each(['GET', 'HEAD'])('serves %s bytes/metadata before expiry', async (method) => {
    const response = await download(method);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/zip');
    expect(response.headers.get('content-length')).toBe('14');
    expect(response.headers.get('content-disposition')).toContain('test.zip');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('access-control-allow-origin')).toBe(origin);
    expect(await response.text()).toBe(method === 'GET' ? 'original bytes' : '');
  });

  it.each(['GET', 'HEAD'])('returns 410 exactly at expiresAt for %s with a controlled clock', async (method) => {
    vi.mocked(Date.now).mockReturnValue(Date.parse(expiresAt));
    const response = await download(method);
    expect(response.status).toBe(410);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.text()).not.toContain('original bytes');
    if (method === 'HEAD') expect(response.body).toBeNull();
  });

  it('returns 410 after expiry while the object still exists', async () => {
    vi.mocked(Date.now).mockReturnValue(Date.parse(expiresAt) + 1);
    expect((await download()).status).toBe(410);
    expect(bucket.objects.has(key)).toBe(true);
  });

  it.each([undefined, 'not a date'])('rejects invalid expiry %o', async (expiry) => {
    bucket.objects.get(key)!.customMetadata = expiry ? { expiresAt: expiry } : {};
    expect((await download()).status).toBe(410);
  });

  it('returns 410 for an object removed by lifecycle cleanup', async () => {
    bucket.objects.clear();
    expect((await download()).status).toBe(410);
  });

  it.each(['POST', 'DELETE', 'PUT'])('rejects %s without storage access', async (method) => {
    bucket.failRead = true;
    const response = await download(method);
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('GET, HEAD, OPTIONS');
  });

  it.each([
    `/tmp/submissions/${id}/other.txt`,
    '/tmp/submissions/invalid/archive.zip',
    `/tmp/submissions/${id}/%2farchive.zip`,
  ])('rejects malformed path %s', async (pathname) => {
    bucket.failRead = true;
    expect((await download('GET', pathname)).status).toBe(400);
  });

  it.each(['GET', 'HEAD'])('handles missing bindings and read failures for %s', async (method) => {
    expect((await download(method, path, {})).status).toBe(503);
    bucket.failRead = true;
    const response = await download(method);
    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain('Private storage details');
    if (method === 'HEAD') expect(response.body).toBeNull();
  });

  it('advertises HEAD in preflight without broadening allowed origins', async () => {
    const response = await download('OPTIONS');
    expect(response.headers.get('access-control-allow-methods')).toContain('HEAD');
    expect(response.headers.get('access-control-allow-origin')).toBe(origin);
  });
});
