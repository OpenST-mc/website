import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vite-plus/test';
import { checkHistoryDeployment, checkHistoryMetrics } from '../../scripts/check-history-budgets.ts';
import { createHistoryWorkload } from '../helpers/archive-history-workload.ts';
import { readHistoryRepository } from '../../data/archive-history-git.ts';
import { buildArchiveHistory } from '../../data/archive-history.ts';

function microReport() {
  const sample = (scale: number) => ({
    revision: 'a'.repeat(40),
    generation: 'b'.repeat(64),
    milliseconds: 100 * scale,
    privateIndexBytes: 1000 * scale,
    memory: { method: 'cgroup-v2-memory.peak', isolated: true, bytes: 1024 },
    work: {
      commits: 64 * scale,
      edges: 72 * scale - 1,
      manuscripts: 128 * scale,
      merges: 8 * scale,
      stateChanges: 256 * scale,
      projections: 256 * scale,
      treesRead: 64 * scale,
      blobsRead: 100 * scale,
      bytesRead: 1000 * scale,
      gitProcesses: 4,
    },
    validated: true,
    activated: true,
    cache: 'cold',
    workload: scale === 1 ? 'a' : 'b',
    shape: {
      commits: 64 * scale,
      manuscripts: 128 * scale,
      merges: 8 * scale,
      stateChanges: 256 * scale,
      metadataBytes: 10000 * scale,
    },
  });
  return {
    version: 1,
    profile: 'micro',
    environment: {
      os: 'linux',
      cpu: 'fixture CPU',
      node: 'fixture Node',
      git: 'fixture Git',
      go: 'fixture Go',
      command: 'unit fixture',
      reference: { cpuCount: 2, memoryBytes: 4 * 1024 ** 3, storage: 'local-ssd', isolatedCandidate: true },
    },
    preparation: { milliseconds: 20 },
    samples: Array.from({ length: 6 }, (_, index) => sample((index % 2) + 1)),
  };
}
function queryReport() {
  return {
    version: 1,
    profile: 'queries',
    revision: 'a'.repeat(40),
    generation: 'b'.repeat(64),
    environment: microReport().environment,
    cases: ['first', 'deepest', 'merge', 'metadata', 'missing', 'latest'].map((name) => ({
      name,
      kind: name === 'latest' ? 'latest' : 'historical',
      bytesRead: name === 'latest' ? 0 : 4096,
      cold: true,
      freshProcess: true,
    })),
  };
}

describe('history budget checker', () => {
  it('accepts complete interleaved micro evidence and rejects missing/wrong-profile input', () => {
    expect(checkHistoryMetrics(microReport(), 'micro')).toEqual([]);
    expect(checkHistoryMetrics({}, 'micro')).toContain('Metrics schema/profile mismatch');
    expect(checkHistoryMetrics(microReport(), 'real')).toContain('Metrics schema/profile mismatch');
    const report = microReport();
    report.samples.pop();
    expect(checkHistoryMetrics(report, 'micro')).toContain('Micro requires three interleaved A/B samples');
  });

  it('rejects a slow outlier even when the median passes', () => {
    const report = microReport();
    report.samples[0]!.milliseconds = 6001;
    expect(checkHistoryMetrics(report, 'micro')).toContain('Micro a maximum sample exceeded');
  });

  it('enforces time and index growth independently of absolute limits', () => {
    const report = microReport();
    for (const sample of report.samples)
      if (sample.workload === 'b') {
        sample.milliseconds = 551;
        sample.privateIndexBytes = 7097;
      }
    expect(checkHistoryMetrics(report, 'micro')).toEqual(
      expect.arrayContaining(['Micro A/B time growth exceeded', 'Micro A/B index growth exceeded']),
    );
  });

  it('does not present root RSS or Windows timings as Linux process-group acceptance', () => {
    const report = microReport();
    report.environment.os = 'win32';
    report.samples[0]!.memory.method = 'root-rss';
    report.samples[0]!.memory.isolated = false;
    const failures = checkHistoryMetrics(report, 'micro');
    expect(failures).toContain('Reference Linux 2-vCPU/4-GiB/local-SSD isolated environment not measured');
    expect(failures).toContain('Isolated process-group memory peak not measured');
  });

  it('requires observed isolation proof for a container-lifetime memory upper bound', () => {
    const report = microReport();
    const proof = { reporterPid: 1, dockerMarker: true, membership: '0::/', processes: [1] };
    Object.assign(report.samples[0]!.memory, {
      scope: 'isolated-container-lifetime-upper-bound',
      proof,
    });
    expect(checkHistoryMetrics(report, 'micro')).toEqual([]);
    proof.processes.push(2);
    expect(checkHistoryMetrics(report, 'micro')).toContain(
      'Container memory upper bound lacks observed isolation proof',
    );
  });

  it('rejects declared workload dimensions that differ from measured work', () => {
    const report = microReport();
    report.samples[0]!.work.commits = 63;
    expect(checkHistoryMetrics(report, 'micro')).toContain('Measured graph differs from declared workload');
  });

  it('requires exact cold/warm real input and rejects a stale or omitted second sample', () => {
    const micro = microReport();
    const report = {
      ...micro,
      profile: 'real',
      source: '/isolated/source',
      samples: [
        { ...micro.samples[0]!, cache: 'cold' },
        { ...micro.samples[0]!, cache: 'warm' },
      ],
    };
    expect(checkHistoryMetrics(report, 'real')).toEqual([]);
    report.samples[1]!.revision = 'b'.repeat(40);
    expect(checkHistoryMetrics(report, 'real')).toContain('Real samples do not share exact R');
  });

  it('sums cold query bytes and demands latest load no historical data', () => {
    const report = queryReport();
    expect(checkHistoryMetrics(report, 'queries')).toEqual([]);
    report.cases[0]!.bytesRead = 524289;
    report.cases[5]!.bytesRead = 1;
    expect(checkHistoryMetrics(report, 'queries')).toEqual([
      'first: query reads 524289 bytes',
      'latest: query reads 1 bytes',
    ]);
    report.cases[1]!.freshProcess = false;
    expect(checkHistoryMetrics(report, 'queries')).toContain('deepest: cold process evidence missing');
  });

  it('checks actual .func files and requires matching baseline and private-copy evidence', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'openst-history-budgets-'));
    const candidate = path.join(root, 'candidate');
    const baseline = path.join(root, 'baseline');
    const bytes = JSON.stringify({
      version: 1,
      revision: 'a'.repeat(40),
      generation: 'b'.repeat(64),
      firstParents: {},
      items: {},
    });
    const evidence = {
      version: 1,
      revision: 'a'.repeat(40),
      builder: '@vercel/node@5.0.0',
      lockfileSha256: 'c'.repeat(64),
      runtime: 'nodejs22.x',
      platformLimitBytes: 250000000,
      staticAssetsBytes: 0,
      staticAssetsAddedBytes: 0,
      privateCopies: [
        {
          function: 'api/download.func',
          path: 'history.json',
          offset: 0,
          length: Buffer.byteLength(bytes),
          sha256: createHash('sha256').update(bytes).digest('hex'),
        },
      ],
    };
    try {
      for (const directory of [candidate, baseline]) {
        mkdirSync(path.join(directory, 'api/download.func'), { recursive: true });
        writeFileSync(
          path.join(directory, 'api/download.func/.vc-config.json'),
          JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.js' }),
        );
        writeFileSync(path.join(directory, 'api/download.func/index.js'), 'export default function handler() {}');
        writeFileSync(path.join(directory, 'history-budget-evidence.json'), JSON.stringify(evidence));
      }
      writeFileSync(path.join(candidate, 'api/download.func/history.json'), bytes);
      expect(checkHistoryDeployment(candidate, baseline)).toEqual([]);
      writeFileSync(
        path.join(candidate, 'history-budget-evidence.json'),
        JSON.stringify({ ...evidence, privateCopies: [] }),
      );
      expect(checkHistoryDeployment(candidate, baseline)).toContain('No traced/embedded private copy inventory');
      writeFileSync(
        path.join(candidate, 'history-budget-evidence.json'),
        JSON.stringify({ ...evidence, builder: '@vercel/node@different' }),
      );
      expect(checkHistoryDeployment(candidate, baseline)).toContain('Inconsistent deployment baseline: builder');
      writeFileSync(
        path.join(candidate, 'history-budget-evidence.json'),
        JSON.stringify({ ...evidence, platformLimitBytes: 100 }),
      );
      writeFileSync(
        path.join(baseline, 'history-budget-evidence.json'),
        JSON.stringify({ ...evidence, platformLimitBytes: 100 }),
      );
      expect(checkHistoryDeployment(candidate, baseline)).toContain(
        'Function package budget exceeded: api/download.func',
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('does not accept absent actual packages as a zero-byte deployment', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'openst-history-empty-budget-'));
    try {
      expect(checkHistoryDeployment(root, root)).toContain('No actual .func packages found');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('real Git micro workload', () => {
  it.each([1, 2] as const)('visits the full graph and doubled changed states at scale %i', async (scale) => {
    const fixture = createHistoryWorkload(scale);
    const repository = await readHistoryRepository(fixture.source, fixture.revision);
    try {
      const built = await buildArchiveHistory(repository);
      expect(repository.commits).toHaveLength(64 * scale);
      expect(repository.commits.filter((commit) => commit.parents.length > 1)).toHaveLength(8 * scale);
      expect(Object.keys(built.histories)).toHaveLength(128 * scale);
      expect(Object.values(built.downloads.items).reduce((sum, changes) => sum + Object.keys(changes).length, 0)).toBe(
        256 * scale,
      );
      expect(fixture.shape.metadataBytes).toBeLessThanOrEqual(2 * 1024 ** 2 * scale);
      expect(
        Object.values(built.histories).some((history) =>
          history.entries.some((entry) => entry.identityBasis === 'inferred'),
        ),
      ).toBe(true);
      expect(
        Object.values(built.histories).some((history) => history.entries.some((entry) => entry.kind === 'restored')),
      ).toBe(true);
    } finally {
      await repository.close();
      fixture.dispose();
    }
  });
});
