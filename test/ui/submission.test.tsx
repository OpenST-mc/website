import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import SubmissionPage from '../../src/features/submission/SubmissionPage';
import { notify } from '../../src/lib/feedback/notify';

vi.mock('../../src/features/auth/hooks/useSession', () => ({
  useSession: () => ({ user: { name: 'Tester' }, status: 'authenticated' }),
}));
vi.mock('../../src/lib/feedback/notify', () => ({ notify: vi.fn() }));
vi.mock('jszip', () => ({
  default: class Zip {
    folder() {
      return { file() {} };
    }
    async generateAsync() {
      return new Blob(['package'], { type: 'application/zip' });
    }
  },
}));

const id = '12345678-1234-4234-8234-123456789abc';
const issueUrl = 'https://github.com/OpenST-mc/Submissions/issues/42';
const uploadResult = () => ({
  success: true,
  downloadUrl: `https://api.openstmc.com/tmp/submissions/${id}/archive.zip`,
  previewUrl: `https://api.openstmc.com/tmp/submissions/${id}/preview.png`,
  expiresAt: new Date(Date.now() + 86400_000).toISOString(),
});
let uploadData: unknown;
let issueData: unknown;
let issueStatus: number;
let issueCalls: number;
let issueFailure: boolean;
let sentIssue: string;

beforeEach(async () => {
  uploadData = uploadResult();
  issueData = { html_url: issueUrl };
  issueStatus = 200;
  issueCalls = 0;
  issueFailure = false;
  sentIssue = '';
  vi.stubGlobal('Blob', NodeBlob);
  vi.stubGlobal('File', NodeFile);
  const form = await new Response('--test--\r\n', {
    headers: { 'content-type': 'multipart/form-data; boundary=test' },
  }).formData();
  vi.stubGlobal('FormData', form.constructor);
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/upload-token') return Response.json({ token: 'fixture', login: 'tester' });
    if (url.endsWith('/api/archive-upload')) return Response.json(uploadData);
    if (url === '/api/submit-issue') {
      issueCalls += 1;
      if (typeof init?.body !== 'string') throw new Error('Expected issue JSON');
      sentIssue = init.body;
      if (issueFailure) throw new TypeError('Network unavailable');
      return Response.json(issueData, { status: issueStatus });
    }
    throw new Error(`Unexpected request: ${url}`);
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function submit() {
  render(<SubmissionPage />);
  fireEvent.change(screen.getByPlaceholderText('作品名称'), { target: { value: 'Draft name' } });
  const image = document.querySelector('input[accept=".png,.jpg,.jpeg,.webp"]');
  const archive = document.querySelector('input[accept=".litematic,.zip"]');
  if (!image || !archive) throw new Error('Expected file inputs');
  fireEvent.change(image, { target: { files: [new File(['image'], 'preview.png', { type: 'image/png' })] } });
  fireEvent.change(archive, { target: { files: [new File(['source'], 'source.litematic')] } });
  fireEvent.click(screen.getByRole('button', { name: '确认并提交投稿' }));
}

describe('submission completion and recovery', () => {
  it('creates an issue with temporary resources and expiry before showing success', async () => {
    await submit();
    await screen.findByRole('heading', { name: '投递成功！' });
    expect(screen.getByRole('link', { name: '查看审核 Issue' }).getAttribute('href')).toBe(issueUrl);
    const body = JSON.parse(sentIssue).body;
    expect(body).toContain(uploadResult().downloadUrl);
    expect(body).toContain(uploadResult().previewUrl);
    expect(body).toContain('临时文件保留 7 天');
    expect(body).not.toContain('Telegram');
    expect(body).not.toContain('国内加速');
  });

  it.each([{}, { success: true }, { ...uploadResult(), expiresAt: new Date(0).toISOString() }])(
    'preserves the draft when the upload response is invalid %o',
    async (data) => {
      uploadData = data;
      await submit();
      await waitFor(() => expect(notify).toHaveBeenCalled());
      expect(issueCalls).toBe(0);
      expect(screen.queryByRole('heading', { name: '投递成功！' })).toBeNull();
      expect(screen.getByPlaceholderText('作品名称').getAttribute('value')).toBe('Draft name');
      expect(screen.getByRole('button', { name: '确认并提交投稿' }).hasAttribute('disabled')).toBe(false);
    },
  );

  it.each([{}, { html_url: 'https://github.com/other/repo/issues/42' }])(
    'never reports success for an invalid issue result %o',
    async (data) => {
      issueData = data;
      await submit();
      await waitFor(() => expect(notify).toHaveBeenCalled());
      expect(issueCalls).toBe(1);
      expect(screen.queryByRole('heading', { name: '投递成功！' })).toBeNull();
      expect(screen.getByPlaceholderText('作品名称').getAttribute('value')).toBe('Draft name');
    },
  );

  it.each([false, true])(
    'preserves the draft and never retries an issue error, network failure %s',
    async (network) => {
      issueStatus = 503;
      issueFailure = network;
      await submit();
      await waitFor(() => expect(notify).toHaveBeenCalled());
      expect(issueCalls).toBe(1);
      expect(screen.queryByRole('heading', { name: '投递成功！' })).toBeNull();
      expect(screen.getByPlaceholderText('作品名称').getAttribute('value')).toBe('Draft name');
      if (network) expect(notify).toHaveBeenCalledWith('error', expect.stringContaining('检查审核 Issue'));
    },
  );
});
