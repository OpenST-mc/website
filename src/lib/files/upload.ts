// Validate upload extensions and sizes with user-readable errors.

/** Maximum accepted submission size, including multipart overhead. */
export const maxUploadBytes = 50 * 1024 * 1024;

/** Source image extensions accepted by archive CI. */
export const previewExtensions = [".png", ".jpg", ".jpeg", ".webp"];
/** File picker filter for publishable preview images. */
export const previewAccept = previewExtensions.join(",");
/** Archive formats recognized by shared validation. */
export const archiveExtensions = [".litematic", ".zip", ".rar"];
/** Archive formats accepted for public submissions. */
export const submissionArchiveExtensions = [".litematic", ".zip"];

/** Allowed extensions and size constraints for an uploaded file. */
export interface FileValidationOptions {
  extensions: string[];
  label: string;
  maxBytes?: number;
}

function formatMB(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return `${Number.isInteger(mb) ? mb : mb.toFixed(1)}MB`;
}

/**
 * Return a readable error when the supplied byte limit is exceeded.
 */
export function validateUploadSize(
  bytes: number,
  label: string,
  maxBytes = maxUploadBytes,
): string | null {
  return bytes > maxBytes
    ? `${label}超过 ${formatMB(maxBytes)} 限制（当前 ${formatMB(bytes)}）`
    : null;
}

/**
 * Return a readable validation error, or null when the file is
 * allowed.
 */
export function validateUploadFile(file: File, options: FileValidationOptions): string | null {
  const sizeError = validateUploadSize(file.size, options.label, options.maxBytes);
  if (sizeError) return sizeError;
  const name = file.name.toLowerCase();
  if (!options.extensions.some((ext) => name.endsWith(ext))) {
    return `${options.label}格式不支持，仅接受 ${options.extensions.join(" / ")}`;
  }
  return null;
}

/** Validate publishable preview formats within a byte limit. */
export function validatePreviewFile(file: File, maxBytes = maxUploadBytes): string | null {
  return validateUploadFile(file, { extensions: previewExtensions, label: "预览图", maxBytes });
}
