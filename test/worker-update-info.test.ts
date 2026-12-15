// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { encode } from '@auth/core/jwt';
// Exact producer snapshots from main (dbd5097d);
// only shared import paths differ.
import legacyAdmin from './fixtures/main-site/api/admin/[...action].ts';
import {
  deleteArchive as legacyDelete,
  replaceLitematic as legacyReplaceLitematic,
  updateInfo as legacyUpdateInfo,
  updatePreview as legacyUpdatePreview,
} from './fixtures/main-site/src/lib/api.ts';

const { default: worker } = await import(/* @vite-ignore */ `${process.cwd()}/workers/src/index.js`);
const env = { WORKER_PROXY_SECRET: 'proxy' };
const revision = 'a'.repeat(40);
const item = { id: 'sub-1', category: 'items', aliases: ['shared+name'], folderPath: 'items/shared+name' };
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
let invalidFile: { name: string; contents: string } | undefined;
let head: string;
let manifest: (typeof item)[];
let gitBlob: Buffer;
let conflict: boolean;

beforeEach(async () => {
  entries = [];
  invalidFile = undefined;
  head = revision;
  manifest = [item];
  conflict = false;
  const authSecret = 'test-auth-secret';
  const salt = 'authjs.session-token';
  const cookie = await encode({ secret: authSecret, salt, token: { ghToken: 'editor-token', isAdmin: true } });
  vi.stubEnv('AUTH_SECRET', authSecret);
  vi.stubEnv('WORKER_PROXY_SECRET', env.WORKER_PROXY_SECRET);
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url.startsWith('/api/admin/')) {
      const headers = new Headers(init?.headers);
      headers.set('cookie', `${salt}=${cookie}`);
      headers.set('origin', 'https://openstmc.com');
      return legacyAdmin(new Request(`https://openstmc.com${url}`, { ...init, headers }));
    }
    if (url.startsWith('https://api.openstmc.com/api/admin/')) {
      const headers = new Headers(init?.headers);
      if (init?.body instanceof File) headers.set('content-length', String(init.body.size));
      return worker.fetch(new Request(url, { ...init, headers }), env);
    }
    if (url.endsWith('/user')) return Response.json({ login: 'editor' });
    if (url.endsWith('/website')) return Response.json({ permissions: { push: true } });
    if (url.endsWith('/branches/main'))
      return Response.json({ commit: { sha: head, commit: { tree: { sha: 'root' } } } });
    if (url.endsWith('/release.json')) return new Response(null, { status: 404 });
    if (url.endsWith('/index.json'))
      return Response.json(
        manifest.map((entry) => ({ id: entry.id, preview: `/content/${entry.folderPath}/preview.jpg` })),
      );
    if (invalidFile && url.includes(`/${invalidFile.name}?`))
      return Response.json({ content: Buffer.from(invalidFile.contents).toString('base64') });
    if (url.includes('/.meta.json?')) return encoded({ id: item.id });
    if (url.includes('/info.json?')) return encoded(info);
    if (url.includes('/contents/'))
      return Response.json([
        { name: 'preview.jpg', type: 'file' },
        { name: 'thumb.webp', type: 'file' },
        { name: 'old.litematic', type: 'file' },
      ]);
    if (url.endsWith('/git/blobs')) {
      const payload = await new Response(init?.body).json();
      gitBlob = Buffer.from(payload.content, 'base64');
      return Response.json({ sha: 'blob' });
    }
    const rawBody = init?.body;
    if (typeof rawBody !== 'string') throw new Error('Expected fetch body to be a string');
    const body = JSON.parse(rawBody);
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
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe('worker archive edits', () => {
  it('serves the deployed editor through its original proxy and folder IDs', async () => {
    const folder = item.aliases[0]!;
    const patch = { name: 'Legacy edit', author: 'Bob', tags: ['Legacy'], description: 'Legacy notes' };
    const legacyFields = { ...patch, id: 'ignored', folder: 'ignored', submitDate: 'ignored' };
    expect((await legacyUpdateInfo(folder, legacyFields)).status).toBe(200);
    expect(JSON.parse(entries[0]!.content!)).toEqual({ ...patch, submitDate: info.submitDate });

    const bytes = new Uint8Array([1, 2, 3]);
    expect((await legacyUpdatePreview(new File([bytes], 'old.png'), folder)).status).toBe(200);
    expect(gitBlob.equals(bytes)).toBe(true);
    expect(entries.map(({ path }) => path)).toContain(`${item.folderPath}/preview.png`);
    expect((await legacyReplaceLitematic(new File([bytes], 'new.litematic'), folder)).status).toBe(200);
    expect(entries.map(({ path }) => path)).toEqual([
      `${item.folderPath}/old.litematic`,
      `${item.folderPath}/new.litematic`,
    ]);
    expect((await legacyDelete(folder)).status).toBe(200);
    expect(entries).toEqual([{ path: item.folderPath, mode: '040000', type: 'tree', sha: null }]);
  });
  it.each([
    ['info.json', '["bad"]'],
    ['info.json', '"bad"'],
    ['info.json', 'null'],
    ['info.json', '{'],
    ['.meta.json', '{'],
  ])('rejects invalid %s (%s) without writing a tree or advancing main', async (name, contents) => {
    invalidFile = { name, contents };
    const patch = { name: 'Edit', author: 'Bob', tags: [], description: '' };
    const result = await legacyUpdateInfo(item.aliases[0]!, patch);
    expect(result.status).toBe(502);
    expect(result.json).toEqual({ error: `Invalid ${name}: expected a JSON object` });
    expect(entries).toEqual([]);
    expect(head).toBe(revision);
  });
  it('rejects malformed patches and concurrent writes from the deployed editor', async () => {
    const patch = { name: 'Legacy edit', author: 'Bob', tags: [], description: '' };
    const folder = item.aliases[0]!;
    expect((await legacyUpdateInfo(folder, { ...patch, name: ' ' })).status).toBe(400);
    expect(entries).toEqual([]);
    conflict = true;
    expect((await legacyUpdateInfo(folder, patch)).status).toBe(409);
    expect(head).toBe('concurrent');
  });
});
