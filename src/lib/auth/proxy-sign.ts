// ADR-005: sign authenticated Vercel proxy requests for the Worker.
// Bind signatures to purpose, method and path; verify with a shared
// key.
// Use WebCrypto for compatibility with Vercel Edge and Cloudflare
// Workers.

import { archiveUploadKey, deriveWorkerKey } from "./worker-keys";

const encoder = new TextEncoder();

/** Timestamp header shared by the site proxy and Worker verifier. */
export const proxyTsHeader = "x-openst-proxy-ts";
/** Server-only GitHub token header for authenticated proxy calls. */
export const proxyTokenHeader = "x-openst-proxy-gh-token";
/** Domain-bound signature header for version two proxy requests. */
export const proxyV2Header = "x-openst-proxy-v2";

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Hash request bytes into the hexadecimal proxy payload format. */
export async function sha256Hex(data: ArrayBuffer | Uint8Array): Promise<string> {
  const bytes = data instanceof Uint8Array ? new Uint8Array(data) : new Uint8Array(data);
  const digest = await crypto.subtle.digest("SHA-256", bytes as unknown as BufferSource);
  return toHex(digest);
}

/**
 * Sign text with WebCrypto HMAC-SHA256 and return hexadecimal bytes.
 */
export async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return toHex(signature);
}

/** Bind a timestamp, body hash and GitHub token into one payload. */
export function canonicalPayload(timestamp: string, bodyHashHex: string, ghToken: string): string {
  return `${timestamp}\n${bodyHashHex}\n${ghToken}`;
}

/**
 * Compare equal-length signatures without content-dependent exits.
 */
export function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Vercel issues short-lived upload tokens at /api/upload-token;
// the Worker verifies them at /api/archive-upload.
// Carry authentication to direct Worker uploads without Vercel body
// limits.
/** Lifetime of direct-upload authorization in seconds. */
export const uploadTokenTtlSec = 600;

/** Domain-separate upload signatures from proxy signatures. */
export function uploadTokenPayload(exp: string, login: string): string {
  return `upload\n${exp}\n${login}`;
}

/** Issue an <exp>.<hmac> token with expiration in Unix seconds. */
export async function signUploadToken(
  secret: string,
  login: string,
  nowMs: number = Date.now(),
): Promise<{ token: string; exp: number }> {
  const exp = Math.floor(nowMs / 1000) + uploadTokenTtlSec;
  const key = await deriveWorkerKey(secret, archiveUploadKey);
  const signature = await hmacHex(key, uploadTokenPayload(String(exp), login));
  return { token: `${exp}.${signature}`, exp };
}

/**
 * Verify the signature and expiry using the same payload as
 * signUploadToken.
 */
export async function verifyUploadToken(
  secret: string,
  token: string,
  login: string,
  nowMs: number = Date.now(),
  maxTtlSec: number = uploadTokenTtlSec,
): Promise<boolean> {
  const dot = token.indexOf(".");
  if (dot <= 0) return false;
  const expStr = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  const exp = Number(expStr);
  if (!Number.isInteger(exp)) return false;
  const now = Math.floor(nowMs / 1000);
  if (exp < now || exp > now + maxTtlSec) return false;
  const key = await deriveWorkerKey(secret, archiveUploadKey);
  const expected = await hmacHex(key, uploadTokenPayload(expStr, login));
  return timingSafeEqualHex(expected, signature);
}

/** Reject cross-origin writes and unsupported request media types. */
export function validateWrite(request: Request, mediaType: string): Response | null {
  if (request.headers.get("origin") !== new URL(request.url).origin)
    return new Response("Forbidden origin", { status: 403 });
  const type = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  return type === mediaType ? null : new Response("Unsupported Media Type", { status: 415 });
}

/** Sign the request purpose, method, path, body and session token. */
export async function proxyHeaders(
  request: Request,
  secret: string,
  body: ArrayBuffer,
  token: string,
) {
  const ts = String(Math.floor(Date.now() / 1000));
  const path = new URL(request.url).pathname;
  const purpose = path.startsWith("/api/admin/") ? "admin" : "submit";
  const payload = canonicalPayload(ts, await sha256Hex(body), token);
  const sig = await hmacHex(secret, `v2\n${purpose}\n${request.method}\n${path}\n${payload}`);
  return {
    [proxyTsHeader]: ts,
    [proxyTokenHeader]: token,
    [proxyV2Header]: sig,
  };
}
