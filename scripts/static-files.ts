import path from 'node:path';

const privateContent = new Set([
  'cmd',
  'scripts',
  'test',
  'docs',
  'node_modules',
  'go.mod',
  'go.sum',
  'package.json',
  'package-lock.json',
  'AGENTS.md',
]);

/** Keep public resources without publishing tools or caches. */
export function isPublicStaticPath(root: string, filename: string): boolean {
  const parts = path.relative(root, filename).split(path.sep);
  if (parts.some((part) => part.startsWith('.git') || part === '.cache' || part === 'node_modules')) return false;
  return parts[0] !== 'content' || !parts[1] || !privateContent.has(parts[1]);
}
