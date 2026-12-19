import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** Publish generated metadata without partial or redundant writes. */
export function writeGeneratedFile(filename: string, data: string): void {
  if (fs.existsSync(filename) && fs.readFileSync(filename, 'utf8') === data) return;
  const temporary = filename + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temporary, data, { flag: 'wx' });
    try {
      fs.renameSync(temporary, filename);
    } catch (error) {
      if (!fs.existsSync(filename) || fs.readFileSync(filename, 'utf8') !== data) throw error;
    }
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

/** Restore pinned content and build the private download manifest. */
export function prepareArchive(root: string): void {
  const content = path.join(root, 'content');
  const git = (...args: string[]) =>
    execFileSync('git', ['-C', content, ...args], { encoding: 'utf8', windowsHide: true }).trim();
  if (git('rev-parse', '--is-shallow-repository') === 'true') {
    execFileSync('git', ['-C', content, 'fetch', '--unshallow', '--no-tags', 'origin'], {
      stdio: 'inherit',
      windowsHide: true,
    });
  }
  execFileSync('go', ['run', './cmd/litematic', 'prepare'], {
    cwd: content,
    stdio: 'inherit',
    windowsHide: true,
    timeout: 600_000,
  });
  fs.mkdirSync(path.join(root, 'data'), { recursive: true });
  writeGeneratedFile(
    path.join(root, 'data/litematic-downloads.json'),
    fs.readFileSync(path.join(content, '.cache/litematic/downloads/manifest.json'), 'utf8'),
  );
}
