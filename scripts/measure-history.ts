import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { availableParallelism, cpus, platform, release, tmpdir, totalmem } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import { checkHistoryMetrics } from './check-history-budgets.ts';
import { createHistoryWorkload, type HistoryWorkload } from '../test/helpers/archive-history-workload.ts';
import { readHistoryRepository } from '../data/archive-history-git.ts';
import { buildArchiveHistory } from '../data/archive-history.ts';
import { activateHistoryArtifacts, stageArchiveHistory } from './prepare-archive-history.ts';

interface WorkerRequest {
  source: string;
  revision?: string;
  originals?: string;
  staging: string;
  cgroup: string | null;
}
interface WorkerResult {
  revision: string;
  generation: string;
  milliseconds: number;
  privateIndexBytes: number;
  work: Record<string, number>;
  validated: true;
  activated: true;
}

async function generationWorker(request: WorkerRequest): Promise<WorkerResult> {
  // Run the measured interval and every Git child in one group.
  if (request.cgroup) await writeFile(path.join(request.cgroup, 'cgroup.procs'), String(process.pid));
  const originals = request.originals ? JSON.parse(await readFile(request.originals, 'utf8')) : undefined;
  const start = performance.now();
  const repository = await readHistoryRepository(request.source, request.revision);
  try {
    const build = await buildArchiveHistory(repository, originals);
    const staged = stageArchiveHistory(request.staging, build, Object.keys(build.histories));
    activateHistoryArtifacts(request.staging, staged);
    await repository.close();
    return {
      revision: repository.revision,
      generation: staged.descriptor.generation,
      milliseconds: Math.ceil(performance.now() - start),
      privateIndexBytes: Buffer.byteLength(staged.artifacts['data/archive-history-downloads.json']!),
      work: {
        ...build.metrics,
        merges: repository.commits.filter((commit) => commit.parents.length > 1).length,
        stateChanges: Object.values(build.downloads.items).reduce(
          (sum, changes) => sum + Object.keys(changes).length,
          0,
        ),
      },
      validated: true,
      activated: true,
    };
  } catch (error) {
    await repository.close();
    throw error;
  }
}

interface SelfCgroupObservation {
  bytes: number;
  proof: {
    reporterPid: number;
    dockerMarker: true;
    membership: string;
    processes: number[];
  };
}

async function observeSelfCgroup(): Promise<SelfCgroupObservation> {
  if (platform() !== 'linux' || process.pid !== 1) {
    throw new Error('--cgroup-self requires the Linux container PID1 reporter');
  }
  await readFile('/.dockerenv');
  const membership = (await readFile('/proc/self/cgroup', 'utf8')).trim();
  if (membership !== '0::/' || membership !== (await readFile('/proc/1/cgroup', 'utf8')).trim()) {
    throw new Error('--cgroup-self requires an isolated cgroup-v2 namespace');
  }
  const processes = (await readFile('/sys/fs/cgroup/cgroup.procs', 'utf8')).trim().split(/\s+/).map(Number);
  if (processes.length !== 1 || processes[0] !== process.pid) {
    throw new Error('--cgroup-self group contains unrelated processes');
  }
  const bytes = Number((await readFile('/sys/fs/cgroup/memory.peak', 'utf8')).trim());
  if (!Number.isSafeInteger(bytes) || bytes <= 0) {
    throw new Error('--cgroup-self memory.peak is not observable');
  }
  return {
    bytes,
    proof: { reporterPid: process.pid, dockerMarker: true, membership, processes },
  };
}

async function sample(
  request: Omit<WorkerRequest, 'staging' | 'cgroup'>,
  cgroupRoot?: string,
  cgroupSelf = false,
): Promise<WorkerResult & { memory: object }> {
  if (cgroupSelf) await observeSelfCgroup();
  const staging = await mkdtemp(path.join(tmpdir(), 'openst-history-measure-'));
  let cgroup: string | null = null;
  let memoryReason = 'No delegated isolated Linux cgroup-v2 root supplied';
  try {
    if (platform() === 'linux' && cgroupRoot) {
      let created = false;
      try {
        cgroup = path.join(path.resolve(cgroupRoot), `history-${randomUUID()}`);
        await mkdir(cgroup);
        created = true;
        await readFile(path.join(cgroup, 'memory.peak'), 'utf8');
      } catch (error) {
        if (created) await rmdir(cgroup!);
        cgroup = null;
        memoryReason = `Isolated cgroup unavailable: ${error instanceof Error ? error.message : String(error)}`;
      }
    }
    const requestPath = path.join(staging, 'request.json');
    await writeFile(requestPath, JSON.stringify({ ...request, staging, cgroup }));
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--worker', requestPath], {
      stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
      windowsHide: true,
    });
    let message: WorkerResult | undefined;
    child.on('message', (value) => {
      message = value as WorkerResult;
    });
    const [code] = await once(child, 'exit');
    if (code !== 0 || !message) throw new Error(`History measurement worker failed (${code})`);
    let memory: object;
    if (cgroupSelf) {
      const observed = await observeSelfCgroup();
      memory = {
        method: 'cgroup-v2-memory.peak',
        isolated: true,
        bytes: observed.bytes,
        proof: observed.proof,
        scope: 'isolated-container-lifetime-upper-bound',
        includes: 'reporter, fixture preparation, and all prior samples',
      };
    } else {
      memory = cgroup
        ? {
            method: 'cgroup-v2-memory.peak',
            isolated: true,
            bytes: Number((await readFile(path.join(cgroup, 'memory.peak'), 'utf8')).trim()),
          }
        : { method: 'not-measured', isolated: false, bytes: null, reason: memoryReason };
    }
    return { ...message, memory };
  } finally {
    await rm(staging, { recursive: true, force: true });
    // Remove kernel cgroup directories with rmdir, not unlink.
    if (cgroup) await rmdir(cgroup);
  }
}

async function environment(
  options: Map<string, string>,
  selfObservation: SelfCgroupObservation | null,
): Promise<object> {
  const version = (command: string, args: string[]) => {
    try {
      return execFileSync(command, args, {
        encoding: 'utf8',
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      }).trim();
    } catch {
      return 'not available';
    }
  };
  let cpuCount = availableParallelism();
  let memoryBytes = totalmem();
  if (platform() === 'linux') {
    const membership = (await readFile('/proc/self/cgroup', 'utf8')).match(/^0::(.*)$/m)?.[1];
    if (membership && !membership.split('/').includes('..')) {
      const root = path.join('/sys/fs/cgroup', membership);
      try {
        const [quota, period] = (await readFile(path.join(root, 'cpu.max'), 'utf8')).trim().split(/\s+/);
        if (quota !== 'max') cpuCount = Math.min(cpuCount, Number(quota) / Number(period));
        const limit = (await readFile(path.join(root, 'memory.max'), 'utf8')).trim();
        if (limit !== 'max') memoryBytes = Math.min(memoryBytes, Number(limit));
      } catch {
        // Missing limits cannot establish reference acceptance.
      }
    }
  }
  return {
    os: platform(),
    release: release(),
    cpu: cpus()[0]?.model ?? 'unknown',
    node: process.version,
    git: version('git', ['--version']),
    go: version('go', ['version']),
    command: [process.execPath, ...process.argv.slice(1)].join(' '),
    reference: {
      cpuCount,
      memoryBytes,
      storage: options.get('--storage') ?? 'not measured',
      storageEvidence: options.has('--storage') ? 'operator-declared' : 'not-measured',
      isolatedCandidate: selfObservation !== null || options.get('--isolated-candidate') === 'true',
      isolationEvidence: selfObservation
        ? selfObservation.proof
        : 'operator-declared; worker cgroup checked per sample',
    },
  };
}

async function main(): Promise<void> {
  if (process.argv[2] === '--worker') {
    const result = await generationWorker(JSON.parse(await readFile(process.argv[3]!, 'utf8')));
    process.send?.(result);
    return;
  }
  const args = process.argv.slice(2);
  const options = new Map<string, string>();
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index]!;
    if (
      ![
        '--profile',
        '--samples',
        '--output',
        '--source',
        '--revision',
        '--originals',
        '--cgroup-root',
        '--storage',
        '--isolated-candidate',
        '--query-driver',
        '--candidate',
        '--cgroup-self',
      ].includes(key) ||
      !args[index + 1] ||
      args[index + 1]!.startsWith('--') ||
      options.has(key)
    )
      throw new Error(`Invalid argument: ${key}`);
    options.set(key, args[index + 1]!);
  }
  const profile = options.get('--profile');
  const output = options.get('--output');
  if (!output || !['micro', 'real', 'queries'].includes(profile ?? ''))
    throw new Error('Explicit --profile micro|real|queries and --output are required');
  if (profile === 'real' && !options.get('--source'))
    throw new Error('Real history measurement requires explicit --source; no checkout default is permitted');
  if (profile === 'micro' && options.has('--source'))
    throw new Error('Micro creates isolated fixtures; --source is not accepted');
  const cgroupSelf = options.get('--cgroup-self') === 'true';
  if (options.has('--cgroup-self') && !cgroupSelf) throw new Error('--cgroup-self requires true');
  if (cgroupSelf && options.has('--cgroup-root')) throw new Error('Choose --cgroup-self or --cgroup-root, not both');
  const selfObservation = cgroupSelf ? await observeSelfCgroup() : null;
  const report: Record<string, unknown> = {
    version: 1,
    profile,
    environment: await environment(options, selfObservation),
    implementation: {
      reader: 'data/archive-history-git.ts#readHistoryRepository',
      core: 'data/archive-history.ts#buildArchiveHistory',
      generation: 'data/archive-history-generation.ts#buildHistoryGeneration',
      staging: 'scripts/prepare-archive-history.ts#stageArchiveHistory',
      activation: 'scripts/prepare-archive-history.ts#activateHistoryArtifacts',
      timing: 'repository integrity through canonical generation, byte validation and local history activation',
      cache:
        'No persistent history application cache is implemented; ' +
        'warm reuses the same immutable Git/original input, not a claimed OS-page-cache flush',
    },
  };
  if (profile === 'queries') {
    const driverPath = options.get('--query-driver');
    if (!driverPath)
      throw new Error(
        'Queries require explicit --query-driver exporting the real measureHistoryQueries handler driver',
      );
    const driver = await import(pathToFileURL(path.resolve(driverPath)).href);
    if (typeof driver.measureHistoryQueries !== 'function')
      throw new Error('Query driver must export measureHistoryQueries()');
    const candidate = options.get('--candidate');
    if (!candidate)
      throw new Error('Queries require explicit --candidate pointing to a complete isolated generated project');
    const measured = await driver.measureHistoryQueries({
      candidateRoot: path.resolve(candidate),
      sourceRoot: options.has('--source') ? path.resolve(options.get('--source')!) : undefined,
    });
    report.revision = measured.revision;
    report.generation = measured.generation;
    report.cases = measured.cases;
    report.driver = path.resolve(driverPath);
    report.candidate = path.resolve(candidate);
  } else {
    const expected = profile === 'micro' ? 3 : 1;
    if (options.has('--samples') && options.get('--samples') !== String(expected))
      throw new Error(`${profile} requires --samples ${expected}`);
    const samples: object[] = [];
    report.samples = samples;
    const fixtures: HistoryWorkload[] = [];
    try {
      if (profile === 'micro') {
        const started = performance.now();
        fixtures.push(createHistoryWorkload(1), createHistoryWorkload(2));
        report.preparation = {
          milliseconds: Math.ceil(performance.now() - started),
          includedInGeneration: false,
          kind: 'real Git fast-import fixtures',
        };
        for (let repetition = 0; repetition < expected; repetition++)
          for (const [index, fixture] of fixtures.entries()) {
            const measured = await sample(
              { source: fixture.source, revision: fixture.revision },
              options.get('--cgroup-root'),
              cgroupSelf,
            );
            samples.push({ ...measured, cache: 'cold', workload: index === 0 ? 'a' : 'b', shape: fixture.shape });
          }
      } else {
        const source = path.resolve(options.get('--source')!);
        report.source = source;
        report.preparation = {
          cloneFetch: 'excluded: caller supplies isolated repository',
          originals: options.has('--originals')
            ? 'reused supplied verified original manifest; no decoding by measurement CLI'
            : 'no original manifest supplied; core rejects any litematic requiring one',
        };
        const cold = await sample(
          { source, revision: options.get('--revision'), originals: options.get('--originals') },
          options.get('--cgroup-root'),
          cgroupSelf,
        );
        samples.push({ ...cold, cache: 'cold' });
        samples.push({
          ...(await sample(
            { source, revision: cold.revision, originals: options.get('--originals') },
            options.get('--cgroup-root'),
            cgroupSelf,
          )),
          cache: 'warm',
        });
      }
    } finally {
      for (const fixture of fixtures) fixture.dispose();
    }
  }
  const failures = checkHistoryMetrics(report, profile as 'micro' | 'real' | 'queries');
  report.acceptance = { status: failures.length ? 'failed-or-not-measured' : 'passed', failures };
  await mkdir(path.dirname(path.resolve(output)), { recursive: true });
  await writeFile(output, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`History ${profile} measurements written to ${output}`);
  if (failures.length) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
