import { readEdgeSession } from '../src/lib/auth/edge-session';
import { signUploadToken } from '../src/lib/auth/proxy-sign';

// ADR-005 extension: authorize direct submission uploads.
// Send uploads up to 50 MB directly to the Worker, bypassing Edge
// limits.
// Issue short-lived HMAC tokens after authentication; the Worker
// verifies them before storing temporary submission files in R2.
/** Run this endpoint on the Vercel Edge runtime. */
export const config = { runtime: 'edge' as const };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

/** Authenticate and validate the request before forwarding it. */
export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'POST') return json(405, { error: 'Method Not Allowed' });

  const secret = process.env.WORKER_PROXY_SECRET;
  if (!secret) return json(500, { error: 'Proxy not configured' });

  const session = await readEdgeSession(request);
  if (!session?.ghToken) return json(401, { error: 'Unauthorized' });

  const rawLogin = session.login;
  const login =
    typeof rawLogin === 'string' && rawLogin.length > 0 && rawLogin.length <= 100
      ? rawLogin
      : typeof session.sub === 'string'
        ? session.sub
        : '';
  if (!login) return json(401, { error: 'Unauthorized' });

  const { token } = await signUploadToken(secret, login);
  return json(200, { token, login });
}
