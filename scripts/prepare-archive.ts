import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { safeProjectionPath, type DownloadManifest } from '../data/download-contract.js';
import { validateHistorySource } from '../data/archive-history-source.ts';

/** Verified inputs isolated from the user's checkout. */
export interface PreparedArchive {
  contentDir: string;
  downloadsDir: string;
  revision: string;
  manifest: DownloadManifest;
}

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

function validPrepared(content: string, revision: string, materialized = true): DownloadManifest | null {
  const manifestPath = path.join(content, '.cache/litematic/downloads/manifest.json');
  if (!fs.existsSync(manifestPath)) return null;
  const manifest: DownloadManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (manifest.version !== 1 || manifest.revision !== revision || !manifest.revisions[revision]) return null;
  for (const file of Object.values(manifest.files)) {
    const filename = path.join(content, '.cache/litematic/downloads/assets', file.sha256);
    if (!/^[a-f0-9]{64}$/.test(file.sha256) || !fs.existsSync(filename)) return null;
    const bytes = fs.readFileSync(filename);
    if (bytes.length !== file.size || createHash('sha256').update(bytes).digest('hex') !== file.sha256) return null;
  }
  if (!materialized) return manifest;
  for (const [relative, blob] of Object.entries(manifest.trees[manifest.revisions[revision]!]!)) {
    if (!safeProjectionPath(relative)) throw new Error('Unsafe prepared original path');
    const filename = path.join(content, relative);
    if (!fs.existsSync(filename)) return null;
    const bytes = fs.readFileSync(filename);
    const file = manifest.files[blob];
    if (!file || bytes.length !== file.size || createHash('sha256').update(bytes).digest('hex') !== file.sha256)
      return null;
  }
  return manifest;
}

/** Materialize current files from verified, restored asset bytes. */
export function materializeArchiveOriginals(content: string, manifest: DownloadManifest): void {
  for (const [relative, blob] of Object.entries(manifest.trees[manifest.revisions[manifest.revision]!]!)) {
    if (!safeProjectionPath(relative)) throw new Error('Unsafe prepared original path');
    const original = manifest.files[blob]!;
    const filename = path.join(content, relative);
    if (fs.existsSync(filename)) {
      const current = fs.readFileSync(filename);
      if (current.length === original.size && createHash('sha256').update(current).digest('hex') === original.sha256)
        continue;
    }
    fs.mkdirSync(path.dirname(filename), { recursive: true });
    fs.copyFileSync(path.join(content, '.cache/litematic/downloads/assets', original.sha256), filename);
  }
}

/** Prepare the pinned commit without changing user content. */
export async function prepareArchive(root: string): Promise<PreparedArchive> {
  const source = path.resolve(process.env.ARCHIVE_SOURCE_DIR || path.join(root, 'content'));
  const git = (directory: string, ...args: string[]) =>
    execFileSync('git', ['-C', directory, ...args], {
      encoding: 'utf8',
      windowsHide: true,
    }).trim();
  const tracked = process.env.ARCHIVE_SOURCE_DIR
    ? git(source, 'rev-parse', 'HEAD')
    : git(root, 'ls-tree', 'HEAD', 'content').split(/\s+/)[2];
  const revision = process.env.ARCHIVE_REVISION || tracked;
  if (!revision || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(revision))
    throw new Error('Missing pinned archive revision');
  const sourceKey = createHash('sha256').update(root).update('\0').update(revision).digest('hex').slice(0, 20);
  const content = path.join(tmpdir(), `openst-archive-${sourceKey}`);
  if (!fs.existsSync(path.join(content, '.git'))) {
    fs.mkdirSync(path.dirname(content), { recursive: true });
    const stage = content + '.' + randomUUID();
    try {
      execFileSync(
        'git',
        ['clone', '--no-checkout', '--no-hardlinks', '--config', 'core.longpaths=true', source, stage],
        { stdio: 'pipe', windowsHide: true },
      );
      const available = (() => {
        try {
          git(stage, 'cat-file', '-e', `${revision}^{commit}`);
          return true;
        } catch {
          return false;
        }
      })();
      if (!available) {
        const remote = git(source, 'remote', 'get-url', 'origin');
        execFileSync('git', ['-C', stage, 'fetch', '--no-tags', remote, revision], {
          stdio: 'inherit',
          windowsHide: true,
          timeout: 120_000,
        });
      }
      execFileSync('git', ['-C', stage, 'checkout', '--detach', revision], { stdio: 'pipe', windowsHide: true });
      const cachedTool = path.join(source, '.cache/litematic');
      if (fs.existsSync(cachedTool)) fs.cpSync(cachedTool, path.join(stage, '.cache/litematic'), { recursive: true });
      fs.renameSync(stage, content);
    } finally {
      fs.rmSync(stage, { recursive: true, force: true });
    }
  }
  await validateHistorySource(content, revision, { checkGo: true });
  let manifest = validPrepared(content, revision, false);
  if (!manifest) {
    for (const command of ['install', 'history']) {
      execFileSync('go', ['run', './cmd/litematic', command], {
        cwd: content,
        stdio: 'inherit',
        windowsHide: true,
        timeout: 600_000,
      });
    }
    manifest = validPrepared(content, revision, false);
  }
  if (!manifest) throw new Error(`Original-byte preparation failed: ${revision}`);
  materializeArchiveOriginals(content, manifest);
  if (!validPrepared(content, revision)) throw new Error(`Current originals differ: ${revision}`);
  return {
    contentDir: content,
    revision,
    manifest,
    downloadsDir: path.join(content, '.cache/litematic/downloads/assets'),
  };
}

/** Read the completed build's selected archive location. */
export function preparedArchiveSource(root: string): PreparedArchive {
  const descriptor = JSON.parse(fs.readFileSync(path.join(root, 'data/archive-source.json'), 'utf8')) as {
    contentDir: string;
    revision: string;
  };
  const manifest = validPrepared(descriptor.contentDir, descriptor.revision);
  if (!manifest) throw new Error('Prepared archive source is incomplete');
  return {
    contentDir: descriptor.contentDir,
    revision: descriptor.revision,
    manifest,
    downloadsDir: path.join(descriptor.contentDir, '.cache/litematic/downloads/assets'),
  };
}
