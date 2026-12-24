import fs from 'node:fs';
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

/** Reject symlinks before exposing archive filesystem entries. */
export function isPublicArchiveEntry(root: string, content: string, filename: string): boolean {
  const relative = path.relative(content, filename);
  if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) return false;
  if (!isPublicStaticPath(root, path.join(root, 'content', relative))) return false;
  let current = content;
  const parts = relative ? relative.split(path.sep) : [];
  for (let index = 0; index < parts.length; index++) {
    current = path.join(current, parts[index]!);
    const entry = fs.lstatSync(current, { throwIfNoEntry: false });
    if (!entry || entry.isSymbolicLink() || (index + 1 < parts.length && !entry.isDirectory())) return false;
  }
  return !fs.lstatSync(content).isSymbolicLink();
}

/** Keep public resources without publishing tools or caches. */
export function isPublicStaticPath(root: string, filename: string): boolean {
  const parts = path.relative(root, filename).split(path.sep);
  if (parts.some((part) => part.startsWith('.git') || part === '.cache' || part === 'node_modules')) return false;
  return parts[0] !== 'content' || !parts[1] || !privateContent.has(parts[1]);
}
