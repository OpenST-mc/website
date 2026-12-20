import { pathToFileURL } from "node:url";

// @vitest-environment node
import { encode } from "@auth/core/jwt";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import admin from "../../api/admin/[...action].ts";
import submitIssue from "../../api/submit-issue.ts";

const workerUrl = pathToFileURL(`${process.cwd()}/workers/src/index.js`).href;
const { default: worker } = (await import(/* @vite-ignore */ workerUrl)) as {
  default: { fetch(request: Request, env: Record<string, string>): Promise<Response> };
};
const origin = "https://openstmc.com";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function proxyRequest(action: string): Promise<Request> {
  const secret = "upstream-test-auth-secret";
  const salt = "authjs.session-token";
  vi.stubEnv("AUTH_SECRET", secret);
  vi.stubEnv("WORKER_PROXY_SECRET", "upstream-test-worker-secret");
  const jwt = await encode({ secret, salt, token: { ghToken: "fixture", isAdmin: true } });
  return new Request(`${origin}/api/${action}`, {
    method: "POST",
    headers: { origin, cookie: `${salt}=${jwt}`, "content-type": "application/json" },
    body: JSON.stringify({ folder: "sub-1", title: "Submission" }),
  });
}

describe("authenticated proxy upstream failures", () => {
  it.each([
    ["administrator", "admin/update-info", admin],
    ["submission", "submit-issue", submitIssue],
  ])("preserves %s upstream error status, text and media type", async (_, action, handler) => {
    vi.stubGlobal("fetch", async (input: string | URL | Request) => {
      const url = input instanceof Request ? input.url : input.toString();
      if (url.startsWith("https://api.github.com/"))
        return Response.json({ permissions: { push: true } });
      return new Response("Temporarily unavailable", {
        status: 503,
        headers: { "content-type": "text/plain" },
      });
    });

    const response = await handler(await proxyRequest(action));
    expect(response.status).toBe(503);
    expect(response.headers.get("content-type")).toContain("text/plain");
    await expect(response.text()).resolves.toBe("Temporarily unavailable");
  });
});

function exchange(): Promise<Response> {
  return worker.fetch(
    new Request("https://api.openstmc.com/api/exchange-token?code=fixture", {
      headers: { origin },
    }),
    { CLIENT_ID: "fixture-client", CLIENT_SECRET: "fixture-secret" },
  );
}

describe("GitHub OAuth HTTP failures", () => {
  it("does not trust an access token in an unsuccessful token response", async () => {
    const upstream = vi.fn(async () =>
      Response.json({ access_token: "untrusted" }, { status: 503 }),
    );
    vi.stubGlobal("fetch", upstream);

    const response = await exchange();
    expect(response.status).toBe(502);
    expect(response.headers.has("set-cookie")).toBe(false);
    expect(upstream).toHaveBeenCalledTimes(1);
  });

  it("does not establish a session when the user profile is rejected", async () => {
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.includes("/login/oauth/")) return Response.json({ access_token: "fixture-token" });
      if (url.endsWith("/user"))
        return Response.json({ message: "Bad credentials" }, { status: 401 });
      return Response.json({ permissions: { push: true } });
    });

    const response = await exchange();
    expect(response.status).toBe(401);
    expect(response.headers.has("set-cookie")).toBe(false);
  });

  it("does not grant push permissions from an unsuccessful repository response", async () => {
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.includes("/login/oauth/")) return Response.json({ access_token: "fixture-token" });
      if (url.endsWith("/user"))
        return Response.json({ login: "octocat", avatar_url: "https://example.com/a.png" });
      return Response.json({ permissions: { push: true } }, { status: 403 });
    });

    const response = await exchange();
    const body: unknown = await response.json();
    expect(body).not.toMatchObject({ isAdmin: true });
  });
});

describe("Telegram download upstream failures", () => {
  it("does not download a success-shaped metadata payload from an HTTP error", async () => {
    const upstream = vi.fn(async (url: string) => {
      if (url.includes("/getFile?")) {
        return Response.json({ ok: true, result: { file_path: "archive.zip" } }, { status: 503 });
      }
      return new Response("archive bytes");
    });
    vi.stubGlobal("fetch", upstream);

    const response = await worker.fetch(new Request("https://api.openstmc.com/dl/archive-id"), {
      BOT_TOKEN: "fixture",
    });
    expect(response.status).toBe(502);
    expect(upstream).toHaveBeenCalledTimes(1);
  });

  it("preserves the unavailable-file result when Telegram explicitly rejects the file", async () => {
    vi.stubGlobal("fetch", async () =>
      Response.json({ ok: false, description: "file is unavailable" }),
    );
    const response = await worker.fetch(new Request("https://api.openstmc.com/dl/archive-id"), {
      BOT_TOKEN: "fixture",
    });
    expect(response.status).toBe(410);
  });
});
