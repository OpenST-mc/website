// @vitest-environment node
import { pathToFileURL } from "node:url";

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const workerUrl = pathToFileURL(`${process.cwd()}/workers/src/index.js`).href;
const { default: worker } = (await import(/* @vite-ignore */ workerUrl)) as {
  default: { fetch(request: Request, env: Record<string, string>): Promise<Response> };
};
const origin = "https://openstmc.com";
let cached: Map<string, Response>;

beforeEach(() => {
  cached = new Map<string, Response>();
  vi.stubGlobal("caches", {
    default: {
      match: async (key: string) => cached.get(key)?.clone(),
      put: async (key: string, response: Response) => {
        cached.set(key, response.clone());
      },
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function upstreamFor(token: string, repoStatus: number, push: boolean) {
  const state = { repoStatus, push, permissionReads: 0 };
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    const url = input instanceof Request ? input.url : input.toString();
    if (url.includes("/login/oauth/")) return Response.json({ access_token: token });
    if (url.endsWith("/user"))
      return Response.json({ login: "octocat", avatar_url: "https://example.com/avatar.png" });
    if (url.includes("/repos/")) {
      state.permissionReads++;
      if (state.repoStatus !== 200)
        return new Response("GitHub unavailable", { status: state.repoStatus });
      return Response.json({ permissions: { push: state.push } });
    }
    throw new Error(`Unexpected upstream request: ${url}`);
  });
  return state;
}

function session(token: string): Promise<Response> {
  return worker.fetch(
    new Request("https://api.openstmc.com/api/session", {
      headers: { origin, authorization: `Bearer ${token}` },
    }),
    {},
  );
}

function exchange(): Promise<Response> {
  return worker.fetch(
    new Request("https://api.openstmc.com/api/exchange-token?code=fixture", {
      headers: { origin },
    }),
    { CLIENT_ID: "fixture-client", CLIENT_SECRET: "fixture-secret" },
  );
}

describe("repository permission verification cache", () => {
  it.each(["session", "OAuth"] as const)(
    "rechecks permissions after a transient repository failure during %s",
    async (entry) => {
      const token = `recover-${entry}`;
      const upstream = upstreamFor(token, 503, false);

      const initial = await (entry === "session" ? session(token) : exchange());
      expect(initial.status).toBe(200);
      await expect(initial.json()).resolves.toMatchObject({
        user: { login: "octocat" },
        isAdmin: false,
      });
      expect.soft(cached.size).toBe(0);

      upstream.repoStatus = 200;
      upstream.push = true;
      const recovered = await session(token);
      expect(recovered.status).toBe(200);
      await expect(recovered.json()).resolves.toMatchObject({
        user: { login: "octocat" },
        isAdmin: true,
      });
      expect(upstream.permissionReads).toBe(2);
      expect(cached.size).toBe(1);

      await expect((await session(token)).json()).resolves.toMatchObject({ isAdmin: true });
      expect(upstream.permissionReads).toBe(2);
    },
  );

  it.each(["session", "OAuth"] as const)(
    "caches an explicitly verified non-administrator result from %s",
    async (entry) => {
      const token = `verified-${entry}`;
      const upstream = upstreamFor(token, 200, false);

      const initial = await (entry === "session" ? session(token) : exchange());
      expect(initial.status).toBe(200);
      await expect(initial.json()).resolves.toMatchObject({
        user: { login: "octocat" },
        isAdmin: false,
      });
      expect(cached.size).toBe(1);
      expect(Array.from(cached.values())[0]?.headers.get("cache-control")).toBe(
        "public, max-age=600",
      );

      upstream.push = true;
      await expect((await session(token)).json()).resolves.toMatchObject({ isAdmin: false });
      expect(upstream.permissionReads).toBe(1);
    },
  );
});
