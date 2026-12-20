const encoder = new TextEncoder();

/** Domain separator for public archive upload credentials. */
export const archiveUploadKey = "openst/archive-upload/v1";
/** Domain separator for administrator file upload credentials. */
export const adminUploadKey = "openst/admin-upload/v1";
/** Domain separator for administrator upload grants. */
export const adminGrantSalt = "openst-admin-upload-v1";

/**
 * Derive a purpose-specific credential from the shared Worker secret.
 */
export async function deriveWorkerKey(
  secret: string,
  purpose: typeof archiveUploadKey | typeof adminUploadKey,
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
