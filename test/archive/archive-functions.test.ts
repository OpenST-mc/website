// @vitest-environment node
import { afterEach, expect, it, vi } from 'vite-plus/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { ArchiveItem } from '../../src/lib/contracts/types';

const database: ArchiveItem[] = JSON.parse(readFileSync('archive/data/database.json', 'utf8'));
const item = database.find((entry) => entry.filename)!;
const { default: download } = await import(/* @vite-ignore */ `${process.cwd()}/api/download.js`);
const { default: share } = await import(/* @vite-ignore */ `${process.cwd()}/api/share.js`);
const { default: stats } = await import(/* @vite-ignore */ `${process.cwd()}/api/stats.js`);
const response = () => ({ setHeader: vi.fn(), end: vi.fn(), send: vi.fn(), statusCode: 200 });

it('starts the download function in a JavaScript-only Node runtime', () => {
  const script = [
    "const { default: handler } = await import('./api/download.js');",
    "if (typeof handler !== 'function') throw new Error('Missing download handler');",
  ].join('\n');
  execFileSync(process.execPath, ['--no-experimental-strip-types', '--input-type=module', '-e', script], {
    cwd: process.cwd(),
    stdio: 'pipe',
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('serves encoded share image URLs without fetching the live database', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  const previewItem = database.find((entry) => entry.sub_id === 'sub-1782403150143')!;
  const res = response();
  await share({ query: { id: previewItem.sub_id } }, res);
  const html = res.send.mock.calls[0]?.[0] as string;
  expect(html).toContain('og:title');
  expect(html).toContain(`content="0;url=https://openstmc.com/archive?${previewItem.sub_id}"`);
  for (const name of ['og:image', 'twitter:image', 'image']) {
    const image = html.match(new RegExp(`="${name}" content="([^"]+)"`))?.[1];
    expect(image).toContain('%5B1.19%2B%5D');
    const url = new URL(image!);
    expect(url.origin).toBe('https://openstmc.com');
    expect(decodeURIComponent(url.pathname)).toBe(previewItem.preview);
  }
});

it('redirects malformed share IDs to the archive without reflecting them', async () => {
  const res = response();
  const id = 'sub-1"><script>alert(1)</script>';
  await share({ query: { id } }, res);
  const html = res.send.mock.calls[0]?.[0];
  expect(html).toContain('content="0;url=https://openstmc.com/archive"');
  expect(html).not.toContain(id);
});

it('redirects aliases and stable IDs to the deployed archive commit, including raw downloads', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(database)),
  );
  const revision = execFileSync('git', ['-C', 'content', 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  for (const [id, raw] of [
    [item.id, ''],
    [item.sub_id, '1'],
  ]) {
    const res = response();
    await download({ query: { id, raw }, method: 'GET', headers: {} }, res);
    const base = raw
      ? 'https://raw.githubusercontent.com'
      : 'https://cdn.openstmc.com/https:/raw.githubusercontent.com';
    expect(res.setHeader).toHaveBeenCalledWith(
      'Location',
      expect.stringContaining(`${base}/OpenST-mc/archive/${revision}/`),
    );
  }
});

it('counts item and total in one deduplicated GET, skips HEAD and reads both counters', async () => {
  vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://mock.redis.test');
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'fixture');
  const commands: string[][] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (String(url).includes('database.json')) return Response.json(database);
    if (typeof init?.body !== 'string') throw new Error('Expected a JSON request body');
    const body = JSON.parse(init.body);
    const batch = Array.isArray(body[0]);
    commands.push(...(batch ? body : [body]));
    return Response.json(batch ? [{ result: 1 }] : { result: 1 });
  });
  const req = { query: { id: item.id }, headers: {}, method: 'HEAD' };
  await download(req, response());
  expect(commands).toEqual([]);
  await download({ ...req, method: 'GET' }, response());
  expect(commands.map(([op]) => op)).toEqual(['eval']);
  const [, script, keyCount, dedup, counter, total] = commands[0]!;
  expect.soft(Number(keyCount)).toBe(3);
  expect
    .soft([dedup, counter, total])
    .toEqual([expect.stringContaining(`dl:ip:dl:${item.sub_id}:`), `dl:${item.sub_id}`, 'dl:total']);
  const counted = script?.match(/if redis\.call\('SET', KEYS\[1\], '1', 'NX', 'EX', 86400\) then([\s\S]*?)end/)?.[1];
  expect.soft(counted).toContain("redis.call('INCR', KEYS[2])");
  expect.soft(counted).toContain("redis.call('INCR', KEYS[3])");
  await stats(req, response());
  expect(commands.at(-1)).toEqual(['get', `dl:${item.sub_id}`]);
  const res = response();
  await stats({ query: { id: 'total' } }, res);
  expect.soft(commands.at(-1)).toEqual(['get', 'dl:total']);
  expect(JSON.parse(res.end.mock.calls[0]![0])).toEqual({ id: 'total', count: 1 });
});
