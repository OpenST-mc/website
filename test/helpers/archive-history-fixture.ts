import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

/** A disposable Git repository with deterministic commits. */
export interface HistoryFixture {
  root: string;
  git(...args: string[]): string;
  write(filename: string, data: string | Buffer): void;
  commit(subject: string): string;
  dispose(): void;
}

/** Create a fixture isolated from user Git configuration. */
export function createHistoryFixture(): HistoryFixture {
  const root = mkdtempSync(path.join(tmpdir(), 'openst-history-'));
  let sequence = 0;
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.startsWith('GIT_')) delete env[key];
  }
  Object.assign(env, {
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
    GIT_AUTHOR_NAME: 'History Contributor',
    GIT_AUTHOR_EMAIL: 'history@example.invalid',
    GIT_COMMITTER_NAME: 'History Contributor',
    GIT_COMMITTER_EMAIL: 'history@example.invalid',
    LC_ALL: 'C',
  });
  const git = (...args: string[]) =>
    execFileSync('git', ['-C', root, ...args], {
      env,
      encoding: 'utf8',
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    }).trim();
  try {
    git('init', '--quiet', '--initial-branch=main', '--object-format=sha1');
    git('config', 'core.autocrlf', 'false');
    git('config', 'core.hooksPath', path.join(root, '.no-hooks'));
    git('config', 'commit.gpgSign', 'false');
  } catch (error) {
    rmSync(root, { recursive: true, force: true });
    throw error;
  }
  return {
    root,
    git,
    write(filename, data) {
      const target = path.resolve(root, filename);
      if (!target.startsWith(root + path.sep)) throw new Error('Fixture path must stay inside its repository');
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, data);
    },
    commit(subject) {
      const date = new Date(Date.UTC(2020, 0, 1) + sequence++ * 60_000).toISOString();
      env.GIT_AUTHOR_DATE = date;
      env.GIT_COMMITTER_DATE = date;
      git('add', '--all');
      git('commit', '--quiet', '--allow-empty', '--message', subject);
      return git('rev-parse', 'HEAD');
    },
    dispose() {
      rmSync(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
    },
  };
}
