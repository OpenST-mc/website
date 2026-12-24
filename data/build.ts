import { mapConcurrent } from './concurrency.ts';
import { prepareArchive } from '../scripts/prepare-archive.ts';
import {
  activateHistoryArtifacts,
  lockArchiveBuild,
  prepareArchiveHistory,
} from '../scripts/prepare-archive-history.ts';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildFolderMap,
  mapArchiveDatabase,
  parseArchiveIndex,
  parseMetaIndex,
  verifyMetaIndex,
  type FolderRecord,
} from './archive-import.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let contentDir = path.join(root, 'content');
const reserved = new Set(['scripts', 'data', '_meta', 'docs', 'node_modules']);

async function readJson(file: string): Promise<unknown> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf-8'));
  } catch (error) {
    throw new Error(`读取失败 ${path.relative(root, file)}: ${(error as Error).message}`);
  }
}

function parentOf(rel: string): string {
  const dir = path.posix.dirname(rel);
  return dir === '.' ? '' : dir;
}

// Archive CI writes stable sub-IDs into each folder's .meta.json.
// Build the missing sub-ID to folder mapping from those records.
async function scanFolder(rel: string): Promise<{ records: FolderRecord[]; children: string[] }> {
  const abs = rel ? path.join(contentDir, rel) : contentDir;
  const entries = await fs.readdir(abs, { withFileTypes: true }).catch(() => null);
  if (!entries) return { records: [], children: [] };

  if (entries.some((entry) => entry.isFile() && entry.name === '.meta.json')) {
    const raw = await readJson(path.join(abs, '.meta.json'));
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error(`.meta.json 不是对象: ${rel || '.'}`);
    }
    const id = (raw as Record<string, unknown>).id;
    if (typeof id !== 'string' || !id) throw new Error(`.meta.json 缺少稳定 id: ${rel || '.'}`);
    return { records: [{ id, category: parentOf(rel), folder: path.posix.basename(rel) }], children: [] };
  }

  const children = entries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.') && (rel !== '' || !reserved.has(entry.name)))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((entry) => (rel ? `${rel}/${entry.name}` : entry.name));
  return { records: [], children };
}

async function collectFolderRecords(paths = ['']): Promise<FolderRecord[]> {
  const groups = await mapConcurrent(paths, 8, scanFolder);
  const records = groups.flatMap((group) => group.records);
  const children = groups.flatMap((group) => group.children);
  return children.length ? records.concat(await collectFolderRecords(children)) : records;
}

async function build(): Promise<void> {
  const release = lockArchiveBuild(root);
  try {
    const archive = await prepareArchive(root);
    contentDir = archive.contentDir;
    const indexFile = path.join(contentDir, 'data/index.json');
    const metaIndexFile = path.join(contentDir, '_meta/index-by-id.json');
    console.log('正在导入锁定版本的 archive 数据库与稿件历史...');
    console.time('导入耗时');

    const manifestFile = path.join(contentDir, 'data/release.json');
    const hasManifest = await fs.stat(manifestFile).then(
      () => true,
      (error) => {
        if (error.code === 'ENOENT') return false;
        throw error;
      },
    );
    const source = await readJson(hasManifest ? manifestFile : indexFile);
    const index = parseArchiveIndex(source);
    const records = hasManifest
      ? (source as (FolderRecord & { folderPath: string; aliases: string[] })[]).map((record) => {
          if (
            record.folderPath !== path.posix.join(record.category, record.folder) ||
            !record.aliases.includes(record.folder)
          ) {
            throw new Error(`Invalid release location: ${record.id}`);
          }
          return record;
        })
      : await collectFolderRecords();
    if (!hasManifest) verifyMetaIndex(index, parseMetaIndex(await readJson(metaIndexFile)));
    const database = mapArchiveDatabase(index, buildFolderMap(records));
    const revision = archive.revision;
    const history = await prepareArchiveHistory(
      root,
      archive,
      database.map((item) => item.sub_id),
    );
    const aliases: Record<string, string> = Object.create(null);
    const items = Object.fromEntries(
      database.map((item, i) => {
        const names = hasManifest ? (source as { aliases: string[] }[])[i]!.aliases : [item.id];
        for (const name of names) aliases[name] ??= item.sub_id;
        const { name, description, preview, category, id, filename } = item;
        return [
          item.sub_id,
          {
            name,
            description: description
              .replace(/[#*`>!-]/g, '')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 150),
            preview,
            folderPath: path.posix.join(category, id),
            filename,
          },
        ];
      }),
    );
    activateHistoryArtifacts(root, history, {
      'data/function-index.json': JSON.stringify({ revision, aliases, items }),
      'archive/data/database.json': JSON.stringify(database, null, 4),
      'data/litematic-downloads.json': JSON.stringify(archive.manifest),
      'data/archive-source.json': JSON.stringify({ revision, contentDir }),
    });

    console.log(`导入成功：${database.length} 个稿件及其完整更改历史`);
    console.timeEnd('导入耗时');
  } finally {
    release();
  }
}

build().catch((error: unknown) => {
  console.error('错误:', (error as Error).message);
  process.exit(1);
});
