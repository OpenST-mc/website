// @vitest-environment node
import JSZip from "jszip";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { proxyHeaders, signUploadToken } from "../../src/lib/auth/proxy-sign.ts";
import { submitIssue } from "../../src/lib/http/api.ts";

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

it.each([19, 21])(
  "relays a %i MiB ZIP to Telegram and forwards the site review instructions as sent",
  async (size) => {
    let issueBody: string | undefined;
    let lookedUp = false;
    let relayedArchive: FormDataEntryValue | null = null;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url === "/api/submit-issue") {
        const rawBody = init?.body;
        if (typeof rawBody !== "string") throw new Error("Expected fetch body to be a string");
        const body = new TextEncoder().encode(rawBody);
        const request = new Request(api + url, init);
        const headers = await proxyHeaders(request, secret, body.buffer, "editor");
        for (const [name, value] of Object.entries(headers)) request.headers.set(name, value);
        return worker.fetch(request, env);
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
      if (url.endsWith("/sendDocument") && init?.body instanceof FormData) {
        expect(init.body.get("chat_id")).toBe("test-chat");
        relayedArchive = init.body.get("document");
      }
      return Response.json({ ok: true, result: { document: { file_id: "archive-id" } } });
    });
    const { token } = await signUploadToken(secret, "octocat");
    const headers = { origin, "x-openst-upload-token": token, "x-openst-upload-user": "octocat" };
    const archive = new JSZip();
    archive.file("test.litematic", new Uint8Array(size * 1024 * 1024));
    const zip = await archive.generateAsync({ type: "blob" });
    const form = new FormData();
    form.set("name", "Test");
    form.set("zip", zip, "archive.zip");
    form.set("preview", new Blob(["preview"], { type: "image/png" }), "preview.png");
    const request = new Request(`${api}/api/archive-upload`, {
      method: "POST",
      headers,
      body: form,
    });
    const response = await worker.fetch(request, env);
    expect(response.status).toBe(200);
    expect(relayedArchive).toMatchObject({ name: "archive.zip", size: zip.size });
    expect(lookedUp).toBe(size === 19);
    const direct = `${api}/dl/archive-id?fn=Archive_Test.zip`;
    await expect(response.json()).resolves.toEqual(
      size === 19
        ? { success: true, filePath: "archive-id", downloadUrl: direct }
        : { success: true },
    );
    const instructions =
      size === 19
        ? `**存档审核直连下载 (国内加速)**: [点击下载投稿全量包](${direct})`
        : "**存档审核**: 请在 Telegram 审核群下载投稿全量包。";
    const body = `## 机器投递: Test\n\n> [!IMPORTANT]\n> ${instructions}\n\nDetails`;
    expect((await submitIssue({ title: "Test", body, labels: ["档案馆"] })).status).toBe(200);
    expect(issueBody).toBe(body);
  },
);
