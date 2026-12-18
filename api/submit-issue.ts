import { proxyHeaders, validateWrite } from '../src/lib/proxy-sign';
import { readEdgeSession } from '../src/lib/edge-session';

// ADR-005: submission Issue proxy for authenticated users.
// Verify Auth.js, then sign the Worker request with the session
// token.
/** Run this endpoint on the Vercel Edge runtime. */
export const config = { runtime: 'edge' as const };

const workerBase = 'https://api.openstmc.com';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

/** Authenticate and validate the request before forwarding it. */
export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'POST') return json(405, { error: 'Method Not Allowed' });

  const secret = process.env.WORKER_PROXY_SECRET;
  if (!secret) return json(500, { error: 'Proxy not configured' });

  const rejected = validateWrite(request, 'application/json');
  if (rejected) return rejected;

  const session = await readEdgeSession(request);
  if (!session?.ghToken) return json(401, { error: 'Unauthorized' });

  const body = await request.arrayBuffer();
  const upstream = await fetch(`${workerBase}/api/submit-issue`, {
    method: 'POST',
    headers: {
      'content-type': request.headers.get('content-type') ?? 'application/json',
      ...(await proxyHeaders(request, secret, body, session.ghToken)),
    },
    body,
  });

  const text = await upstream.text();
  return new Response(text, {
    status: upstream.status,
    headers: { 'content-type': upstream.headers.get('content-type') ?? 'application/json' },
  });
}
