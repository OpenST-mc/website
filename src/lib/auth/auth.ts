import { parseSession } from "../contracts/schema.ts";
import type { Session } from "../contracts/types.ts";
import { notify } from "../feedback/notify.ts";
// Read non-sensitive Auth.js data; session cookies remain HttpOnly.
import { fetchJson, HttpError } from "../http/http.ts";

/** Read and validate the current non-sensitive session data. */
export async function getSession(): Promise<Session | null> {
  const { data, response } = await fetchJson<unknown>("/api/auth/session", {
    credentials: "include",
    timeoutMs: 8000,
  });
  if (!response.ok) return null;
  return parseSession(data);
}

/** Read the Auth.js CSRF token before session mutations. */
export async function getCsrfToken(): Promise<string> {
  const { data } = await fetchJson<{ csrfToken?: unknown }>("/api/auth/csrf", {
    credentials: "include",
    timeoutMs: 8000,
  });
  return typeof data?.csrfToken === "string" ? data.csrfToken : "";
}

function hasControlChars(v: string): boolean {
  for (let i = 0; i < v.length; i += 1) {
    if (v.charCodeAt(i) <= 0x1f) return true;
  }
  return false;
}

// Prevent open redirects by accepting only relative site paths.
// Reject absolute URLs, protocol-relative URLs,
// backslash variants and control characters.
/** Allow only relative site paths as authentication callbacks. */
export function sanitizeCallbackUrl(url: unknown): string {
  if (typeof url !== "string" || url.length === 0) return "/";
  if (!url.startsWith("/")) return "/";
  if (url.startsWith("//") || url.startsWith("/\\")) return "/";
  if (hasControlChars(url)) return "/";
  return url;
}

// Accept only HTTP(S) Auth.js JSON redirects
// to prevent javascript: or data: injection.
/** Validate HTTP(S) authentication redirects against a base URL. */
export function parseAuthRedirect(raw: unknown, base: string): string | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const url = (raw as { url?: unknown }).url;
  if (typeof url !== "string" || url.length === 0) return null;
  try {
    const parsed = new URL(url, base);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return parsed.href;
  } catch {
    return null;
  }
}

// Use Auth.js JSON mode: form-action 'self' blocks OAuth form POST
// redirects to GitHub, so navigate with JavaScript after validation.
async function postAuthAction(action: string, fields: Record<string, string>): Promise<void> {
  const { data } = await fetchJson(action, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/x-www-form-urlencoded", "x-auth-return-redirect": "1" },
    body: new URLSearchParams(fields).toString(),
    timeoutMs: 10_000,
  });
  const target = parseAuthRedirect(data, window.location.origin);
  if (!target)
    throw new HttpError("认证跳转响应异常", { code: "invalid-json", url: action, status: 200 });
  window.location.assign(target);
}

/** Start OAuth through Auth.js JSON mode and a validated redirect. */
export async function signIn(provider = "github", callbackUrl = "/"): Promise<void> {
  try {
    const csrfToken = await getCsrfToken();
    await postAuthAction(`/api/auth/signin/${provider}`, {
      csrfToken,
      callbackUrl: sanitizeCallbackUrl(callbackUrl),
    });
  } catch (error) {
    console.error("登录失败:", error);
    notify("error", "登录失败，请检查网络后重试");
  }
}

/** End the session through Auth.js JSON mode and a safe callback. */
export async function signOut(callbackUrl = "/"): Promise<void> {
  try {
    const csrfToken = await getCsrfToken();
    await postAuthAction("/api/auth/signout", {
      csrfToken,
      callbackUrl: sanitizeCallbackUrl(callbackUrl),
    });
  } catch (error) {
    console.error("登出失败:", error);
    notify("error", "登出失败，请检查网络后重试");
  }
}
