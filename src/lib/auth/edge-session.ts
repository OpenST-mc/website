import { decode, type JWT } from "@auth/core/jwt";

// Decode session JWTs on Edge for the administrator and Issue
// proxies.
/** Server-only JWT claims used for authenticated proxy requests. */
export interface SessionToken extends JWT {
  ghToken?: string;
  isAdmin?: boolean;
}

const sessionCookies = ["__Secure-authjs.session-token", "authjs.session-token"];

function readCookie(header: string, name: string): string | null {
  for (const part of header.split(/;\s*/)) {
    const eq = part.indexOf("=");
    if (eq > 0 && part.slice(0, eq) === name) return decodeURIComponent(part.slice(eq + 1));
  }
  return null;
}

/** Decode the HttpOnly Auth.js session for an Edge request. */
export async function readEdgeSession(request: Request): Promise<SessionToken | null> {
  const secret = process.env.AUTH_SECRET;
  if (!secret) return null;
  const header = request.headers.get("cookie") ?? "";
  for (const name of sessionCookies) {
    const raw = readCookie(header, name);
    if (!raw) continue;
    const token = (await decode({ token: raw, secret, salt: name })) as SessionToken | null;
    if (token) return token;
  }
  return null;
}
