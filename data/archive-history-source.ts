import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';

const exec = promisify(execFile);

/** Optional production tool validation; fixtures need only Git. */
export interface HistorySourceOptions {
  checkGo?: boolean;
  goExecutable?: string;
}

/** A complete source pinned before artifact generation. */
export interface ValidatedHistorySource {
  source: string;
  revision: string;
  objectFormat: 'sha1' | 'sha256';
  gitProcesses: number;
  goVersion?: string;
}

/** Isolate object reads from caller overrides and lazy fetching. */
export function historyGitEnvironment(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.startsWith('GIT_')) delete env[key];
  }
  return {
    ...env,
    GIT_NO_REPLACE_OBJECTS: '1',
    GIT_NO_LAZY_FETCH: '1',
    GIT_OPTIONAL_LOCKS: '0',
    LC_ALL: 'C',
  };
}

/** Execute Git without shell interpolation or content filters. */
export async function runHistoryGit(source: string, args: string[]): Promise<string> {
  try {
    const { stdout } = await exec('git', ['-C', source, ...args], {
      env: historyGitEnvironment(),
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer: 64 * 1024 * 1024,
    });
    return stdout.trim();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const stdout =
      error instanceof Error && 'stdout' in error && typeof error.stdout === 'string' ? error.stdout.trim() : '';
    throw new Error(`History source Git ${args[0]} failed: ${message}${stdout ? '\n' + stdout : ''}`, {
      cause: error,
    });
  }
}

async function checkGoCompatibility(source: string, revision: string, executable: string): Promise<string> {
  const module = await runHistoryGit(source, ['show', `${revision}:go.mod`]);
  const required = /^go\s+(\d+)\.(\d+)(?:\.(\d+))?\s*$/m.exec(module);
  if (!required) throw new Error(`History source ${revision} has no supported Go requirement in go.mod`);
  const minimum: [number, number, number] = [Number(required[1]), Number(required[2]), Number(required[3] ?? 0)];
  if (minimum[0] < 1 || (minimum[0] === 1 && minimum[1] < 24)) minimum.splice(0, 3, 1, 24, 0);
  let version: string;
  try {
    const result = await exec(executable, ['env', 'GOVERSION'], {
      cwd: source,
      env: { ...historyGitEnvironment(), GOTOOLCHAIN: 'local', GOWORK: 'off', GO111MODULE: 'off' },
      encoding: 'utf8',
      windowsHide: true,
    });
    version = result.stdout.trim();
  } catch (error) {
    throw new Error(
      `History source requires a compatible local Go tool: ${error instanceof Error ? error.message : String(error)}`,
      {
        cause: error,
      },
    );
  }
  const match = /^go(\d+)\.(\d+)(?:\.(\d+))?$/.exec(version);
  const actual = match ? [Number(match[1]), Number(match[2]), Number(match[3] ?? 0)] : [];
  const difference = actual.map((value, index) => value - minimum[index]!).find((value) => value !== 0);
  if (!match || (difference !== undefined && difference < 0)) {
    throw new Error(`History source requires Go ${minimum.join('.')} or newer; found ${version}`);
  }
  return version;
}

/** Pin a complete Git source without changing its checkout. */
export async function validateHistorySource(
  source: string,
  revision = 'HEAD',
  options: HistorySourceOptions = {},
): Promise<ValidatedHistorySource> {
  source = path.resolve(source);
  let gitProcesses = 0;
  const git = (args: string[]) => {
    gitProcesses++;
    return runHistoryGit(source, args);
  };
  if ((await git(['rev-parse', '--is-shallow-repository'])) !== 'false') {
    throw new Error(`History source is shallow: ${source}; fetch complete history before generating artifacts`);
  }
  const objectFormat = await git(['rev-parse', '--show-object-format']);
  if (objectFormat !== 'sha1' && objectFormat !== 'sha256') {
    throw new Error(`Unsupported history source object format: ${objectFormat}`);
  }
  const pinned = await git(['rev-parse', '--verify', '--end-of-options', `${revision}^{commit}`]);
  if (!new RegExp(`^[0-9a-f]{${objectFormat === 'sha1' ? 40 : 64}}$`).test(pinned)) {
    throw new Error(`History source did not resolve to an exact commit: ${revision}`);
  }
  await git(['fsck', '--full', '--strict', '--no-reflogs', '--no-dangling', pinned]);
  // Partial clones must contain every reachable object.
  await git(['rev-list', '--objects', '--no-object-names', '--missing=error', pinned]);
  const result: ValidatedHistorySource = { source, revision: pinned, objectFormat, gitProcesses };
  if (options.checkGo) {
    result.goVersion = await checkGoCompatibility(source, pinned, options.goExecutable ?? 'go');
    result.gitProcesses++;
  }
  return result;
}
