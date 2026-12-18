import { encode } from '@auth/core/jwt';
import { hasRepoPush } from '../../src/lib/admin-policy';
import { proxyHeaders, validateWrite } from '../../src/lib/proxy-sign';
import { readEdgeSession } from '../../src/lib/edge-session';
import { adminGrantSalt, adminUploadKey, deriveWorkerKey } from '../../src/lib/worker-keys';

// ADR-005: authenticated administrator proxy.
// Verify the Auth.js session before signing for the Worker. Keep
// GitHub tokens on the server.
/** Run this endpoint on the Vercel Edge runtime. */
export const config = { runtime: 'edge' as const };

const workerBase = 'https://api.openstmc.com';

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

  const action = new URL(request.url).pathname.replace(/^\/api\/admin\//, '');
  if (!['update-info', 'delete-archive', 'upload-grant'].includes(action))
    return json(400, { error: 'Invalid action' });

  const rejected = validateWrite(request, 'application/json');
  if (rejected) return rejected;

  const session = await readEdgeSession(request);
  if (!session?.isAdmin || !session.ghToken || !(await hasRepoPush(session.ghToken)))
    return json(403, { error: 'Forbidden' });

  if (action === 'upload-grant') {
    const input = await request.json();
    if (
      !['update-preview', 'replace-litematic'].includes(input.action) ||
      !/^sub-\d+(?:-\d+)?$/.test(input.folder) ||
      !/^[0-9a-f]{40}$/.test(input.revision) ||
      typeof input.name !== 'string' ||
      input.name.length > 200
    )
      return json(400, { error: 'Invalid grant parameters' });
    const { action: target, folder, revision, name } = input;
    const grant = await encode({
      secret: await deriveWorkerKey(secret, adminUploadKey),
      salt: adminGrantSalt,
      maxAge: 300,
      token: { action: target, folder, revision, name, token: session.ghToken },
    });
    return json(200, { grant });
  }
  const body = await request.arrayBuffer();
  const upstream = await fetch(`${workerBase}/api/admin/${action}`, {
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
