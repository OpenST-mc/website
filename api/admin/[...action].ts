import { hasRepoPush } from '../../src/lib/admin-policy';
import { proxyHeaders, validateWrite } from '../../src/lib/proxy-sign';
import { readEdgeSession } from '../../src/lib/edge-session';

// 方案 B（ADR-005）：已认证管理员代理。
// 校验 Auth.js 会话 → 以服务签名转发到 CF Worker；GitHub token 仅在服务端流转。
export const config = { runtime: 'edge' as const };

const WORKER_BASE = 'https://api.openstmc.com';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'POST') return json(405, { error: 'Method Not Allowed' });

  const secret = process.env.WORKER_PROXY_SECRET;
  if (!secret) return json(500, { error: 'Proxy not configured' });

  const action = new URL(request.url).pathname.replace(/^\/api\/admin\//, '');
  const isFileUpload = action === 'update-preview' || action === 'replace-litematic';
  if (!isFileUpload && action !== 'update-info' && action !== 'delete-archive')
    return json(400, { error: 'Invalid action' });

  const rejected = validateWrite(request, isFileUpload ? 'multipart/form-data' : 'application/json');
  if (rejected) return rejected;

  const session = await readEdgeSession(request);
  if (!session?.isAdmin || !session.ghToken || !(await hasRepoPush(session.ghToken)))
    return json(403, { error: 'Forbidden' });

  const body = await request.arrayBuffer();
  const upstream = await fetch(`${WORKER_BASE}/api/admin/${action}`, {
    method: 'POST',
    headers: {
      'content-type': request.headers.get('content-type') ?? 'application/json',
      ...(await proxyHeaders(secret, body, session.ghToken)),
    },
    body,
  });

  const text = await upstream.text();
  return new Response(text, {
    status: upstream.status,
    headers: { 'content-type': upstream.headers.get('content-type') ?? 'application/json' },
  });
}
