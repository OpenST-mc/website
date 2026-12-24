import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import budgets from '../data/archive-history-budgets.json' with { type: 'json' };

/** Required evidence profiles; none replaces another. */
export type HistoryBudgetProfile = 'micro' | 'real' | 'queries' | 'deployment';

type JsonObject = Record<string, unknown>;

function object(value: unknown, label: string): JsonObject {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label}: expected object`);
  return value as JsonObject;
}
function integer(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    throw new Error(`${label}: expected nonnegative safe integer`);
  return value;
}
function text(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length === 0) throw new Error(`${label}: expected nonempty string`);
  return value;
}
function list(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(`${label}: expected array`);
  return value;
}

/** Reject incomplete or over-budget measurement reports. */
export function checkHistoryMetrics(input: unknown, required: Exclude<HistoryBudgetProfile, 'deployment'>): string[] {
  const failures: string[] = [];
  try {
    const report = object(input, 'metrics');
    if (report.version !== 1 || report.profile !== required) throw new Error('Metrics schema/profile mismatch');
    const environment = object(report.environment, 'environment');
    for (const key of ['os', 'cpu', 'node', 'git', 'go', 'command']) text(environment[key], `environment.${key}`);
    if (required === 'queries') {
      if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(text(report.revision, 'revision')))
        throw new Error('Invalid query revision');
      if (!/^[a-f0-9]{64}$/.test(text(report.generation, 'generation'))) throw new Error('Invalid query generation');
      const cases = list(report.cases, 'cases').map((value) => object(value, 'query case'));
      for (const name of ['first', 'deepest', 'merge', 'metadata', 'missing', 'latest']) {
        const matches = cases.filter((query) => query.name === name);
        if (matches.length !== 1) throw new Error(`Missing or duplicate cold query: ${name}`);
        const query = matches[0]!;
        if (query.cold !== true || query.freshProcess !== true)
          throw new Error(`${name}: cold process evidence missing`);
        if (query.kind !== (name === 'latest' ? 'latest' : 'historical')) throw new Error(`${name}: wrong query kind`);
        const bytes = integer(query.bytesRead, `${name}.bytesRead`);
        if (bytes > (name === 'latest' ? 0 : budgets.queryBytes)) failures.push(`${name}: query reads ${bytes} bytes`);
      }
      if (cases.length !== 6) throw new Error('Unexpected query cases');
      return failures;
    }
    const reference = object(environment.reference, 'environment.reference');
    if (
      environment.os !== 'linux' ||
      reference.cpuCount !== 2 ||
      reference.memoryBytes !== 4 * 1024 ** 3 ||
      reference.storage !== 'local-ssd' ||
      reference.isolatedCandidate !== true
    ) {
      failures.push('Reference Linux 2-vCPU/4-GiB/local-SSD isolated environment not measured');
    }
    const samples = list(report.samples, 'samples').map((value) => object(value, 'sample'));
    if (samples.length === 0) throw new Error('Missing generation samples');
    for (const sample of samples) {
      integer(sample.milliseconds, 'sample.milliseconds');
      const memory = object(sample.memory, 'sample.memory');
      if (memory.method !== 'cgroup-v2-memory.peak' || memory.isolated !== true || memory.bytes === null) {
        failures.push('Isolated process-group memory peak not measured');
      } else if (integer(memory.bytes, 'memory.bytes') > budgets.groupMemoryBytes)
        failures.push('Process-group memory budget exceeded');
      if (memory.scope === 'isolated-container-lifetime-upper-bound') {
        const proof = object(memory.proof, 'container memory isolation proof');
        if (
          proof.reporterPid !== 1 ||
          proof.dockerMarker !== true ||
          proof.membership !== '0::/' ||
          !Array.isArray(proof.processes) ||
          proof.processes.length !== 1 ||
          proof.processes[0] !== 1
        ) {
          throw new Error('Container memory upper bound lacks observed isolation proof');
        }
      }
      if (integer(sample.privateIndexBytes, 'privateIndexBytes') > budgets.privateIndexBytes)
        failures.push('Private index budget exceeded');
      const work = object(sample.work, 'sample.work');
      for (const key of ['commits', 'edges', 'manuscripts', 'projections', 'treesRead', 'blobsRead', 'bytesRead'])
        integer(work[key], `work.${key}`);
      if (integer(work.gitProcesses, 'gitProcesses') > budgets.gitProcesses)
        failures.push('Git process budget exceeded');
      if (sample.validated !== true || sample.activated !== true)
        throw new Error('Generation timing omits validation or activation');
      if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(text(sample.revision, 'sample.revision')))
        throw new Error('Invalid sample revision');
      if (!/^[a-f0-9]{64}$/.test(text(sample.generation, 'sample.generation')))
        throw new Error('Invalid sample generation');
    }
    if (required === 'real') {
      if (samples.length !== 2 || samples[0]!.cache !== 'cold' || samples[1]!.cache !== 'warm')
        throw new Error('Real profile requires one cold and one warm sample');
      if (samples[0]!.revision !== samples[1]!.revision || samples[0]!.generation !== samples[1]!.generation)
        throw new Error('Real samples do not share exact R');
      text(report.source, 'explicit source');
      if (integer(samples[0]!.milliseconds, 'cold') > budgets.real.coldMilliseconds)
        failures.push('Real cold generation budget exceeded');
      if (integer(samples[1]!.milliseconds, 'warm') > budgets.real.warmMilliseconds)
        failures.push('Real warm generation budget exceeded');
    } else {
      if (samples.length !== budgets.micro.samples * 2) throw new Error('Micro requires three interleaved A/B samples');
      const medians: number[] = [];
      const sizes: number[] = [];
      for (const [index, label] of ['a', 'b'].entries()) {
        const selected = samples.filter((_, n) => n % 2 === index);
        if (
          selected.some(
            (sample) => sample.revision !== selected[0]!.revision || sample.generation !== selected[0]!.generation,
          )
        )
          throw new Error('Micro repetitions must share exact input and generation');
        const shape = budgets.micro[label as 'a' | 'b'];
        const limit = label === 'a' ? budgets.micro.aMilliseconds : budgets.micro.bMilliseconds;
        for (const sample of selected) {
          if (sample.workload !== label || sample.cache !== 'cold')
            throw new Error('Micro samples must alternate cold A/B');
          const workload = object(sample.shape, 'shape');
          for (const key of ['commits', 'manuscripts', 'merges', 'stateChanges'] as const) {
            if (workload[key] !== shape[key]) throw new Error(`Wrong micro ${label} ${key}`);
          }
          if (integer(workload.metadataBytes, 'metadataBytes') > shape.metadataBytes)
            throw new Error(`Micro ${label} metadata too large`);
          const work = object(sample.work, 'work');
          if (
            work.commits !== shape.commits ||
            work.manuscripts !== shape.manuscripts ||
            work.merges !== shape.merges ||
            work.stateChanges !== shape.stateChanges
          )
            throw new Error('Measured graph differs from declared workload');
          if (integer(sample.milliseconds, 'milliseconds') > limit * budgets.micro.maximumSampleMultiplier)
            failures.push(`Micro ${label} maximum sample exceeded`);
        }
        const times = selected.map((sample) => integer(sample.milliseconds, 'milliseconds')).sort((a, b) => a - b);
        medians.push(times[1]!);
        sizes.push(Math.max(...selected.map((sample) => integer(sample.privateIndexBytes, 'privateIndexBytes'))));
        if (times[1]! > limit) failures.push(`Micro ${label} median exceeded`);
      }
      if (
        medians[1]! >
        medians[0]! * budgets.micro.timeGrowthMultiplier + budgets.micro.timeGrowthAllowanceMilliseconds
      )
        failures.push('Micro A/B time growth exceeded');
      if (sizes[1]! > sizes[0]! * budgets.micro.indexGrowthMultiplier + budgets.micro.indexGrowthAllowanceBytes)
        failures.push('Micro A/B index growth exceeded');
      const preparation = object(report.preparation, 'fixture preparation');
      integer(preparation.milliseconds, 'preparation.milliseconds');
    }
  } catch (error) {
    failures.push(error instanceof Error ? error.message : String(error));
  }
  return failures;
}

interface PackageFile {
  relative: string;
  absolute: string;
  size: number;
  sha256: string;
}
function packageFiles(root: string, relative = '', ancestors = new Set<string>()): PackageFile[] {
  const absolute = path.join(root, relative);
  const real = realpathSync(absolute);
  if (ancestors.has(real)) throw new Error(`Cyclic package symlink: ${relative}`);
  const stat = statSync(absolute);
  if (stat.isFile())
    return [
      {
        relative: relative.split(path.sep).join('/'),
        absolute,
        size: stat.size,
        sha256: createHash('sha256').update(readFileSync(absolute)).digest('hex'),
      },
    ];
  if (!stat.isDirectory()) throw new Error(`Unsupported package entry: ${relative}`);
  return readdirSync(absolute).flatMap((entry) =>
    packageFiles(root, path.join(relative, entry), new Set([...ancestors, real])),
  );
}
function functionsIn(root: string): Map<string, PackageFile[]> {
  const found = new Map<string, PackageFile[]>();
  function visit(relative: string): void {
    for (const entry of readdirSync(path.join(root, relative), { withFileTypes: true })) {
      const next = path.join(relative, entry.name);
      if (entry.name.endsWith('.func') && statSync(path.join(root, next)).isDirectory()) {
        const files = packageFiles(path.join(root, next));
        const config = object(
          JSON.parse(readFileSync(path.join(root, next, '.vc-config.json'), 'utf8')),
          'function config',
        );
        if (!text(config.runtime, 'function runtime').startsWith('nodejs'))
          throw new Error('Only actual Node .func packages are accepted');
        const handler = text(config.handler, 'function handler');
        if (!files.some((file) => file.relative === handler))
          throw new Error('Actual function handler is absent from package');
        found.set(next.split(path.sep).join('/'), files);
      } else if (entry.isDirectory()) visit(next);
    }
  }
  visit('');
  if (found.size === 0) throw new Error('No actual .func packages found');
  return found;
}

/** Measure traced copies against a pinned package baseline. */
export function checkHistoryDeployment(functions: string, baseline: string): string[] {
  const failures: string[] = [];
  try {
    const candidate = functionsIn(functions);
    const previous = functionsIn(baseline);
    const readEvidence = (root: string) =>
      object(JSON.parse(readFileSync(path.join(root, 'history-budget-evidence.json'), 'utf8')), 'deployment evidence');
    const evidence = readEvidence(functions);
    const priorEvidence = readEvidence(baseline);
    if (evidence.version !== 1 || priorEvidence.version !== 1) throw new Error('Deployment evidence schema mismatch');
    for (const key of ['revision', 'builder', 'lockfileSha256', 'runtime']) {
      if (text(evidence[key], key) !== text(priorEvidence[key], `baseline.${key}`))
        throw new Error(`Inconsistent deployment baseline: ${key}`);
    }
    if (
      !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(String(evidence.revision)) ||
      !/^[a-f0-9]{64}$/.test(String(evidence.lockfileSha256))
    )
      throw new Error('Invalid pinned deployment evidence');
    const platformLimit = integer(evidence.platformLimitBytes, 'applicable platform limit');
    if (platformLimit === 0 || platformLimit !== priorEvidence.platformLimitBytes)
      throw new Error('Missing or inconsistent applicable platform limit');
    const copies = list(evidence.privateCopies, 'privateCopies').map((value) => object(value, 'private copy'));
    if (copies.length === 0) throw new Error('No traced/embedded private copy inventory');
    let privateBytes = 0;
    const seen = new Set<string>();
    for (const copy of copies) {
      const fn = text(copy.function, 'copy.function');
      const filename = text(copy.path, 'copy.path');
      const offset = integer(copy.offset, 'copy.offset');
      const length = integer(copy.length, 'copy.length');
      const key = `${fn}/${filename}:${offset}:${length}`;
      if (seen.has(key) || length === 0) throw new Error('Duplicate or empty private copy evidence');
      seen.add(key);
      const file = candidate.get(fn)?.find((entry) => entry.relative === filename);
      if (!file || offset + length > file.size) throw new Error('Private copy missing from actual function package');
      const bytes = readFileSync(file.absolute).subarray(offset, offset + length);
      if (createHash('sha256').update(bytes).digest('hex') !== copy.sha256)
        throw new Error('Private copy digest mismatch');
      privateBytes += length;
    }
    // Detect unlisted standalone history JSON copies.
    for (const [fn, files] of candidate)
      for (const file of files) {
        if (!file.relative.endsWith('.json')) continue;
        const json: unknown = JSON.parse(readFileSync(file.absolute, 'utf8'));
        if (
          json &&
          typeof json === 'object' &&
          'firstParents' in json &&
          'items' in json &&
          !seen.has(`${fn}/${file.relative}:0:${file.size}`)
        )
          throw new Error('Unlisted standalone private history index');
      }
    if (privateBytes > budgets.privateIndexBytes) failures.push('Cumulative packaged private index budget exceeded');
    let growth = 0;
    for (const name of new Set([...candidate.keys(), ...previous.keys()])) {
      const current = candidate.get(name) ?? [];
      const before = previous.get(name) ?? [];
      if (current.length === 0) throw new Error(`Baseline function missing from candidate: ${name}`);
      const size = current.reduce((sum, file) => sum + file.size, 0);
      growth += size - before.reduce((sum, file) => sum + file.size, 0);
      const changed =
        current.length !== before.length ||
        current.some((file) => !before.some((old) => old.relative === file.relative && old.sha256 === file.sha256));
      if (changed && current.length && !copies.some((copy) => copy.function === name))
        throw new Error(`Changed function has no private copy evidence: ${name}`);
      if (size > budgets.deployment.functionBytes || size > platformLimit * budgets.deployment.platformLimitFraction)
        failures.push(`Function package budget exceeded: ${name}`);
    }
    if (growth > budgets.deployment.netGrowthBytes) failures.push('Cumulative function package growth exceeded');
    integer(evidence.staticAssetsBytes, 'staticAssetsBytes');
    integer(evidence.staticAssetsAddedBytes, 'staticAssetsAddedBytes');
  } catch (error) {
    failures.push(error instanceof Error ? error.message : String(error));
  }
  return failures;
}

function main(): void {
  const args = process.argv.slice(2);
  const options = new Map<string, string>();
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i]!;
    if (!['--require', '--metrics', '--functions', '--baseline'].includes(key) || !args[i + 1] || options.has(key))
      throw new Error(`Invalid argument: ${key}`);
    options.set(key, args[i + 1]!);
  }
  const profile = options.get('--require');
  let failures: string[];
  if (profile === 'deployment') {
    if (!options.has('--functions') || !options.has('--baseline') || options.has('--metrics'))
      throw new Error('Deployment requires --functions and --baseline');
    failures = checkHistoryDeployment(options.get('--functions')!, options.get('--baseline')!);
  } else if (profile === 'micro' || profile === 'real' || profile === 'queries') {
    if (!options.has('--metrics') || options.has('--functions') || options.has('--baseline'))
      throw new Error('Measurement profile requires --metrics only');
    failures = checkHistoryMetrics(JSON.parse(readFileSync(options.get('--metrics')!, 'utf8')), profile);
  } else throw new Error('Explicit supported --require profile is required');
  if (failures.length) throw new Error(failures.join('\n'));
  console.log(`History budgets: ${profile} passed`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
