// 上传前置校验：类型（扩展名）与大小，错误信息面向用户可读。

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

/** archive CI 的图片源格式白名单（scripts/build.js 的 IMG_EXTS）。 */
export const PREVIEW_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp'];
export const PREVIEW_ACCEPT = PREVIEW_EXTENSIONS.join(',');
export const ARCHIVE_EXTENSIONS = ['.litematic', '.zip', '.rar'];
export const SUBMISSION_ARCHIVE_EXTENSIONS = ['.litematic', '.zip'];

export interface FileValidationOptions {
  extensions: string[];
  label: string;
  maxBytes?: number;
}

function formatMB(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return `${Number.isInteger(mb) ? mb : mb.toFixed(1)}MB`;
}

export function validateUploadSize(bytes: number, label: string, maxBytes = MAX_UPLOAD_BYTES): string | null {
  return bytes > maxBytes ? `${label}超过 ${formatMB(maxBytes)} 限制（当前 ${formatMB(bytes)}）` : null;
}

/** 校验失败返回可读错误信息，通过返回 null。 */
export function validateUploadFile(file: File, options: FileValidationOptions): string | null {
  const sizeError = validateUploadSize(file.size, options.label, options.maxBytes);
  if (sizeError) return sizeError;
  const name = file.name.toLowerCase();
  if (!options.extensions.some((ext) => name.endsWith(ext))) {
    return `${options.label}格式不支持，仅接受 ${options.extensions.join(' / ')}`;
  }
  return null;
}

export function validatePreviewFile(file: File, maxBytes = MAX_UPLOAD_BYTES): string | null {
  return validateUploadFile(file, { extensions: PREVIEW_EXTENSIONS, label: '预览图', maxBytes });
}
