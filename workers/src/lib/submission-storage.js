import { previewSourceName } from './validation.js';

/** Report storage failures without exposing provider details. */
export class SubmissionStorageError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Require the private bucket binding before accessing storage. */
export function submissionBucket(env) {
  if (!env.SUBMISSION_BUCKET) throw new SubmissionStorageError(503, 'Temporary storage unavailable');
  return env.SUBMISSION_BUCKET;
}

/** Reject missing expiry metadata and the exact expiry instant. */
export function isExpired(object) {
  const raw = object.customMetadata?.expiresAt;
  const expiresAt = Date.parse(raw ?? '');
  return !Number.isFinite(expiresAt) || new Date(expiresAt).toISOString() !== raw || Date.now() >= expiresAt;
}

function disposition(filename, inline = false) {
  const safeName = Array.from(filename, (char) => {
    const code = char.charCodeAt(0);
    return code < 32 || code === 127 || char === '/' || char === '\\' ? '_' : char;
  })
    .join('')
    .slice(0, 200);
  const encoded = encodeURIComponent(safeName).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16)}`);
  return `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encoded}`;
}

/** Store one attempt's files with a shared seven-day expiry. */
export async function storeSubmission(env, origin, { archive, preview, filename }) {
  const bucket = submissionBucket(env);
  const id = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const prefix = `submissions/tmp/${id}/`;
  const baseUrl = `${origin}/tmp/submissions/${id}/`;
  const previewName = preview && previewSourceName(preview.name);
  const files = [{ name: 'archive.zip', file: archive, type: 'application/zip', filename }];
  if (previewName) {
    const extension = previewName.split('.').pop();
    const type = extension === 'jpg' || extension === 'jpeg' ? 'image/jpeg' : `image/${extension}`;
    files.push({ name: previewName, file: preview, type, filename: previewName });
  }

  try {
    // Sequential writes bound extra storage-request memory.
    for (const { name, file, type, filename: downloadName } of files) {
      const object = await bucket.put(prefix + name, file, {
        httpMetadata: { contentType: type, contentDisposition: disposition(downloadName, name !== 'archive.zip') },
        customMetadata: { expiresAt },
      });
      if (!object) throw new Error('Storage write rejected');
    }
  } catch {
    throw new SubmissionStorageError(502, 'Temporary storage write failed');
  }

  return {
    downloadUrl: `${baseUrl}archive.zip`,
    ...(previewName ? { previewUrl: baseUrl + previewName } : {}),
    expiresAt,
  };
}
