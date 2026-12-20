// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { TestBucket } from '../helpers/r2.ts';
import { worker } from '../helpers/worker.ts';

let bucket: TestBucket;
let issueBody: Record<string, unknown> | undefined;
let issueStatus: number;
let issueResult: unknown;

beforeEach(() => {
  bucket = new TestBucket();
  issueBody = undefined;
  issueStatus = 200;
  issueResult = { number: 42, html_url: 'https://github.com/OpenST-mc/Submissions/issues/42' };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url.endsWith('/user')) return Response.json({ login: 'verified-user' });
    if (url.endsWith('/issues')) {
      if (typeof init?.body !== 'string') throw new Error('Expected issue JSON');
      issueBody = JSON.parse(init.body);
      return Response.json(issueResult, { status: issueStatus });
    }
    throw new Error(`Unexpected external request: ${url}`);
  });
});
afterEach(() => vi.unstubAllGlobals());

function submit(customBody?: string, configured = true) {
  const form = new FormData();
  form.set('file', new File(['wiki zip'], 'wiki.zip', { type: 'application/zip' }));
  form.set('title', 'Wiki title');
  form.set('path', 'machines/example');
  form.set('user', 'unverified-user');
  if (customBody !== undefined) form.set('body', customBody);
  return worker.fetch(
    new Request('https://api.openstmc.com/api/wiki/submit-archive', {
      method: 'POST',
      headers: { origin: 'https://wiki.openstmc.com', authorization: 'Bearer fixture' },
      body: form,
    }),
    configured ? { SUBMISSION_BUCKET: bucket } : {},
  );
}

describe('Wiki temporary submissions', () => {
  it.each([undefined, 'Custom submission details'])('links the stored ZIP with custom text %o', async (customBody) => {
    const response = await submit(customBody);
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data).toMatchObject({
      success: true,
      issueNumber: 42,
      html_url: expect.any(String),
      downloadUrl: expect.stringContaining('/tmp/submissions/'),
      expiresAt: expect.any(String),
    });
    expect(bucket.objects.size).toBe(1);
    expect(issueBody?.labels).toEqual(['wiki']);
    expect(issueBody?.body).toContain(data.downloadUrl);
    expect(issueBody?.body).toContain(data.expiresAt);
    expect(issueBody?.body).not.toContain('Telegram');
    if (customBody) expect(issueBody?.body).toContain(customBody);
    else expect(issueBody?.body).toContain('@verified-user');
  });

  it('handles missing bindings and failed writes before creating issues', async () => {
    expect((await submit(undefined, false)).status).toBe(503);
    bucket.failWriteAt = 1;
    expect((await submit()).status).toBe(502);
    expect(issueBody).toBeUndefined();
  });

  it('retains the expiring ZIP after issue creation fails', async () => {
    issueStatus = 500;
    expect((await submit()).status).toBe(500);
    expect(bucket.objects.size).toBe(1);
    expect([...bucket.objects.values()][0]?.customMetadata.expiresAt).toBeTruthy();
  });

  it.each([{}, { number: 42, html_url: 'https://attacker.example/issues/42' }])(
    'does not claim success for malformed upstream issue %o',
    async (result) => {
      issueResult = result;
      expect((await submit()).status).toBe(502);
      expect(bucket.objects.size).toBe(1);
    },
  );
});
