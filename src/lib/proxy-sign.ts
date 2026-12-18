// 方案 B（ADR-005）：Vercel 已认证代理 → CF Worker 的服务签名。
// 签名绑定用途、方法和路径，Worker 侧用共享密钥校验。
// 纯 WebCrypto 实现，Vercel Edge 与 CF Worker 通用。

import { ARCHIVE_UPLOAD_KEY, deriveWorkerKey } from "./worker-keys";

const encoder = new TextEncoder();

export const PROXY_TS_HEADER = "x-openst-proxy-ts";
export const PROXY_TOKEN_HEADER = "x-openst-proxy-gh-token";
export const PROXY_V2_HEADER = "x-openst-proxy-v2";

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function sha256Hex(data: ArrayBuffer | Uint8Array): Promise<string> {
  const bytes = data instanceof Uint8Array ? new Uint8Array(data) : new Uint8Array(data);
  const digest = await crypto.subtle.digest("SHA-256", bytes as unknown as BufferSource);
  return toHex(digest);
}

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

export function canonicalPayload(timestamp: string, bodyHashHex: string, ghToken: string): string {
  return `${timestamp}\n${bodyHashHex}\n${ghToken}`;
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// --- 投稿上传令牌：Vercel /api/upload-token 签发
// → Worker /api/archive-upload 校验 ---
// 浏览器 → Worker 直传（≤50MB，不经 Vercel 体积限制），令牌把「已登录」带给 Worker。
export const UPLOAD_TOKEN_TTL_SEC = 600;

/** 上传令牌签名载荷。域分隔前缀防止与代理签名跨用。 */
export function uploadTokenPayload(exp: string, login: string): string {
  return `upload\n${exp}\n${login}`;
}

/** 签发上传令牌：`<exp>.<hmac>`；exp 为 Unix 秒。 */
export async function signUploadToken(
  secret: string,
  login: string,
  nowMs: number = Date.now(),
): Promise<{ token: string; exp: number }> {
  const exp = Math.floor(nowMs / 1000) + UPLOAD_TOKEN_TTL_SEC;
  const key = await deriveWorkerKey(secret, ARCHIVE_UPLOAD_KEY);
  const signature = await hmacHex(key, uploadTokenPayload(String(exp), login));
  return { token: `${exp}.${signature}`, exp };
}

/** 校验上传令牌并检查有效期（供 Worker 复用，逻辑与 signUploadToken 对称）。 */
export async function verifyUploadToken(
  secret: string,
  token: string,
  login: string,
  nowMs: number = Date.now(),
  maxTtlSec: number = UPLOAD_TOKEN_TTL_SEC,
): Promise<boolean> {
  const dot = token.indexOf(".");
  if (dot <= 0) return false;
  const expStr = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  const exp = Number(expStr);
  if (!Number.isInteger(exp)) return false;
  const now = Math.floor(nowMs / 1000);
  if (exp < now || exp > now + maxTtlSec) return false;
  const key = await deriveWorkerKey(secret, ARCHIVE_UPLOAD_KEY);
  const expected = await hmacHex(key, uploadTokenPayload(expStr, login));
  return timingSafeEqualHex(expected, signature);
}

export function validateWrite(request: Request, mediaType: string): Response | null {
  if (request.headers.get("origin") !== new URL(request.url).origin)
    return new Response("Forbidden origin", { status: 403 });
  const type = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  return type === mediaType ? null : new Response("Unsupported Media Type", { status: 415 });
}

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
    [PROXY_TS_HEADER]: ts,
    [PROXY_TOKEN_HEADER]: token,
    [PROXY_V2_HEADER]: sig,
  };
}
