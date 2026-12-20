// @vitest-environment node
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { TestBucket } from '../helpers/r2.ts';

const moduleUrl = pathToFileURL(`${process.cwd()}/workers/src/lib/submission-storage.js`).href;
const { storeSubmission, isExpired } = (await import(/* @vite-ignore */ moduleUrl)) as {
  storeSubmission(
    this: void,
    env: { SUBMISSION_BUCKET?: TestBucket },
    origin: string,
    files: { archive: File; preview?: File; filename: string },
  ): Promise<{ downloadUrl: string; previewUrl?: string; expiresAt: string }>;
  isExpired(this: void, object: { customMetadata?: { expiresAt?: string } }): boolean;
};
const now = Date.parse('2026-12-20T12:00:00.000Z');
const expiresAt = '2026-12-27T12:00:00.000Z';
const archive = new File(['original bytes'], 'original.zip', { type: 'application/zip' });
const preview = new File(['image'], 'original.png', { type: 'image/png' });

afterEach(() => vi.restoreAllMocks());

describe('temporary R2 storage', () => {
  it('stores original bytes and shared expiry without using display names as keys', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(now);
    const bucket = new TestBucket();
    const files = { archive, preview, filename: 'Archive_测试/unsafe.zip' };
    const first = await storeSubmission({ SUBMISSION_BUCKET: bucket }, 'https://api.openstmc.com', files);
    const second = await storeSubmission({ SUBMISSION_BUCKET: bucket }, 'https://api.openstmc.com', files);
    expect(first.expiresAt).toBe(expiresAt);
    expect(first.previewUrl).toContain('/preview.png');
    expect(first.downloadUrl).not.toBe(second.downloadUrl);
    expect(bucket.objects.size).toBe(4);
    for (const [key, object] of bucket.objects) {
      expect(key).toMatch(/^submissions\/tmp\/[0-9a-f-]{36}\/(archive.zip|preview.png)$/);
      expect(object.customMetadata.expiresAt).toBe(expiresAt);
      expect(object.httpMetadata.contentDisposition).not.toContain('\r');
      expect(await object.bytes.text()).toBe(key.endsWith('.zip') ? 'original bytes' : 'image');
    }
  });

  it('reports absent bindings without exposing credentials', async () => {
    await expect(
      storeSubmission({}, 'https://api.openstmc.com', { archive, filename: 'archive.zip' }),
    ).rejects.toMatchObject({ status: 503 });
  });

  it('keeps partially stored files expiring without claiming success', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(now);
    const bucket = new TestBucket();
    bucket.failWriteAt = 2;
    await expect(
      storeSubmission({ SUBMISSION_BUCKET: bucket }, 'https://api.openstmc.com', {
        archive,
        preview,
        filename: 'archive.zip',
      }),
    ).rejects.toMatchObject({ status: 502 });
    expect(bucket.objects.size).toBe(1);
    expect([...bucket.objects.values()][0]?.customMetadata.expiresAt).toBe(expiresAt);
  });

  it.each([-1, 0, 1])('checks expiry at offset %i ms using a controlled clock', (offset) => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse(expiresAt) + offset);
    expect(isExpired({ customMetadata: { expiresAt } })).toBe(offset >= 0);
  });

  it.each([undefined, {}, { expiresAt: 'invalid' }])('rejects invalid expiry metadata %o', (customMetadata) => {
    expect(isExpired({ customMetadata })).toBe(true);
  });
});
