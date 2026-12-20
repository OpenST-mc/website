// Validate administrator fields, filenames and archive folders.
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_ARCHIVE_BYTES = 50 * 1024 * 1024;
export const PREVIEW_SOURCE_EXTENSIONS = ["png", "jpg", "jpeg", "webp"];
export const ARCHIVE_FILE_EXTENSIONS = [".litematic", ".zip", ".rar"];

// Accept only manual info.json fields; ignore derived archive
// metadata.
export function normalizeInfoPatch(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;

  const patch = {};
  if ("name" in raw) {
    if (typeof raw.name !== "string" || !raw.name.trim() || raw.name.trim().length > 200)
      return null;
    patch.name = raw.name.trim();
  }
  if ("author" in raw) {
    if (typeof raw.author !== "string" || raw.author.length > 200) return null;
    patch.author = raw.author.trim() || "匿名";
  }
  if ("tags" in raw) {
    if (!Array.isArray(raw.tags) || raw.tags.length > 100) return null;
    if (!raw.tags.every((tag) => typeof tag === "string" && tag.trim() && tag.trim().length <= 100))
      return null;
    patch.tags = [...new Set(raw.tags.map((tag) => tag.trim()))];
  }
  if ("description" in raw) {
    if (typeof raw.description !== "string" || raw.description.length > 200000) return null;
    patch.description = raw.description;
  }
  return Object.keys(patch).length ? patch : null;
}

// Reject slashes, backslashes and control characters in filenames.
function hasUnsafeFileNameChar(name) {
  for (let i = 0; i < name.length; i += 1) {
    const code = name.charCodeAt(i);
    if (code === 0x2f || code === 0x5c || code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function isSafeFileName(name) {
  return (
    typeof name === "string" &&
    name.length > 0 &&
    name.length <= 200 &&
    name !== "." &&
    name !== ".." &&
    !hasUnsafeFileNameChar(name)
  );
}

export function previewSourceName(name) {
  if (!isSafeFileName(name)) return null;
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return null;
  const ext = name.slice(dot + 1).toLowerCase();
  return PREVIEW_SOURCE_EXTENSIONS.includes(ext) ? `preview.${ext}` : null;
}

export function isArchiveFileName(name) {
  return (
    isSafeFileName(name) && ARCHIVE_FILE_EXTENSIONS.some((ext) => name.toLowerCase().endsWith(ext))
  );
}

// Validate submission folders to prevent path traversal.
export function isSafeFolder(folder) {
  return (
    typeof folder === "string" &&
    folder.length > 0 &&
    folder.length <= 100 &&
    !folder.includes("/") &&
    !folder.includes("\\") &&
    folder !== "." &&
    folder !== ".."
  );
}
