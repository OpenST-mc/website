import { execFileSync } from 'node:child_process';

/** Prepare generated archive data before any test module loads. */
export default function setupArchiveData(): void {
  execFileSync(process.execPath, ['data/build.ts'], { stdio: 'inherit' });
}
