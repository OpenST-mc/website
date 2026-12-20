// @vitest-environment node
import { pathToFileURL } from "node:url";

import { encode } from "@auth/core/jwt";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import issue from "../../api/submit-issue.ts";
import uploadToken from "../../api/upload-token.ts";
import { signUploadToken } from "../../src/lib/auth/proxy-sign.ts";

const workerUrl = pathToFileURL(`${process.cwd()}/workers/src/index.js`).href;
const { default: worker } = (await import(/* @vite-ignore */ workerUrl)) as {
  default: { fetch(request: Request, env: Record<string, string>): Promise<Response> };
};

const env = { WORKER_PROXY_SECRET: "test-secret", BOT_TOKEN: "test-bot", CHAT_ID: "test-chat" };
const origin = "https://openstmc.com";
const mib = 1024 * 1024;

async function upload(
  path: string,
  bytes: number,
  contentLength?: string,
  authorization = signUploadToken(env.WORKER_PROXY_SECRET, "octocat"),
): Promise<Response> {
  const { token } = await authorization;
  const headers = new Headers({ origin });
  if (path.includes("wiki")) {
    headers.set("authorization", "Bearer fixture");
  } else {
    headers.set("x-openst-upload-token", token);
    headers.set("x-openst-upload-user", "octocat");
  }
  if (contentLength) headers.set("content-length", contentLength);

  const form = new FormData();
  form.append("path", "machines");
  form.append("user", "Unverified form name");
  form.append("name", "Test archive");
  form.append("title", "Test wiki archive");
  form.append("preview", new Blob(["preview"], { type: "image/png" }), "preview.png");
  const field = path === "/api/archive-upload" ? "zip" : "file";
  form.append(field, new Blob([new Uint8Array(bytes)], { type: "application/zip" }), "archive.zip");
  const multipart = await new Response(form).blob();
  headers.set("content-type", multipart.type);
  const init = { method: "POST", headers, body: multipart.stream(), duplex: "half" };
  return worker.fetch(new Request(`https://api.openstmc.com${path}`, init), env);
}

function mockRelay(failure?: string) {
  const relay = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith("/user")) {
      expect(new Headers(init?.headers).get("authorization")).toBe("token fixture");
      return Response.json({ login: "octocat" });
    }
    if (url.startsWith("https://api.github.com/")) return Response.json({ number: 42 });
    const method = new URL(url).pathname.split("/").pop();
    const caption = init?.body instanceof FormData && init.body.get("caption");
    if (typeof caption === "string" && caption.startsWith("Wiki"))
      expect(caption).toContain("贡献者: @octocat");
    if (failure === "network" && method === "sendDocument")
      throw new TypeError("Telegram unreachable");
    if (failure === "invalid response" && method === "sendDocument")
      return new Response("bad gateway");
    if (method === failure) return Response.json({ ok: false });
    if (method === "getFile") return Response.json({ ok: true, result: { file_id: "archive-id" } });
    return Response.json({ ok: true, result: { document: { file_id: "archive-id" } } });
  });
  vi.stubGlobal("fetch", relay);
  return relay;
}

describe("Worker archive uploads", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("accepts the site-issued upload token and the signed Issue proxy request", async () => {
    const authSecret = "test-auth-secret";
    const salt = "authjs.session-token";
    const cookie = await encode({
      secret: authSecret,
      salt,
      token: { ghToken: "submitter", login: "octocat" },
    });
    vi.stubEnv("AUTH_SECRET", authSecret);
    vi.stubEnv("WORKER_PROXY_SECRET", env.WORKER_PROXY_SECRET);
    const headers = { cookie: `${salt}=${cookie}`, origin, "content-type": "application/json" };
    const relay = mockRelay();
    relay.mockImplementationOnce((url, init) => worker.fetch(new Request(url, init), env));
    expect(
      (
        await issue(
          new Request(`${origin}/api/submit-issue`, {
            method: "POST",
            headers,
            body: JSON.stringify({ title: "Test archive", body: "Archive issue", labels: [] }),
          }),
        )
      ).status,
    ).toBe(200);
    const auth = await uploadToken(
      new Request(`${origin}/api/upload-token`, { method: "POST", headers }),
    );
    expect(auth.status).toBe(200);
    const relayResult = await upload("/api/archive-upload", 1, undefined, auth.json());
    expect(relayResult.status).toBe(200);
    await expect(relayResult.json()).resolves.toMatchObject({
      downloadUrl: "https://api.openstmc.com/dl/archive-id?fn=Archive_Test%20archive.zip",
    });
  });

  it.each([
    ["/api/archive-upload", undefined],
    ["/api/wiki/submit-archive", "1"],
  ])(
    "rejects an oversized multipart body at %s without trusting Content-Length %s",
    async (path, contentLength) => {
      const relay = mockRelay();
      const response = await upload(path, 50 * mib, contentLength);
      expect({
        status: response.status,
        upstreamRequests: relay.mock.calls.filter(([url]) => !url.endsWith("/user")).length,
      }).toEqual({
        status: 413,
        upstreamRequests: 0,
      });
      expect(response.headers.get("access-control-allow-origin")).toBe(origin);
    },
  );

  it.each(["/api/archive-upload", "/api/wiki/submit-archive"])(
    "accepts a zip over 20MB at %s without a download link",
    async (path) => {
      const relay = mockRelay();
      const response = await upload(path, 20 * mib + 1);
      expect(response.status).toBe(200);
      const expected =
        path === "/api/archive-upload" ? { success: true } : { success: true, issueNumber: 42 };
      await expect(response.json()).resolves.toEqual(expected);
      expect(relay.mock.calls.map(([url]) => url)).not.toEqual(
        expect.arrayContaining([expect.stringContaining("/getFile")]),
      );
      if (path === "/api/wiki/submit-archive") {
        const body = relay.mock.calls.find(([url]) => url.endsWith("/issues"))?.[1]?.body;
        if (typeof body !== "string") throw new Error("Expected a Wiki issue JSON body");
        expect(JSON.parse(body)).toMatchObject({
          body: expect.stringContaining("请在 Telegram 审核群下载存档。"),
          labels: ["wiki"],
        });
      }
    },
  );

  it.each(["sendPhoto", "sendDocument", "getFile", "network", "invalid response"])(
    "returns a CORS error when the Telegram relay fails: %s",
    async (failure) => {
      mockRelay(failure);
      const response = await upload("/api/archive-upload", 1);
      expect(response.status).toBe(502);
      expect(response.headers.get("access-control-allow-origin")).toBe(origin);
      await expect(response.json()).resolves.toEqual({ error: "Telegram Relay Failed" });
    },
  );
});
