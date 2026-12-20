// Edit only manually maintained info.json fields and preview sources.
// Archive CI derives stable IDs, folders, previews and filenames
// from .meta.json and filesystem state. Limit edits to manual fields
// so build snapshots cannot overwrite derived metadata.

import { getSafePath } from "./logic.ts";

/** Manually editable info.json fields. */
export interface ArchiveInfoPatch {
  name: string;
  author: string;
  tags: string[];
  description: string;
}

/** Preview size limit shared with the Worker upload endpoint. */
export const maxPreviewBytes = 10 * 1024 * 1024;

/** Extract editable form fields and omit derived metadata. */
export function toInfoPatch(form: ArchiveInfoPatch): ArchiveInfoPatch;
export function toInfoPatch(
  form: ArchiveInfoPatch,
  original: ArchiveInfoPatch,
): Partial<ArchiveInfoPatch>;
export function toInfoPatch(
  form: ArchiveInfoPatch,
  original?: ArchiveInfoPatch,
): Partial<ArchiveInfoPatch> {
  const current = {
    name: form.name.trim(),
    author: form.author.trim() || "匿名",
    tags: [...new Set(form.tags.map((tag) => tag.trim()).filter(Boolean))],
    description: form.description,
  };
  if (!original) return current;
  const baseline = toInfoPatch(original);
  return Object.fromEntries(
    Object.entries(current).filter(
      ([key, value]) =>
        JSON.stringify(value) !== JSON.stringify(baseline[key as keyof ArchiveInfoPatch]),
    ),
  );
}

/**
 * Serve /content/ previews from the site origin. Resolve legacy
 * relative image filenames through the archive CDN.
 */
export function archivePreviewUrl(preview: string): string {
  if (!preview) return "";
  if (preview.startsWith("data:image")) return preview;
  if (/^https:\/\//i.test(preview)) return preview;

  const decoded = (() => {
    try {
      return decodeURIComponent(preview);
    } catch {
      return preview;
    }
  })();
  if (decoded.startsWith("/content/")) return getSafePath(decoded);
  const encoded = `/${decoded
    .replace(/^\/+/, "")
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/")}`;

  return `https://cdn.jsdelivr.net/gh/OpenST-mc/archive@main${encoded}`;
}
