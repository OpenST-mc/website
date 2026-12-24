import { createHash } from 'node:crypto';
import path from 'node:path';
import type { DownloadManifest } from './download-contract.js';
import type { HistoricalSnapshot, HistoryFile, HistoryGitFile, HistoryRepository } from './archive-history-model.ts';

/** A source snapshot awaiting identity resolution. */
export type UnidentifiedSnapshot = Omit<HistoricalSnapshot, 'id' | 'identityBasis'> & {
  explicitId: string | null;
  canonicalId: string | null;
};

const archiveExtensions = ['.litematic', '.zip', '.rar'];
const archiveNames = new Intl.Collator('en-US');
const imageExtensions: Record<string, true> = { '.png': true, '.jpg': true, '.jpeg': true, '.webp': true };
const reserved: Record<string, true> = { data: true, scripts: true, docs: true, _meta: true, node_modules: true };
const subIdPattern = /^sub-\d+(?:-\d+)?$/;

/** Compare external paths without depending on the host locale. */
export function compareHistoryPaths(left: string, right: string): number {
  return Buffer.compare(Buffer.from(left), Buffer.from(right));
}

function sourcePath(relative: string): boolean {
  if (/[\\:]/.test(relative)) return false;
  for (let index = 0; index < relative.length; index++) {
    const code = relative.charCodeAt(index);
    if (code < 32 || code === 127) return false;
  }
  return relative.split('/').every((part) => part !== '' && part !== '.' && part !== '..');
}

function regularFile(file: HistoryGitFile, relative: string): void {
  if (!sourcePath(relative) || !/^100(?:644|755)$/.test(file.mode)) {
    throw new Error(`Unsupported historical source entry: ${relative}`);
  }
}

function object(value: unknown, relative: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Invalid historical JSON object: ${relative}`);
  }
  return value as Record<string, unknown>;
}

/** Share source object parsing across all reachable trees. */
export async function readSnapshotTrees(
  repository: HistoryRepository,
  originals?: DownloadManifest,
): Promise<Map<string, Map<string, UnidentifiedSnapshot>>> {
  const trees = new Map<string, Map<string, UnidentifiedSnapshot>>();
  const json = new Map<string, Record<string, unknown>>();
  const bytes = new Map<string, { sha256: string; size: number }>();
  const snapshots = new Map<string, UnidentifiedSnapshot>();

  const readJson = async (file: HistoryGitFile, relative: string) => {
    regularFile(file, relative);
    let value = json.get(file.oid);
    if (!value) {
      try {
        value = object(JSON.parse((await repository.readBlob(file.oid)).toString('utf8')), relative);
      } catch (error) {
        throw new Error(`Cannot parse ${relative}: ${(error as Error).message}`);
      }
      json.set(file.oid, value);
    }
    return value;
  };
  const describeBytes = async (file: HistoryGitFile, relative: string) => {
    regularFile(file, relative);
    let value = bytes.get(file.oid);
    if (!value) {
      const content = await repository.readBlob(file.oid);
      value = { sha256: createHash('sha256').update(content).digest('hex'), size: content.length };
      bytes.set(file.oid, value);
    }
    return value;
  };

  for (const commit of repository.commits) {
    if (trees.has(commit.tree)) continue;
    const files = await repository.getFiles(commit.tree);
    const items = new Map<string, UnidentifiedSnapshot>();
    const grouped = new Map<string, [string, HistoryGitFile][]>();
    for (const entry of files) {
      const folder = path.posix.dirname(entry[0]);
      const group = grouped.get(folder);
      if (group) group.push(entry);
      else grouped.set(folder, [entry]);
    }
    const infoPaths = [...files.keys()]
      .filter((relative) => {
        const parts = relative.split('/');
        return (
          parts.at(-1) === 'info.json' &&
          parts.length > 1 &&
          !Object.hasOwn(reserved, parts[0]!) &&
          !parts.some((part) => part.startsWith('.'))
        );
      })
      .sort(compareHistoryPaths);
    for (const relative of infoPaths) {
      const folder = path.posix.dirname(relative);
      const directFiles = grouped.get(folder)!;
      const signature = JSON.stringify(directFiles.map(([name, file]) => [name, file.oid, file.mode]));
      const cached = snapshots.get(signature);
      if (cached) {
        items.set(folder, cached);
        continue;
      }
      const info = await readJson(files.get(relative)!, relative);
      const metaPath = `${folder}/.meta.json`;
      const metaFile = files.get(metaPath);
      const meta = metaFile ? await readJson(metaFile, metaPath) : null;
      if (meta && (typeof meta.id !== 'string' || !subIdPattern.test(meta.id))) {
        throw new Error(`Invalid historical stable ID: ${commit.revision}:${folder}`);
      }
      const canonicalId = meta ? (meta.id as string) : null;
      const legacyId = typeof info.id === 'string' && subIdPattern.test(info.id) ? info.id : null;
      const names = directFiles
        .map(([name]) => path.posix.basename(name))
        .filter((name) => !name.startsWith('.'))
        .sort();
      const archive = names
        .filter((name) => archiveExtensions.includes(path.posix.extname(name).toLowerCase()))
        .sort(
          (left, right) =>
            archiveExtensions.indexOf(path.posix.extname(left).toLowerCase()) -
              archiveExtensions.indexOf(path.posix.extname(right).toLowerCase()) || archiveNames.compare(left, right),
        )[0];
      let file: HistoryFile | null = null;
      if (archive) {
        const archivePath = `${folder}/${archive}`;
        const entry = files.get(archivePath)!;
        regularFile(entry, archivePath);
        let original: { sha256: string; size: number };
        if (archive.toLowerCase().endsWith('.litematic')) {
          const restored =
            originals && Object.hasOwn(originals.files, entry.oid) ? originals.files[entry.oid] : undefined;
          if (
            !restored ||
            !/^[a-f0-9]{64}$/.test(restored.sha256) ||
            !Number.isSafeInteger(restored.size) ||
            restored.size < 0
          ) {
            throw new Error(`Historical original projection missing: ${commit.revision}:${archivePath}`);
          }
          original = restored;
        } else {
          original = await describeBytes(entry, archivePath);
        }
        file = { path: archivePath, filename: archive, blob: entry.oid, ...original };
      }
      const previewName =
        names.find(
          (name) =>
            name !== 'preview.webp' &&
            name.toLowerCase().startsWith('preview') &&
            Object.hasOwn(imageExtensions, path.posix.extname(name).toLowerCase()),
        ) ?? names.find((name) => name === 'preview.webp');
      let preview: HistoricalSnapshot['preview'] = null;
      if (previewName) {
        const previewPath = `${folder}/${previewName}`;
        preview = { path: previewPath, ...(await describeBytes(files.get(previewPath)!, previewPath)) };
      }
      const tags = info.tags === undefined ? [] : info.tags;
      if (!Array.isArray(tags) || !tags.every((tag) => typeof tag === 'string')) {
        throw new Error(`Invalid historical tags: ${commit.revision}:${folder}`);
      }
      for (const field of ['name', 'author', 'description']) {
        if (info[field] !== undefined && typeof info[field] !== 'string') {
          throw new Error(`Invalid historical ${field}: ${commit.revision}:${folder}`);
        }
      }
      const snapshot: UnidentifiedSnapshot = {
        explicitId: canonicalId ?? legacyId,
        canonicalId,
        folder,
        name: typeof info.name === 'string' && info.name ? info.name : path.posix.basename(folder),
        author: typeof info.author === 'string' && info.author ? info.author : 'Unknown',
        description: typeof info.description === 'string' ? info.description : '',
        tags: [...new Set<string>(tags)].sort(compareHistoryPaths),
        file,
        preview,
      };
      snapshots.set(signature, snapshot);
      items.set(folder, snapshot);
    }
    trees.set(commit.tree, items);
  }
  return trees;
}
