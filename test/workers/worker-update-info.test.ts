import { encode } from "@auth/core/jwt";
// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import admin from "../../api/admin/[...action].ts";
import { proxyHeaders } from "../../src/lib/auth/proxy-sign.ts";
import { deleteArchive, editState, uploadAdminFile, updateInfo } from "../../src/lib/http/api.ts";

const { default: worker } = await import(
  /* @vite-ignore */ `${process.cwd()}/workers/src/index.js`
);
const env = { WORKER_PROXY_SECRET: "proxy" };
const revision = "a".repeat(40);
const initialHead = "b".repeat(40);
const uploadedTree = "c".repeat(40);
const item = {
  id: "sub-1",
  category: "items",
  aliases: ["shared+name"],
  folderPath: "items/shared+name",
};
const info = {
  name: "Original",
  author: "Alice",
  tags: [],
  description: "Notes",
  submitDate: "2026-01-01",
  id: "obsolete",
  folder: "obsolete",
  preview: "obsolete",
  filename: "obsolete",
};
const encoded = (value: unknown) =>
  Response.json({ content: Buffer.from(JSON.stringify(value)).toString("base64") });
type TreeEntry = { path: string; sha?: string; content?: string };
let entries: TreeEntry[];
let invalidFile: { name: string; contents: string } | undefined;
let head: string;
let currentInfo: typeof info;
let manifest: (typeof item)[];
let gitBlob: Buffer;
let conflict: boolean;
let indexedRelease: boolean;

beforeEach(async () => {
  entries = [];
  invalidFile = undefined;
  head = initialHead;
  currentInfo = info;
  manifest = [item];
  conflict = false;
  indexedRelease = true;
  const authSecret = "test-auth-secret";
  const salt = "authjs.session-token";
  const cookie = await encode({
    secret: authSecret,
    salt,
    token: { ghToken: "editor-token", isAdmin: true },
  });
  vi.stubEnv("AUTH_SECRET", authSecret);
  vi.stubEnv("WORKER_PROXY_SECRET", env.WORKER_PROXY_SECRET);
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (url.startsWith("/api/admin/")) {
      const headers = new Headers(init?.headers);
      headers.set("cookie", `${salt}=${cookie}`);
      headers.set("origin", "https://openstmc.com");
      return admin(new Request(`https://openstmc.com${url}`, { ...init, headers }));
    }
    if (url.startsWith("https://api.openstmc.com/api/admin/")) {
      const headers = new Headers(init?.headers);
      if (init?.body instanceof File) headers.set("content-length", String(init.body.size));
      return worker.fetch(new Request(url, { ...init, headers }), env);
    }
    if (url.endsWith("/user")) return Response.json({ login: "editor" });
    if (url.endsWith("/website")) return Response.json({ permissions: { push: true } });
    if (url.endsWith("/branches/main"))
      return Response.json({ commit: { sha: head, commit: { tree: { sha: "root" } } } });
    if (url.endsWith("/release.json"))
      return indexedRelease ? Response.json(manifest) : new Response(null, { status: 404 });
    if (url.endsWith("/index.json"))
      return Response.json([{ id: item.id, preview: `/content/${item.folderPath}/preview.jpg` }]);
    if (invalidFile && url.includes(`/${invalidFile.name}?`))
      return Response.json({ content: Buffer.from(invalidFile.contents).toString("base64") });
    if (url.includes("/.meta.json?")) return encoded({ id: item.id });
    if (url.includes("/info.json?")) return encoded(currentInfo);
    if (url.includes("/contents/items?ref=")) {
      const sha = url.endsWith("ref=next")
        ? uploadedTree
        : currentInfo === info
          ? revision
          : "d".repeat(40);
      return Response.json([{ path: item.folderPath, type: "dir", sha }]);
    }
    if (url.includes("/contents/"))
      return Response.json([
        { name: "preview.jpg", type: "file" },
        { name: "thumb.webp", type: "file" },
        { name: "old.litematic", type: "file" },
      ]);
    if (url.endsWith("/git/blobs")) {
      const payload = await new Response(init?.body).json();
      gitBlob = Buffer.from(payload.content, "base64");
      return Response.json({ sha: "blob" });
    }
    const rawBody = init?.body;
    if (typeof rawBody !== "string") throw new Error("Expected fetch body to be a string");
    const body = JSON.parse(rawBody);
    if (url.endsWith("/git/trees")) {
      entries = body.tree;
      return Response.json({ sha: "tree" });
    }
    if (url.endsWith("/git/commits")) {
      expect(body.parents).toEqual([head]);
      return Response.json({ sha: "next" });
    }
    if (url.endsWith("/refs/heads/main")) {
      expect(body.force).toBe(false);
      if (conflict) {
        head = "concurrent";
        return Response.json({}, { status: 422 });
      }
      head = body.sha;
      return Response.json({});
    }
    throw new Error(`Unexpected upstream ${url}`);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
async function call(newInfo: unknown, folder = "sub-1", rev: string | null = revision) {
  const url = "https://api.openstmc.com/api/admin/update-info";
  const body = new TextEncoder().encode(
    JSON.stringify({ folder, newInfo, revision: rev ?? undefined }),
  );
  const request = new Request(url, { method: "POST", body });
  const headers = await proxyHeaders(request, env.WORKER_PROXY_SECRET, body.buffer, "test-token");
  return worker.fetch(new Request(request, { headers }), env);
}
describe("worker archive edits", () => {
  it("opens a folder link via the existing update-info route with an immutable encoded preview", async () => {
    const res = await editState(item.aliases[0]!, new AbortController().signal);
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({
      id: item.id,
      folder: item.aliases[0],
      revision,
      name: info.name,
      preview: `https://raw.githubusercontent.com/OpenST-mc/archive/${initialHead}/items/shared%2Bname/preview.jpg`,
    });
  });
  it("opens by folder alias and saves by stable ID when the archive only has data/index.json", async () => {
    indexedRelease = false;
    const result = await editState(item.aliases[0]!, new AbortController().signal);
    expect(result.status).toBe(200);
    const state = result.json as { id: string; revision: string };
    expect(state.id).toBe(item.id);
    expect((await updateInfo(state.id, { name: "Updated" }, state.revision)).status).toBe(200);
    expect(JSON.parse(entries[0]!.content!).name).toBe("Updated");
  });
  it("saves on top of an unrelated archive commit", async () => {
    const state = await editState(item.id, new AbortController().signal);
    const { revision: opened } = state.json as { revision: string };
    head = "e".repeat(40);
    expect((await updateInfo(item.id, { name: "New" }, opened)).status).toBe(200);
    expect(head).toBe("next");
  });
  it("rejects an intervening info.json edit", async () => {
    const reopened = await editState(item.id, new AbortController().signal);
    currentInfo = { ...info, name: "Another editor" };
    head = "f".repeat(40);
    const stale = (reopened.json as { revision: string }).revision;
    expect((await updateInfo(item.id, { name: "Overwrite" }, stale)).status).toBe(409);
    expect(head).toBe("f".repeat(40));
    expect(entries).toEqual([]);
  });
  it("commits changed fields only and preserves submission metadata", async () => {
    const patch = { name: "New", submitDate: "altered", id: "ignored" };
    expect((await updateInfo(item.id, patch, revision)).status).toBe(200);
    expect(JSON.parse(entries[0]!.content!)).toEqual({
      name: "New",
      author: "Alice",
      tags: [],
      description: "Notes",
      submitDate: info.submitDate,
    });
    expect(head).toBe("next");
  });
  it("rejects malformed or empty patches without writing", async () => {
    expect((await call({ name: "   " })).status).toBe(400);
    expect((await call({ name: "x", author: 1 })).status).toBe(400);
    expect((await call({})).status).toBe(400);
    expect(entries).toEqual([]);
  });
  it("rejects stale or missing revisions, ref conflicts and ambiguous folder aliases", async () => {
    expect((await call({ name: "A" }, item.id, "old")).status).toBe(409);
    expect((await call({ name: "A" }, item.id, null)).status).toBe(409);
    manifest.push({ ...item, id: "sub-2", folderPath: "other/shared+name" });
    expect((await call({ name: "A" }, item.aliases[0])).status).toBe(409);
    expect(entries).toEqual([]);
    conflict = true;
    expect((await call({ name: "A" })).status).toBe(409);
    expect(head).toBe("concurrent");
  });
  it("replaces a large preview and removes obsolete images in the same tree", async () => {
    const bytes = new Uint8Array(5 * 1024 * 1024).fill(0x6a);
    const res = await uploadAdminFile(
      "update-preview",
      new File([bytes], "new.png"),
      item.id,
      revision,
    );
    expect(res.status).toBe(200);
    expect(gitBlob.equals(bytes)).toBe(true);
    expect(entries.map(({ path, sha }) => [path, sha])).toEqual([
      [`${item.folderPath}/preview.jpg`, null],
      [`${item.folderPath}/thumb.webp`, null],
      [`${item.folderPath}/preview.png`, "blob"],
    ]);
    expect(head).toBe("next");
    expect(res.json).toMatchObject({ revision: uploadedTree });
    expect((await updateInfo(item.id, { name: "After upload" }, uploadedTree)).status).toBe(200);
  });
  it("replaces an archive using a grant and uses the returned revision to delete it", async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const file = new File([bytes], "new.litematic");
    expect((await uploadAdminFile("replace-litematic", file, item.id, uploadedTree)).status).toBe(
      409,
    );
    expect(entries).toEqual([]);
    const result = await uploadAdminFile("replace-litematic", file, item.id, revision);
    expect(result.status).toBe(200);
    expect(gitBlob.equals(bytes)).toBe(true);
    expect(entries.map(({ path, sha }) => [path, sha])).toEqual([
      [`${item.folderPath}/old.litematic`, null],
      [`${item.folderPath}/new.litematic`, "blob"],
    ]);
    expect(result.json).toMatchObject({ revision: uploadedTree });
    expect((await deleteArchive(item.id, revision)).status).toBe(409);
    expect((await deleteArchive(item.id, uploadedTree)).status).toBe(200);
    expect(entries).toEqual([{ path: item.folderPath, mode: "040000", type: "tree", sha: null }]);
  });
  it("rejects multipart admin uploads even with a current proxy signature", async () => {
    const form = new FormData();
    form.set("file", new File(["bytes"], "new.png"));
    form.set("folder", item.id);
    form.set("revision", revision);
    const request = new Request("https://api.openstmc.com/api/admin/update-preview", {
      method: "POST",
      body: form,
    });
    const headers = await proxyHeaders(
      request,
      env.WORKER_PROXY_SECRET,
      await request.clone().arrayBuffer(),
      "editor",
    );
    for (const [name, value] of Object.entries(headers)) request.headers.set(name, value);
    const result = await worker.fetch(request, env);
    expect(result.status).toBe(403);
    await expect(result.json()).resolves.toEqual({ error: "Upload grant required" });
    expect(entries).toEqual([]);
  });
  it.each([
    ["info.json", '["bad"]'],
    ["info.json", '"bad"'],
    ["info.json", "null"],
    ["info.json", "{"],
    [".meta.json", "{"],
  ])("rejects invalid %s (%s) without writing a tree or advancing main", async (name, contents) => {
    invalidFile = { name, contents };
    const patch = { name: "Edit", author: "Bob", tags: [], description: "" };
    const result = await updateInfo(item.id, patch, revision);
    expect(result.status).toBe(502);
    expect(result.json).toEqual({ error: `Invalid ${name}: expected a JSON object` });
    expect(entries).toEqual([]);
    expect(head).toBe(initialHead);
  });
});
