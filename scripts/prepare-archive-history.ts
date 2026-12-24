import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { ArchiveHistoryBuild } from '../data/archive-history-model.ts';
import { buildHistoryGeneration } from '../data/archive-history-generation.ts';
import { readHistoryRepository } from '../data/archive-history-git.ts';
import { buildArchiveHistory } from '../data/archive-history.ts';
import { parseArchiveHistory, type ArchiveHistoryGeneration } from '../src/lib/contracts/archive-history.ts';
import { writeGeneratedFile, type PreparedArchive } from './prepare-archive.ts';
import budgets from '../data/archive-history-budgets.json' with { type: 'json' };

/** A verified generation awaiting final metadata activation. */
export interface StagedArchiveHistory {
  descriptor: ArchiveHistoryGeneration;
  artifacts: Record<string, string>;
  metrics: ArchiveHistoryBuild['metrics'];
}

/** Hold one writer across source preparation and final activation. */
export function lockArchiveBuild(root: string): () => void {
  const filename = path.join(root, '.cache/archive-history/writer.lock');
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  const handle = fs.openSync(filename, 'wx');
  fs.writeFileSync(handle, JSON.stringify({ pid: process.pid }));
  return () => {
    fs.closeSync(handle);
    fs.rmSync(filename);
  };
}

/** Validate public artifacts before exposing a generation. */
export function stageArchiveHistory(
  root: string,
  build: ArchiveHistoryBuild,
  expectedIds: string[],
): StagedArchiveHistory {
  const generated = buildHistoryGeneration(build);
  const ids = [...expectedIds].sort();
  if (
    new Set(ids).size !== ids.length ||
    JSON.stringify(ids) !== JSON.stringify(Object.keys(generated.documents).sort())
  ) {
    throw new Error('Current catalog and complete manuscript histories differ');
  }
  const privateBytes = Buffer.byteLength(generated.downloads);
  if (privateBytes > budgets.privateIndexBytes || privateBytes > budgets.queryBytes) {
    throw new Error('History private index exceeds the approved uncompressed/read budget');
  }
  for (const [id, bytes] of Object.entries(generated.documents)) {
    parseArchiveHistory(JSON.parse(bytes), { ...generated.descriptor, subId: id });
  }
  const base = path.join(root, 'archive/data/history');
  const target = path.join(base, generated.descriptor.generation);
  fs.mkdirSync(base, { recursive: true });
  const stage = path.join(base, `.stage-${randomUUID()}`);
  fs.mkdirSync(stage);
  try {
    for (const [id, bytes] of Object.entries(generated.documents)) {
      fs.writeFileSync(path.join(stage, `${id}.json`), bytes, { flag: 'wx' });
    }
    if (fs.existsSync(target)) {
      const files = fs.readdirSync(target).sort();
      if (JSON.stringify(files) !== JSON.stringify(ids.map((id) => `${id}.json`))) {
        throw new Error('Existing immutable history generation is incomplete');
      }
      for (const [id, bytes] of Object.entries(generated.documents)) {
        if (fs.readFileSync(path.join(target, `${id}.json`), 'utf8') !== bytes) {
          throw new Error('Existing immutable history generation differs');
        }
      }
    } else {
      fs.renameSync(stage, target);
    }
    const privateDirectory = path.join(root, '.cache/archive-history/generations', generated.descriptor.generation);
    fs.mkdirSync(privateDirectory, { recursive: true });
    for (const [name, bytes] of [
      ['downloads.json', generated.downloads],
      ['inventory.json', JSON.stringify(generated.inventory)],
    ]) {
      const filename = path.join(privateDirectory, name!);
      if (fs.existsSync(filename) && fs.readFileSync(filename, 'utf8') !== bytes) {
        throw new Error('Existing immutable private history generation differs');
      }
      writeGeneratedFile(filename, bytes!);
    }
    return {
      descriptor: generated.descriptor,
      artifacts: {
        'data/archive-history-downloads.json': generated.downloads,
        'data/archive-history-generation.json': JSON.stringify(generated.descriptor),
      },
      metrics: build.metrics,
    };
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}

/** Generate from Git objects and prepared original bytes. */
export async function prepareArchiveHistory(
  root: string,
  archive: PreparedArchive,
  expectedIds: string[],
): Promise<StagedArchiveHistory> {
  const repository = await readHistoryRepository(archive.contentDir, archive.revision);
  try {
    const build = await buildArchiveHistory(repository, archive.manifest);
    return stageArchiveHistory(root, build, expectedIds);
  } finally {
    await repository.close();
  }
}

/** Activate metadata last, recovering prior files on failure. */
export function activateHistoryArtifacts(
  root: string,
  staged: StagedArchiveHistory,
  additional: Record<string, string> = {},
): void {
  const entries = Object.entries({ ...additional, ...staged.artifacts });
  const previous = new Map<string, string | null>();
  for (const [relative] of entries) {
    const filename = path.join(root, relative);
    fs.mkdirSync(path.dirname(filename), { recursive: true });
    previous.set(filename, fs.existsSync(filename) ? fs.readFileSync(filename, 'utf8') : null);
  }
  const written: string[] = [];
  try {
    for (const [relative, bytes] of entries) {
      const filename = path.join(root, relative);
      writeGeneratedFile(filename, bytes);
      written.push(filename);
    }
  } catch (error) {
    for (const filename of written.reverse()) {
      const bytes = previous.get(filename);
      if (bytes === null) fs.rmSync(filename, { force: true });
      else if (bytes !== undefined) writeGeneratedFile(filename, bytes);
    }
    throw error;
  }
}

/** Verify published history without exposing private indexes. */
export function verifyHistoryPublication(root: string, output: string): string[] {
  const failures: string[] = [];
  const descriptor = JSON.parse(
    fs.readFileSync(path.join(root, 'data/archive-history-generation.json'), 'utf8'),
  ) as ArchiveHistoryGeneration;
  const lookup = JSON.parse(fs.readFileSync(path.join(root, 'data/function-index.json'), 'utf8')) as {
    revision: string;
    items: Record<string, unknown>;
  };
  const downloads = JSON.parse(fs.readFileSync(path.join(root, 'data/archive-history-downloads.json'), 'utf8')) as {
    revision: string;
    generation: string;
  };
  const originals = JSON.parse(fs.readFileSync(path.join(root, 'data/litematic-downloads.json'), 'utf8')) as {
    revision: string;
  };
  if (
    lookup.revision !== descriptor.revision ||
    downloads.revision !== descriptor.revision ||
    originals.revision !== descriptor.revision ||
    downloads.generation !== descriptor.generation
  ) {
    failures.push('History metadata mixes source generations');
  }
  const catalog = JSON.parse(fs.readFileSync(path.join(output, 'archive/data/database.json'), 'utf8')) as {
    sub_id: string;
  }[];
  const ids = Object.keys(lookup.items).sort();
  if (!Array.isArray(catalog) || JSON.stringify(catalog.map((item) => item.sub_id).sort()) !== JSON.stringify(ids)) {
    failures.push('Published catalog and complete histories differ');
  }
  const base = path.join(output, 'archive/data/history');
  if (!fs.existsSync(base)) return [...failures, 'Published histories missing'];
  if (JSON.stringify(fs.readdirSync(base)) !== JSON.stringify([descriptor.generation])) {
    failures.push('Unreferenced history generations were published');
  }
  const generationDirectory = path.join(base, descriptor.generation);
  if (
    !fs.existsSync(generationDirectory) ||
    JSON.stringify(fs.readdirSync(generationDirectory).sort()) !== JSON.stringify(ids.map((id) => `${id}.json`))
  ) {
    failures.push('Published history generation has missing or unreferenced files');
  }
  for (const id of ids) {
    try {
      const filename = path.join(base, descriptor.generation, `${id}.json`);
      const original = path.join(root, 'archive/data/history', descriptor.generation, `${id}.json`);
      const bytes = fs.readFileSync(filename);
      parseArchiveHistory(JSON.parse(bytes.toString('utf8')), { ...descriptor, subId: id });
      if (
        createHash('sha256').update(bytes).digest('hex') !==
        createHash('sha256').update(fs.readFileSync(original)).digest('hex')
      ) {
        failures.push(`Published history bytes differ: ${id}`);
      }
    } catch (error) {
      failures.push(`Invalid published history ${id}: ${(error as Error).message}`);
    }
  }
  return failures;
}
