const encoder = new TextEncoder();

export const ARCHIVE_UPLOAD_KEY = "openst/archive-upload/v1";
export const ADMIN_UPLOAD_KEY = "openst/admin-upload/v1";
export const ADMIN_GRANT_SALT = "openst-admin-upload-v1";

export async function deriveWorkerKey(
  secret: string,
  purpose: typeof ARCHIVE_UPLOAD_KEY | typeof ADMIN_UPLOAD_KEY,
) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), "HKDF", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(), info: encoder.encode(purpose) },
    key,
    256,
  );
  return Array.from(new Uint8Array(bits), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
