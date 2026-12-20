import { encode, type JWT } from "@auth/core/jwt";
import { describe, it, expect, beforeEach, vi } from "vite-plus/test";

import handler from "../../api/admin/[...action].ts";
import { proxyTokenHeader } from "../../src/lib/auth/proxy-sign.ts";

const authSecret = "test-auth-secret";
const workerSecret = "test-worker-secret";
const salt = "authjs.session-token";

async function adminRequest(token: Partial<JWT>): Promise<Request> {
  const jwt = await encode({ token, secret: authSecret, salt: salt });
  return new Request("https://openstmc.com/api/admin/update-info", {
    method: "POST",
    headers: {
      origin: "https://openstmc.com",
      cookie: `${salt}=${jwt}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ folder: "abc", newInfo: { name: "x" } }),
  });
}

beforeEach(() => {
  process.env.AUTH_SECRET = authSecret;
  process.env.WORKER_PROXY_SECRET = workerSecret;
  vi.unstubAllGlobals();
});

describe("api/admin proxy (方案 B)", () => {
  it("forwards an admin request to the Worker with a verifiable signature", async () => {
    let captured: { url: string; init: RequestInit } | null = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
        const requestUrl = url instanceof Request ? url.url : url.toString();
        if (requestUrl.includes("api.github.com"))
          return Response.json({ permissions: { push: true } });
        captured = { url: requestUrl, init: init ?? {} };
        return new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );

    const res = await handler(await adminRequest({ ghToken: "gho_user_token", isAdmin: true }));
    expect(res.status).toBe(200);
    expect(captured).not.toBeNull();
    expect(captured!.url).toBe("https://api.openstmc.com/api/admin/update-info");

    const headers = captured!.init.headers as Record<string, string>;
    expect(headers[proxyTokenHeader]).toBe("gho_user_token");
    const { verifyWorkerProxy } = await import(
      /* @vite-ignore */ `${process.cwd()}/workers/src/lib/crypto.js`
    );
    const valid = await verifyWorkerProxy(new Request(captured!.url, captured!.init), {
      WORKER_PROXY_SECRET: workerSecret,
    });
    expect(valid).toEqual({ token: "gho_user_token" });
  });

  it("rejects unauthenticated and non-admin requests without calling the Worker", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const res = await handler(await adminRequest({ ghToken: "gho_user_token", isAdmin: false }));
    expect(res.status).toBe(403);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects invalid actions and non-POST methods", async () => {
    const getRes = await handler(
      new Request("https://openstmc.com/api/admin/update-info", { method: "GET" }),
    );
    expect(getRes.status).toBe(405);

    const badAction = new Request("https://openstmc.com/api/admin/../evil", { method: "POST" });
    expect((await handler(badAction)).status).toBe(400);
  });
});

it("rechecks repository permission before signing for an existing admin session", async () => {
  const requests: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    requests.push(url);
    return Response.json({ permissions: { push: false } });
  });
  expect((await handler(await adminRequest({ ghToken: "fixture", isAdmin: true }))).status).toBe(
    403,
  );
  expect(requests).toEqual(["https://api.github.com/repos/OpenST-mc/website"]);
});
