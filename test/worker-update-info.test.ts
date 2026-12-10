// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { proxyHeaders } from '../src/lib/proxy-sign.ts';
import { encode } from '@auth/core/jwt';

const { default: worker } = await import(/* @vite-ignore */ `${process.cwd()}/workers/src/index.js`);
const env = { WORKER_PROXY_SECRET: 'proxy', UPLOAD_TOKEN_SECRET: 'uploads' };
const revision = 'a'.repeat(40);
const item = { id: 'sub-1', category: 'items', aliases: ['shared'], folderPath: 'items/shared' };
const info = {
  name: 'Original',
  author: 'Alice',
  tags: [],
  description: 'Notes',
  submitDate: '2026-01-01',
  id: 'obsolete',
  folder: 'obsolete',
  preview: 'obsolete',
  filename: 'obsolete',
};
const encoded = (value: unknown) => Response.json({ content: Buffer.from(JSON.stringify(value)).toString('base64') });
type TreeEntry = { path: string; sha?: string; content?: string };
let entries: TreeEntry[];
let head: string;
let manifest: (typeof item)[];
let gitBlob: Buffer;
let conflict: boolean;

beforeEach(() => {
  entries = [];
  head = revision;
  manifest = [item];
  conflict = false;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url.endsWith('/user')) return Response.json({ login: 'editor' });
    if (url.endsWith('/website')) return Response.json({ permissions: { push: true } });
    if (url.endsWith('/branches/main'))
      return Response.json({ commit: { sha: head, commit: { tree: { sha: 'root' } } } });
    if (url.endsWith('/release.json')) return Response.json(manifest);
    if (url.includes('/.meta.json?')) return encoded({ id: item.id });
    if (url.includes('/info.json?')) return encoded(info);
    if (url.includes('/contents/'))
      return Response.json([
        { name: 'preview.jpg', type: 'file' },
        { name: 'thumb.webp', type: 'file' },
      ]);
    if (url.endsWith('/git/blobs')) {
      const payload = await new Response(init?.body).json();
      gitBlob = Buffer.from(payload.content, 'base64');
      return Response.json({ sha: 'blob' });
    }
    const body = JSON.parse(String(init?.body));
    if (url.endsWith('/git/trees')) {
      entries = body.tree;
      return Response.json({ sha: 'tree' });
    }
    if (url.endsWith('/git/commits')) {
      expect(body.parents).toEqual([head]);
      return Response.json({ sha: 'next' });
    }
    if (url.endsWith('/refs/heads/main')) {
      expect(body.force).toBe(false);
      if (conflict) {
        head = 'concurrent';
        return Response.json({}, { status: 422 });
      }
      head = body.sha;
      return Response.json({});
    }
    throw new Error(`Unexpected upstream ${url}`);
  });
});
afterEach(() => vi.unstubAllGlobals());
async function call(newInfo: unknown, folder = 'sub-1', rev = revision) {
  const url = 'https://api.openstmc.com/api/admin/update-info';
  const body = new TextEncoder().encode(JSON.stringify({ folder, newInfo, revision: rev }));
  const request = new Request(url, { method: 'POST', body });
  const headers = await proxyHeaders(request, env.WORKER_PROXY_SECRET, body.buffer, 'test-token');
  return worker.fetch(new Request(request, { headers }), env);
}
describe('worker archive edits', () => {
  it('opens a legacy editor link with the live fields and immutable preview from one revision', async () => {
    const body = new TextEncoder().encode(JSON.stringify({ folder: 'shared' }));
    const request = new Request('https://worker.test/api/admin/edit-state', { method: 'POST', body });
    const headers = await proxyHeaders(request, env.WORKER_PROXY_SECRET, body.buffer, 'test-token');
    const res = await worker.fetch(new Request(request, { headers }), env);
    expect(await res.json()).toMatchObject({
      id: item.id,
      folder: 'shared',
      revision,
      name: info.name,
      preview: `https://raw.githubusercontent.com/OpenST-mc/archive/${revision}/items/shared/preview.jpg`,
    });
  });
  it('commits changed fields only and preserves submission metadata', async () => {
    expect((await call({ name: 'New', submitDate: 'altered', id: 'ignored' })).status).toBe(200);
    expect(JSON.parse(entries[0]!.content!)).toEqual({
      name: 'New',
      author: 'Alice',
      tags: [],
      description: 'Notes',
      submitDate: info.submitDate,
    });
    expect(head).toBe('next');
  });
  it('rejects malformed or empty patches without writing', async () => {
    expect((await call({ name: '   ' })).status).toBe(400);
    expect((await call({ name: 'x', author: 1 })).status).toBe(400);
    expect((await call({})).status).toBe(400);
    expect(entries).toEqual([]);
  });
  it('returns a conflict for stale revisions, conflicting ref updates and ambiguous legacy aliases', async () => {
    expect((await call({ name: 'A' }, item.id, 'old')).status).toBe(409);
    manifest.push({ ...item, id: 'sub-2', folderPath: 'other/shared' });
    expect((await call({ name: 'A' }, 'shared')).status).toBe(409);
    expect(entries).toEqual([]);
    conflict = true;
    expect((await call({ name: 'A' })).status).toBe(409);
    expect(head).toBe('concurrent');
  });
  it('replaces a large preview and removes obsolete images in the same tree', async () => {
    const bytes = Buffer.alloc(5 * 1024 * 1024, 0x6a);
    const token = await encode({
      secret: env.UPLOAD_TOKEN_SECRET,
      salt: 'openst-admin-upload-v1',
      maxAge: 300,
      token: { action: 'update-preview', folder: item.id, revision, name: 'new.png', token: 'fixture' },
    });
    const req = new Request('https://api.openstmc.com/api/admin/update-preview', {
      method: 'POST',
      body: bytes,
      headers: { authorization: `Upload ${token}`, 'content-length': String(bytes.length) },
    });
    const res = await worker.fetch(req, env);
    expect(res.status).toBe(200);
    expect(gitBlob.equals(bytes)).toBe(true);
    expect(entries.map(({ path, sha }) => [path, sha])).toEqual([
      ['items/shared/preview.jpg', null],
      ['items/shared/thumb.webp', null],
      ['items/shared/preview.png', 'blob'],
    ]);
    expect(head).toBe('next');
  });
});
