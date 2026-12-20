import { tagConfig, type TagCategoryConfig } from "../archive/config.ts";

// Keep the legacy packer's pure behavior available to unit tests.

// Input default descriptions are the sole emoji exception.
/** Default editable description; the sole permitted emoji content. */
export const DEFAULT_DESC =
  "### 🚀 机器概览\n- **核心功能**: \n- **适用版本**: Java 1.20.x\n\n### 📖 使用说明\n1. \n\n> 提示：";

/** Administrator form values used to build a submission archive. */
export interface PackerForm {
  name: string;
  author: string;
  tags: string[];
  desc: string;
  previewFileName: string;
  litematicFileName: string;
}

/** Serialized manual metadata stored inside a submission archive. */
export interface PackerInfoJson {
  id: string;
  name: string;
  author: string;
  tags: string[];
  description: string;
  folder: string;
  preview: string;
  filename: string;
  submitDate: string;
}

/**
 * Flatten tag categories, retaining only leaves in nested categories.
 */
export function flattenTagConfig(
  config: Record<string, TagCategoryConfig> = tagConfig,
): Record<string, string[]> {
  const res: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(config)) {
    res[k] = [...new Set(Array.isArray(v) ? v : Object.values(v).flat())];
  }
  return res;
}

/** Normalize source extensions, for example a.PNG to preview.png. */
export function previewFileName(fileName: string): string {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  return ext ? `preview.${ext}` : "preview";
}

/** Replace characters that are invalid in archive filenames. */
export function sanitizeZipName(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, "_");
}

/** Generate info.json using the established field order. */
export function buildInfoJson(form: PackerForm, now: Date): PackerInfoJson {
  return {
    id: `sub-${now.getTime()}`,
    name: form.name,
    author: form.author || "未知",
    tags: form.tags,
    description: form.desc,
    folder: form.name,
    preview: previewFileName(form.previewFileName),
    filename: form.litematicFileName,
    submitDate: now.toISOString(),
  };
}
