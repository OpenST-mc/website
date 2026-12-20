// Map and validate archive CI output without filesystem side effects.
import { archiveImages } from "../src/lib/archive/archive-images.ts";

/** Archive CI metadata accepted by the site importer. */
export interface ArchiveIndexEntry {
  id: string;
  name: string;
  author: string;
  tags: string[];
  description: string;
  category: string;
  preview: string;
  thumb: string;
  original?: string;
  responsive?: string;
  filename: string;
  sha256?: string;
}

/** Category and folder location of an archive submission. */
export interface FolderLocation {
  category: string;
  folder: string;
}

/** Stable submission ID associated with a filesystem location. */
export interface FolderRecord extends FolderLocation {
  id: string;
}

/** Worker lookup metadata for locating a stable submission ID. */
export interface MetaIndexEntry {
  name: string;
  category: string;
  files: string[];
  sha256?: string;
}

/**
 * Site database entry with the established database.json field order.
 */
export interface ArchiveItem {
  id: string;
  name: string;
  author: string;
  tags: string[];
  description: string;
  category: string;
  preview: string;
  display: string;
  thumb: string;
  original?: string;
  responsive?: string;
  filename: string;
  sub_id: string;
}

/**
 * Stable sub-ID format emitted by archive CI/CD and accepted by
 * share.js.
 */
export const subIdRe = /^sub-\d+(-\d+)?$/;

function fail(message: string): never {
  throw new Error(message);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === "string");
}

function isContentPath(value: string): boolean {
  return (
    value === "" ||
    (value.startsWith("/content/") && !value.includes("..") && !value.includes("\\"))
  );
}

// Reject slashes, backslashes and control characters in path
// segments.
function hasUnsafeSegmentChar(segment: string): boolean {
  for (let i = 0; i < segment.length; i += 1) {
    const code = segment.charCodeAt(i);
    if (code === 0x2f || code === 0x5c || code <= 0x1f) return true;
  }
  return false;
}

function assertSafeSegment(segment: string, label: string): void {
  if (!segment || hasUnsafeSegmentChar(segment) || segment === "." || segment === "..") {
    fail(`${label} 非法: ${JSON.stringify(segment)}`);
  }
}

function assertSafeCategory(category: string, label: string): void {
  if (category === "") return;
  for (const segment of category.split("/")) assertSafeSegment(segment, label);
}

/**
 * Recognize stable archive IDs, including historical two-part IDs.
 */
export function isSubId(value: unknown): value is string {
  return typeof value === "string" && subIdRe.test(value);
}

/** Validate the archive index; fail builds on schema drift. */
export function parseArchiveIndex(raw: unknown): ArchiveIndexEntry[] {
  if (!Array.isArray(raw)) fail("content/data/index.json 不是数组");

  return raw.map((value, index) => {
    const label = `content/data/index.json 第 ${index + 1} 条`;
    if (!value || typeof value !== "object" || Array.isArray(value)) fail(`${label} 不是对象`);
    const o = value as Record<string, unknown>;

    if (!isSubId(o.id)) fail(`${label} 稳定 id 非法: ${String(o.id)}`);
    if (typeof o.name !== "string") fail(`${label} name 必须是字符串`);
    if (typeof o.author !== "string") fail(`${label} author 必须是字符串`);
    if (!isStringArray(o.tags)) fail(`${label} tags 必须是字符串数组`);
    if (typeof o.description !== "string") fail(`${label} description 必须是字符串`);
    if (typeof o.category !== "string") fail(`${label} category 必须是字符串`);
    if (typeof o.preview !== "string") fail(`${label} preview 必须是字符串`);
    if (typeof o.thumb !== "string") fail(`${label} thumb 必须是字符串`);
    if (typeof o.filename !== "string") fail(`${label} filename 必须是字符串`);
    if (o.sha256 !== undefined && typeof o.sha256 !== "string")
      fail(`${label} sha256 必须是字符串`);

    assertSafeCategory(o.category, `${label} category`);
    if (o.filename && hasUnsafeSegmentChar(o.filename))
      fail(`${label} filename 非法: ${o.filename}`);
    if (!isContentPath(o.preview)) fail(`${label} preview 必须是 /content/ 下的路径: ${o.preview}`);
    if (!isContentPath(o.thumb)) fail(`${label} thumb 必须是 /content/ 下的路径: ${o.thumb}`);
    for (const field of ["original", "responsive"] as const) {
      const value = o[field];
      if (value !== undefined && (typeof value !== "string" || !value || !isContentPath(value))) {
        const invalidPath = typeof value === "string" ? value : JSON.stringify(value);
        fail(`${label} ${field} 必须是 /content/ 下的路径: ${invalidPath}`);
      }
    }

    return {
      id: o.id,
      name: o.name,
      author: o.author,
      tags: o.tags,
      description: o.description,
      category: o.category,
      preview: o.preview,
      thumb: o.thumb,
      ...(typeof o.original === "string" ? { original: o.original } : {}),
      ...(typeof o.responsive === "string" ? { responsive: o.responsive } : {}),
      filename: o.filename,
      ...(typeof o.sha256 === "string" ? { sha256: o.sha256 } : {}),
    };
  });
}

/**
 * Validate the Worker lookup table at content/_meta/index-by-id.json.
 */
export function parseMetaIndex(raw: unknown): Map<string, MetaIndexEntry> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    fail("content/_meta/index-by-id.json 不是对象");
  }

  const out = new Map<string, MetaIndexEntry>();
  for (const [id, value] of Object.entries(raw)) {
    if (!isSubId(id)) fail(`content/_meta/index-by-id.json 稳定 id 非法: ${String(id)}`);
    if (!value || typeof value !== "object" || Array.isArray(value))
      fail(`_meta 条目不是对象: ${id}`);
    const o = value as Record<string, unknown>;
    if (typeof o.name !== "string") fail(`_meta 条目 name 非法: ${id}`);
    if (typeof o.category !== "string") fail(`_meta 条目 category 非法: ${id}`);
    if (!isStringArray(o.files)) fail(`_meta 条目 files 必须是字符串数组: ${id}`);
    if (o.sha256 !== undefined && typeof o.sha256 !== "string")
      fail(`_meta 条目 sha256 非法: ${id}`);
    out.set(id, {
      name: o.name,
      category: o.category,
      files: o.files,
      ...(typeof o.sha256 === "string" ? { sha256: o.sha256 } : {}),
    });
  }
  return out;
}

/**
 * Map stable IDs to folders; allow duplicate folder names across
 * categories.
 */
export function buildFolderMap(records: FolderRecord[]): Map<string, FolderLocation> {
  const byId = new Map<string, FolderLocation>();

  for (const record of records) {
    if (!isSubId(record.id)) fail(`非法稳定 id: ${String(record.id)}`);
    assertSafeCategory(record.category, `稿件文件夹 category (${record.id})`);
    assertSafeSegment(record.folder, `稿件文件夹 (${record.id})`);
    if (byId.has(record.id)) fail(`重复稳定 id: ${record.id}`);
    byId.set(record.id, { category: record.category, folder: record.folder });
  }

  return byId;
}

function contentBase(location: FolderLocation): string {
  return location.category
    ? `/content/${location.category}/${location.folder}`
    : `/content/${location.folder}`;
}

/**
 * Merge the archive index with folder records for the site database.
 * Folder IDs serve downloads, editing and favorites; stable sub-IDs
 * serve deep links and sharing.
 */
export function mapArchiveDatabase(
  index: ArchiveIndexEntry[],
  folders: Map<string, FolderLocation>,
): ArchiveItem[] {
  if (folders.size > index.length) {
    const known = new Set(index.map((entry) => entry.id));
    const extra = [...folders.keys()].filter((id) => !known.has(id));
    fail(
      `content/_meta 中存在未进入 data/index.json 的稿件: ${extra.join(", ") || `${folders.size} vs ${index.length}`}`,
    );
  }

  return index.map((entry) => {
    const location = folders.get(entry.id);
    if (!location) fail(`缺少文件夹映射: ${entry.id}`);
    if (location.category !== entry.category) {
      fail(`category 不一致: ${entry.id} index=${entry.category} meta=${location.category}`);
    }
    const base = contentBase(location);
    if (entry.preview && !entry.preview.startsWith(`${base}/`)) {
      fail(`preview 路径与文件夹不一致: ${entry.id} -> ${entry.preview}`);
    }
    if (entry.thumb && !entry.thumb.startsWith(`${base}/`)) {
      fail(`thumb 路径与文件夹不一致: ${entry.id} -> ${entry.thumb}`);
    }
    if (entry.original && !entry.original.startsWith(`${base}/`)) {
      fail(`original 路径与文件夹不一致: ${entry.id} -> ${entry.original}`);
    }
    if (
      entry.responsive &&
      (!entry.responsive.startsWith(`${base}/`) ||
        !/^responsive-[0-9a-f]{16}$/.test(entry.responsive.slice(base.length + 1)))
    ) {
      fail(`responsive 路径与文件夹不一致: ${entry.id} -> ${entry.responsive}`);
    }

    return {
      id: location.folder,
      name: entry.name,
      author: entry.author || "Unknown",
      tags: entry.tags,
      description: entry.description,
      category: entry.category,
      preview: entry.preview,
      display: entry.responsive
        ? `${entry.responsive}/${archiveImages.detail.large}.webp`
        : entry.preview,
      thumb: entry.thumb,
      ...(entry.original ? { original: entry.original } : {}),
      ...(entry.responsive ? { responsive: entry.responsive } : {}),
      filename: entry.filename,
      sub_id: entry.id,
    };
  });
}

/**
 * Cross-check the archive index against its stable-ID lookup table.
 */
export function verifyMetaIndex(
  index: ArchiveIndexEntry[],
  meta: Map<string, MetaIndexEntry>,
): void {
  if (meta.size !== index.length) {
    fail(
      `content/_meta/index-by-id.json 与 data/index.json 数量不一致: ${meta.size} vs ${index.length}`,
    );
  }

  const ids = new Set(index.map((entry) => entry.id));
  for (const id of meta.keys()) {
    if (!ids.has(id)) fail(`_meta 中存在 data/index.json 未收录的稿件: ${id}`);
  }

  for (const entry of index) {
    const item = meta.get(entry.id);
    if (!item) fail(`_meta 缺少稿件: ${entry.id}`);
    if (item.category !== entry.category) fail(`_meta category 不一致: ${entry.id}`);
    if (entry.filename && !item.files.includes(entry.filename)) {
      fail(`_meta 缺少存档文件: ${entry.id} -> ${entry.filename}`);
    }
    if (entry.sha256 && item.sha256 && entry.sha256 !== item.sha256) {
      fail(`_meta sha256 不一致: ${entry.id}`);
    }
  }
}
