// Pure archive filtering/narrowing logic, framework-agnostic.
// 1:1 port of apps/portal/scripts/logic.js (behaviour preserved).

import { TAG_CONFIG, type TagCategoryConfig } from "./config.ts";
import type { ArchiveDict } from "./types.ts";

/** 过滤逻辑所需的最小字段；完整领域类型见 types.ts 的 ArchiveItem。 */
export interface FilterableItem {
  sub_id?: string | null;
  id?: string;
  name?: string | null;
  author?: string | null;
  description?: string | null;
  tags?: string[] | null;
}

/** Selected tags per category; absent means no selection. */
export type SelectedTags = Record<string, string[] | undefined>;

type NormalizeFn = (value: string) => string;

function getSearchFields(item: FilterableItem, normalize: NormalizeFn) {
  return {
    text: [item.name ?? "", item.author ?? "", item.description ?? ""].map(normalize),
    tags: (item.tags ?? []).map((tag) => tag.toLowerCase()),
    subId: item.sub_id?.toLowerCase(),
  };
}

interface SearchIndex {
  normalize: NormalizeFn;
  fields: ReadonlyMap<FilterableItem, ReturnType<typeof getSearchFields>>;
}

export function createSearchIndex(items: FilterableItem[], dict: ArchiveDict): SearchIndex {
  const variants = new Map<string, string>();
  for (const [i, char] of dict.t.entries()) {
    // Preserve the original first-match lookup.
    if (!variants.has(char)) variants.set(char, dict.s[i] ?? char);
  }

  const normalize = (value: string) =>
    Array.from(value.toLowerCase().trim(), (char) => variants.get(char) ?? char).join("");
  return {
    normalize,
    fields: new Map(items.map((item) => [item, getSearchFields(item, normalize)])),
  };
}

// 处理标签展开
function getExpandedTags(config: TagCategoryConfig | undefined, val: string): string[] {
  if (!val) return [];
  if (!config) return [val];
  if (Array.isArray(config)) return [val];

  const subContent = config[val];
  if (!Array.isArray(subContent) || subContent.length === 0) {
    return [val];
  }
  return subContent.flat(Infinity);
}

function findContextParent(
  config: TagCategoryConfig | undefined,
  tagName: string,
  activeVals: string[],
): string | null {
  if (!config || Array.isArray(config)) return null;

  // 优先寻找用户同时选中的那个父分类
  for (const subCat of Object.keys(config)) {
    const leaves = config[subCat];
    if (Array.isArray(leaves) && leaves.includes(tagName)) {
      // 如果用户选中的列表中包含这个父分类名，直接锁定
      if (activeVals.includes(subCat)) return subCat;
    }
  }

  // 如果没有同时选中，则按原样寻找第一个匹配项
  const fallback = Object.keys(config).find((subCat) => {
    const leaves = config[subCat];
    return Array.isArray(leaves) && leaves.includes(tagName);
  });
  return fallback ?? null;
}

// 核心过滤函数
export function getFilteredList<T extends FilterableItem>(
  data: T[] | null | undefined,
  search: string | null | undefined,
  selected: SelectedTags,
  index?: SearchIndex,
): T[] {
  if (!data) return [];

  const query = search ? search.toLowerCase().trim() : "";

  // 检查是否有任何标签被选中
  const activeTags = Object.entries(selected).filter(([, tags]) => tags?.length);

  // 快速放行逻辑：如果搜索框为空且没有选中任何标签，直接返回原始数据
  // 这能确保“清除所有筛选”操作在 UI 上得到最快响应
  if (!query && !activeTags.length) {
    return data;
  }

  // 1. Staff 强定位模式
  if (query.includes("sub-")) {
    return data.filter((item) =>
      (index?.fields.get(item)?.subId ?? item.sub_id?.toLowerCase())?.includes(query),
    );
  }

  const tagQuery = query.startsWith("#") ? query.slice(1) : null;
  const normQuery = tagQuery === null ? (index?.normalize(query) ?? query) : "";

  // 2. 普通过滤模式
  return data.filter((item) => {
    // 侧边栏标签过滤
    const matchSidebarTags = activeTags.every(([cat, valList]) => {
      if (!valList) return true;
      const config = TAG_CONFIG[cat];

      return valList.every((val) => {
        const itemTags = item.tags || [];
        // 判断是否是子标签冲突区（例如：二进制）
        const subCat = findContextParent(config, val, valList);

        if (config && !Array.isArray(config)) {
          const subContent = config[val];
          if (subContent) {
            return itemTags.includes(val);
          }
        }

        // 2. 如果 val 是子类（如“二进制”）
        if (subCat && subCat !== val) {
          // 强制父子双重判定
          return itemTags.includes(val) && itemTags.includes(subCat);
        }

        // 3. 兜底逻辑（针对没有层级的简单标签）
        const allowedTags = getExpandedTags(config, val);
        return itemTags.some((t) => allowedTags.includes(t));
      });
    });

    if (!matchSidebarTags) return false;

    // 搜索框逻辑
    if (!query) return true;

    // #前缀模式
    if (tagQuery !== null) {
      if (!tagQuery) return true;
      const tags = index?.fields.get(item)?.tags ?? item.tags?.map((tag) => tag.toLowerCase());
      return tags?.some((tag) => tag.includes(tagQuery)) ?? false;
    }

    // 常规模糊匹配
    const fields = index?.fields.get(item) ?? getSearchFields(item, (value) => value.toLowerCase());
    return (
      fields.text.some((field) => field.includes(normQuery)) ||
      fields.tags.some((tag) => tag.includes(query))
    );
  });
}

// 动态标签统计计算：按当前过滤后数据收窄可见标签；数据为空时回退到全量并集
export function calculateDynamicTags<T extends FilterableItem>(
  data: T[] | null | undefined,
  categories: string[],
  selected: SelectedTags,
): Record<string, Set<string>> {
  const buildFullUnion = (): Record<string, Set<string>> => {
    const full: Record<string, Set<string>> = {};
    categories.forEach((cat) => {
      const config = TAG_CONFIG[cat];
      const tagSet = new Set<string>();
      if (!config) {
        full[cat] = tagSet;
        return;
      }
      if (Array.isArray(config)) {
        config.forEach((tag) => tagSet.add(tag));
      } else {
        Object.keys(config).forEach((subCat) => {
          tagSet.add(subCat);
          const subTags = config[subCat];
          if (Array.isArray(subTags)) {
            subTags.forEach((t) => tagSet.add(t));
          }
        });
      }
      full[cat] = tagSet;
    });
    return full;
  };

  const fullGroups = buildFullUnion();

  // 数据为空时回退到全量并集，保持侧边栏可用
  if (!data || data.length === 0) {
    return fullGroups;
  }

  // 从过滤后数据中收集实际出现的标签
  const visibleTags = new Set<string>();
  data.forEach((item) => {
    (item.tags || []).forEach((t) => visibleTags.add(t));
  });

  const groups: Record<string, Set<string>> = {};
  categories.forEach((cat) => {
    const selectedForCat = (selected && selected[cat]) || [];
    const narrowed = new Set<string>();
    const fullSet = fullGroups[cat] ?? new Set<string>();
    fullSet.forEach((tag) => {
      // 保留已选标签，避免选中态在收窄后消失；其余只保留数据中实际出现的
      if (selectedForCat.includes(tag) || visibleTags.has(tag)) {
        narrowed.add(tag);
      }
    });
    groups[cat] = narrowed;
  });
  return groups;
}

// 路径转义
export function getSafePath(path: string | null | undefined): string {
  if (!path) return "";
  return (
    path
      .split("/")
      // The preview server matches '+' only in its literal spelling.
      .map((segment) => encodeURIComponent(segment).replaceAll("%2B", "+"))
      .join("/")
  );
}

// 预览页直链：与 preview 同目录的存档文件（站点静态服务 /content/**，同源、无跳转依赖）。
export function getArchiveFileUrl(
  preview: string | null | undefined,
  filename: string | null | undefined,
): string {
  if (!preview || !filename) return "";
  const slash = preview.lastIndexOf("/");
  const dir = slash > 0 ? preview.slice(0, slash) : "";
  if (!dir.startsWith("/content/")) return "";
  return getSafePath(`${dir}/${filename}`);
}
