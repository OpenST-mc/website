// @vitest-environment node
import { expect, it } from 'vite-plus/test';
import { readFileSync } from 'node:fs';

it('keeps Vercel header rules flat and names the original download route', () => {
  const config: {
    headers: { source: string; headers: { key: string; value: string }[] }[];
    rewrites: { source: string; destination: string }[];
  } = JSON.parse(readFileSync('vercel.json', 'utf8'));
  for (const rule of config.headers) {
    for (const header of rule.headers) {
      expect(header).toEqual({ key: expect.any(String), value: expect.any(String) });
    }
  }
  const route = '/downloads/:sha([a-f0-9]{64})/:filename';
  expect(config.rewrites.find((rule) => rule.source === route)?.destination).toBe('/archive-downloads/:sha');
  expect(config.headers.find((rule) => rule.source === route)?.headers).toContainEqual({
    key: 'Content-Disposition',
    value: "attachment; filename*=UTF-8'':filename",
  });
});
