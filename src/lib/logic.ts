// Pure archive filtering/narrowing logic, framework-agnostic.
// 1:1 port of apps/portal/scripts/logic.js (behaviour preserved).

import { tagConfig, type TagCategoryConfig } from './config.ts';
import type { ArchiveDict } from './types.ts';

/**
 * Minimum fields for filtering; see ArchiveItem for the full model.
 */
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
    text: [item.name ?? '', item.author ?? '', item.description ?? ''].map(normalize),
    tags: (item.tags ?? []).map((tag) => tag.toLowerCase()),
    subId: item.sub_id?.toLowerCase(),
  };
}

interface SearchIndex {
  normalize: NormalizeFn;
  fields: ReadonlyMap<FilterableItem, ReturnType<typeof getSearchFields>>;
}

/** Precompute normalized text and expanded hierarchical tags. */
export function createSearchIndex(items: FilterableItem[], dict: ArchiveDict): SearchIndex {
  const variants = new Map<string, string>();
  for (const [i, char] of dict.t.entries()) {
    // Preserve the original first-match lookup.
    if (!variants.has(char)) variants.set(char, dict.s[i] ?? char);
  }

  const normalize = (value: string) =>
    Array.from(value.toLowerCase().trim(), (char) => variants.get(char) ?? char).join('');
  return { normalize, fields: new Map(items.map((item) => [item, getSearchFields(item, normalize)])) };
}

// Expand hierarchical tags before building the search index.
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

  // Prefer a parent category that the user also selected.
  for (const subCat of Object.keys(config)) {
    const leaves = config[subCat];
    if (Array.isArray(leaves) && leaves.includes(tagName)) {
      // An explicitly selected parent disambiguates a shared leaf
      // tag.
      if (activeVals.includes(subCat)) return subCat;
    }
  }

  // Otherwise preserve the first matching parent.
  const fallback = Object.keys(config).find((subCat) => {
    const leaves = config[subCat];
    return Array.isArray(leaves) && leaves.includes(tagName);
  });
  return fallback ?? null;
}

// Apply search and hierarchical tag filters together.
/** Apply search and hierarchical tag constraints to archive items. */
export function getFilteredList<T extends FilterableItem>(
  data: T[] | null | undefined,
  search: string | null | undefined,
  selected: SelectedTags,
  index?: SearchIndex,
): T[] {
  if (!data) return [];

  const query = search ? search.toLowerCase().trim() : '';

  // Detect active filters before choosing the fast path.
  const activeTags = Object.entries(selected).filter(([, tags]) => tags?.length);

  // Return the original list when search and tag filters are empty.
  // This keeps clearing all filters responsive.
  if (!query && !activeTags.length) {
    return data;
  }

  // Staff searches resolve an exact submission directly.
  if (query.includes('sub-')) {
    return data.filter((item) => (index?.fields.get(item)?.subId ?? item.sub_id?.toLowerCase())?.includes(query));
  }

  const tagQuery = query.startsWith('#') ? query.slice(1) : null;
  const normQuery = tagQuery === null ? (index?.normalize(query) ?? query) : '';

  // Apply ordinary category and search filtering otherwise.
  return data.filter((item) => {
    // Apply the selected sidebar tags.
    const matchSidebarTags = activeTags.every(([cat, valList]) => {
      if (!valList) return true;
      const config = tagConfig[cat];

      return valList.every((val) => {
        const itemTags = item.tags || [];
        // Detect leaf tags shared by more than one parent category.
        const subCat = findContextParent(config, val, valList);

        if (config && !Array.isArray(config)) {
          const subContent = config[val];
          if (subContent) {
            return itemTags.includes(val);
          }
        }

        // For a leaf tag, require its matching parent as well.
        if (subCat && subCat !== val) {
          // Require both the parent and leaf to avoid ambiguous
          // matches.
          return itemTags.includes(val) && itemTags.includes(subCat);
        }

        // Fall back to flat matching for tags without a hierarchy.
        const allowedTags = getExpandedTags(config, val);
        return itemTags.some((t) => allowedTags.includes(t));
      });
    });

    if (!matchSidebarTags) return false;

    // Combine tag filters with the current search query.
    if (!query) return true;

    // Treat a leading hash as an exact-match search.
    if (tagQuery !== null) {
      if (!tagQuery) return true;
      const tags = index?.fields.get(item)?.tags ?? item.tags?.map((tag) => tag.toLowerCase());
      return tags?.some((tag) => tag.includes(tagQuery)) ?? false;
    }

    // Use fuzzy matching for ordinary search text.
    const fields = index?.fields.get(item) ?? getSearchFields(item, (value) => value.toLowerCase());
    return fields.text.some((field) => field.includes(normQuery)) || fields.tags.some((tag) => tag.includes(query));
  });
}

// Narrow available tags to filtered results; use all tags for empty
// results.
/** Keep available and selected tags consistent with the results. */
export function calculateDynamicTags<T extends FilterableItem>(
  data: T[] | null | undefined,
  categories: string[],
  selected: SelectedTags,
): Record<string, Set<string>> {
  const buildFullUnion = (): Record<string, Set<string>> => {
    const full: Record<string, Set<string>> = {};
    categories.forEach((cat) => {
      const config = tagConfig[cat];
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

  // Keep the sidebar usable when filtering produces no results.
  if (!data || data.length === 0) {
    return fullGroups;
  }

  // Collect only tags actually present in the filtered records.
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
      // Keep selected tags visible while removing absent, unselected
      // tags.
      if (selectedForCat.includes(tag) || visibleTags.has(tag)) {
        narrowed.add(tag);
      }
    });
    groups[cat] = narrowed;
  });
  return groups;
}

// Escape path segments before constructing archive links.
/**
 * Encode path segments without changing their directory structure.
 */
export function getSafePath(path: string | null | undefined): string {
  if (!path) return '';
  return (
    path
      .split('/')
      // The preview server matches '+' only in its literal spelling.
      .map((segment) => encodeURIComponent(segment).replaceAll('%2B', '+'))
      .join('/')
  );
}

// Build same-origin archive links beside the preview image, avoiding
// redirects and cross-origin dependencies.
/** Resolve a same-origin download beside the submission preview. */
export function getArchiveFileUrl(preview: string | null | undefined, filename: string | null | undefined): string {
  if (!preview || !filename) return '';
  const slash = preview.lastIndexOf('/');
  const dir = slash > 0 ? preview.slice(0, slash) : '';
  if (!dir.startsWith('/content/')) return '';
  return getSafePath(`${dir}/${filename}`);
}
