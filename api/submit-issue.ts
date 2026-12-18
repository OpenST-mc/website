import { readEdgeSession } from "../src/lib/edge-session";
import { proxyHeaders, validateWrite } from "../src/lib/proxy-sign";

// 方案 B（ADR-005）：任意已登录用户的投稿 Issue 代理。
// 校验 Auth.js 会话 → 以服务签名 + 会话 ghToken 转发 Worker /api/submit-issue。
export const config = { runtime: "edge" as const };

const WORKER_BASE = "https://api.openstmc.com";

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== "POST") return json(405, { error: "Method Not Allowed" });

  const secret = process.env.WORKER_PROXY_SECRET;
  if (!secret) return json(500, { error: "Proxy not configured" });

  const rejected = validateWrite(request, "application/json");
  if (rejected) return rejected;

  const session = await readEdgeSession(request);
  if (!session?.ghToken) return json(401, { error: "Unauthorized" });

  const body = await request.arrayBuffer();
  const upstream = await fetch(`${WORKER_BASE}/api/submit-issue`, {
    method: "POST",
    headers: {
      "content-type": request.headers.get("content-type") ?? "application/json",
      ...(await proxyHeaders(request, secret, body, session.ghToken)),
    },
    body,
  });

  const text = await upstream.text();
  return new Response(text, {
    status: upstream.status,
    headers: { "content-type": upstream.headers.get("content-type") ?? "application/json" },
  });
}
