import path from "node:path";
import { pathToFileURL } from "node:url";

import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { canonicalPayload, hmacHex, sha256Hex } from "../../src/lib/auth/proxy-sign.ts";

interface OpenSTWorker {
  fetch(
    request: Request,
    env: Record<string, unknown>,
    ctx?: { waitUntil(promise: Promise<unknown>): void },
  ): Promise<Response>;
}

const workerUrl = pathToFileURL(path.resolve(process.cwd(), "workers", "src", "index.js")).href;
const { default: worker } = (await import(/* @vite-ignore */ workerUrl)) as {
  default: OpenSTWorker;
};

function call(pathname: string, init: RequestInit = {}): Promise<Response> {
  return worker.fetch(new Request(`https://api.openstmc.com${pathname}`, init), {});
}

describe("worker routes", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("answers CORS preflight with allow-listed origin", async () => {
    const res = await call("/api/admin/update-info", {
      method: "OPTIONS",
      headers: { origin: "https://openstmc.com" },
    });
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://openstmc.com");
    expect(res.headers.get("Access-Control-Allow-Credentials")).toBe("true");
  });

  it("returns an anonymous session without a token", async () => {
    const res = await call("/api/session");
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ user: null, isAdmin: false });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("rejects admin writes without a token", async () => {
    const res = await call("/api/admin/update-info", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ folder: "测试机器", newInfo: {} }),
    });
    expect(res.status).toBe(401);
    await expect(res.text()).resolves.toBe("Missing Token");
  });

  it("rejects an invalid proxy signature header", async () => {
    const res = await call("/api/admin/update-info", {
      method: "POST",
      headers: { "x-openst-proxy-v2": "bad" },
    });
    expect(res.status).toBe(403);
    await expect(res.text()).resolves.toBe("Invalid proxy signature");
  });

  it.each(["/api/admin/update-info", "/api/submit-issue"])(
    "rejects a fresh obsolete proxy signature on %s before calling upstream",
    async (route) => {
      const secret = "test-proxy-secret";
      const token = "test-user-token";
      const ts = String(Math.floor(Date.now() / 1000));
      const body = JSON.stringify({
        folder: "sub-1",
        newInfo: { name: "Edit" },
        title: "Submission",
      });
      const hash = await sha256Hex(new TextEncoder().encode(body));
      const upstream = vi.fn(async () => Response.json({ number: 42 }));
      vi.stubGlobal("fetch", upstream);
      const response = await worker.fetch(
        new Request(`https://api.openstmc.com${route}`, {
          method: "POST",
          headers: {
            origin: "https://openstmc.com",
            "x-openst-proxy-gh-token": token,
            "x-openst-proxy-ts": ts,
            "x-openst-proxy-sig": await hmacHex(secret, canonicalPayload(ts, hash, token)),
          },
          body,
        }),
        { WORKER_PROXY_SECRET: secret },
      );
      expect(response.status).toBe(401);
      expect(upstream).not.toHaveBeenCalled();
    },
  );

  it("rejects direct Worker credentials on the site Issue route", async () => {
    const upstream = vi.fn(async () => Response.json({ number: 42 }));
    vi.stubGlobal("fetch", upstream);
    const response = await call("/api/submit-issue", {
      method: "POST",
      headers: {
        origin: "https://openstmc.com",
        cookie: "gh_token=old-cookie",
        authorization: "Bearer old-token",
      },
      body: JSON.stringify({ title: "Submission" }),
    });
    expect(response.status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("reports health locally and refreshes upstream status in the background after expiry", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    let completeRefresh!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => {
      completeRefresh = resolve;
    });
    const upstream = vi
      .fn()
      .mockReturnValueOnce(pending)
      .mockImplementation(async () => Response.json({}, { status: 503 }));
    vi.stubGlobal("fetch", upstream);
    const backgroundWork: Promise<unknown>[] = [];
    const probe = () =>
      worker.fetch(
        new Request("https://api.openstmc.com/health"),
        {},
        {
          waitUntil: (promise) => backgroundWork.push(promise),
        },
      );

    const firstProbe = probe();
    // Let the request reach its first asynchronous operation, without
    // completing the upstream response.
    const res = await Promise.race([
      firstProbe,
      new Promise<null>((resolve) => setImmediate(() => resolve(null))),
    ]);
    expect(res?.status).toBe(200);
    expect(res?.headers.get("Access-Control-Allow-Origin")).toBeTruthy();
    await expect(res?.json()).resolves.toMatchObject({
      status: "Operational",
      upstream: "Unknown",
    });
    await probe();
    completeRefresh(Response.json({ status: { description: "All Systems Operational" } }));
    await Promise.all(backgroundWork);
    await expect((await probe()).json()).resolves.toMatchObject({
      upstream: "All Systems Operational",
    });
    expect(upstream).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 60_001);
    await expect((await probe()).json()).resolves.toMatchObject({ upstream: "Unknown" });
    await Promise.all(backgroundWork);
    await expect((await probe()).json()).resolves.toMatchObject({ upstream: "Unknown" });
    expect(upstream).toHaveBeenCalledTimes(2);
  });

  it("returns a gateway error and CORS when the upstream metadata request fails", async () => {
    vi.stubGlobal("fetch", async () => new Response("Service unavailable", { status: 503 }));
    const res = await call("/dl/example", { headers: { origin: "https://openstmc.com" } });
    expect(res.status).toBe(502);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://openstmc.com");
    await expect(res.json()).resolves.toEqual({ error: "Telegram unavailable" });
  });

  it("returns the fallback text for unknown paths", async () => {
    const res = await call("/");
    expect(res.status).toBe(200);
    await expect(res.text()).resolves.toBe("OpenST Hub Online");
  });
});
