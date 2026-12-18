// @vitest-environment node
import { afterEach, expect, it, vi } from "vite-plus/test";

import { parseWorkerUpload } from "../src/lib/schema.ts";
import { ARCHIVE_UPLOAD_KEY, deriveWorkerKey } from "../src/lib/worker-keys.ts";
import { submitIssue } from "./fixtures/main-site/src/lib/api.ts";
import { signProxyRequest, signUploadToken } from "./fixtures/main-site/src/lib/proxy-sign.ts";

const { default: worker } = await import(
  /* @vite-ignore */ `${process.cwd()}/workers/src/index.js`
);
const secret = "test-secret";
const env = { WORKER_PROXY_SECRET: secret, BOT_TOKEN: "test-bot", CHAT_ID: "test-chat" };
const origin = "https://openstmc.com";
const api = "https://api.openstmc.com";

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each([
  ["new", 19],
  ["new", 21],
  ["legacy", 19],
  ["legacy", 21],
] as const)("provides the %s site review instructions for a %i MiB ZIP", async (site, size) => {
  let issueBody: string | undefined;
  let lookedUp = false;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (url === "/api/submit-issue") {
      const rawBody = init?.body;
      if (typeof rawBody !== "string") throw new Error("Expected fetch body to be a string");
      const body = new TextEncoder().encode(rawBody);
      const ts = String(Math.floor(Date.now() / 1000));
      const headers = {
        origin,
        "x-openst-proxy-gh-token": "editor",
        "x-openst-proxy-ts": ts,
        "x-openst-proxy-sig": await signProxyRequest(secret, ts, body, "editor"),
      };
      return worker.fetch(new Request(api + url, { ...init, headers }), env);
    }
    if (url.endsWith("/issues")) {
      const rawBody = init?.body;
      if (typeof rawBody !== "string") throw new Error("Expected fetch body to be a string");
      issueBody = JSON.parse(rawBody).body;
      return Response.json({ number: 42 });
    }
    if (url.includes("/getFile?")) {
      lookedUp = true;
      return Response.json({ ok: true, result: { file_id: "archive-id" } });
    }
    return Response.json({ ok: true, result: { document: { file_id: "archive-id" } } });
  });
  const key = site === "legacy" ? secret : await deriveWorkerKey(secret, ARCHIVE_UPLOAD_KEY);
  const { token } = await signUploadToken(key, "octocat");
  const headers = { origin, "x-openst-upload-token": token, "x-openst-upload-user": "octocat" };
  const form = new FormData();
  form.set("name", "Test");
  form.set("zip", new Blob([new Uint8Array(size * 1024 * 1024)]), "archive.zip");
  form.set("preview", new Blob(["preview"], { type: "image/png" }), "preview.png");
  const request = new Request(`${api}/api/archive-upload`, { method: "POST", headers, body: form });
  const response = await worker.fetch(request, env);
  expect(response.status).toBe(200);
  const raw = await response.json();
  expect(lookedUp).toBe(size === 19);
  const direct = `${api}/dl/archive-id?fn=Archive_Test.zip`;
  if (size === 19)
    expect(raw).toEqual({ success: true, filePath: "archive-id", downloadUrl: direct });
  else if (site === "new") expect(raw).toEqual({ success: true });
  if (site !== "legacy") return;

  // main requires a URL and always formats it as a direct link.
  const relay = parseWorkerUpload(raw);
  const url = relay?.downloadUrl ?? (relay?.filePath ? `${api}/dl/${relay.filePath}` : "");
  expect(url).not.toBe("");
  const body = `## 机器投递: Test

> [!IMPORTANT]
> **存档审核直连下载 (国内加速)**: [点击下载投稿全量包](${url})

Details`;
  expect((await submitIssue({ title: "Test", body, labels: ["档案馆"] })).status).toBe(200);
  expect(issueBody).toBe(
    size === 19
      ? body
      : "## 机器投递: Test\n\n> [!IMPORTANT]\n> **存档审核**: 请在 Telegram 审核群下载投稿全量包。\n\nDetails",
  );
});
