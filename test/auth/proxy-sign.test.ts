// @vitest-environment node
import { afterEach, it, expect, vi } from "vite-plus/test";

import {
  hmacHex,
  proxyHeaders,
  signUploadToken,
  uploadTokenTtlSec,
  uploadTokenPayload,
  validateWrite,
} from "../../src/lib/auth/proxy-sign.ts";

const { verifyWorkerProxy, verifyUploadToken: verifyWorkerUpload } = await import(
  /* @vite-ignore */ `${process.cwd()}/workers/src/lib/crypto.js`
);

const secret = "test-proxy-secret";
const tsMs = 1700000000_000;
const gh = "gho_dummy_token";
const body = new TextEncoder().encode('{"folder":"abc","name":"x"}');
const env = { WORKER_PROXY_SECRET: secret };

afterEach(() => vi.useRealTimers());

it("binds the site proxy signature to the intended method, route, body, timestamp and user token", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(tsMs);
  const url = "https://worker.test/api/admin/update-info";
  const headers = await proxyHeaders(new Request(url, { method: "POST" }), secret, body.buffer, gh);
  const request = (target: string, method = "POST") =>
    new Request(target, { method, body: body, headers });
  expect(await verifyWorkerProxy(request(url), env)).toEqual({ token: gh });
  expect(await verifyWorkerProxy(request(url, "PUT"), env)).toBeNull();
  expect(
    await verifyWorkerProxy(request("https://worker.test/api/admin/delete-archive"), env),
  ).toBeNull();
  expect(await verifyWorkerProxy(request("https://worker.test/api/submit-issue"), env)).toBeNull();
  const wrongUser = request(url);
  wrongUser.headers.set("x-openst-proxy-gh-token", "other-token");
  expect(await verifyWorkerProxy(wrongUser, env)).toBeNull();
  const wrongTime = request(url);
  wrongTime.headers.set("x-openst-proxy-ts", String(tsMs / 1000 + 1));
  expect(await verifyWorkerProxy(wrongTime, env)).toBeNull();
  const changedBody = new Request(url, { method: "POST", body: '{"folder":"other"}', headers });
  expect(await verifyWorkerProxy(changedBody, env)).toBeNull();
  expect(await verifyWorkerProxy(request(url), { WORKER_PROXY_SECRET: "wrong-secret" })).toBeNull();
  vi.setSystemTime(tsMs + 301_000);
  expect(await verifyWorkerProxy(request(url), env)).toBeNull();
});

it("accepts a site upload token only for its signed login during its lifetime", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(tsMs);
  const login = "octocat";
  const { token, exp } = await signUploadToken(secret, login);
  const upload = (value: string, user = login) =>
    new Request("https://worker.test/api/archive-upload", {
      headers: { "x-openst-upload-token": value, "x-openst-upload-user": user },
    });
  expect(exp - tsMs / 1000).toBe(uploadTokenTtlSec);
  expect(await verifyWorkerUpload(upload(token), env)).toEqual({ login });
  expect(await verifyWorkerUpload(upload(token, "other-user"), env)).toBeNull();
  expect(
    await verifyWorkerUpload(upload(token), { WORKER_PROXY_SECRET: "wrong-secret" }),
  ).toBeNull();
  expect(await verifyWorkerUpload(upload(`${exp}.${"0".repeat(64)}`), env)).toBeNull();
  expect(await verifyWorkerUpload(upload("no-dot-token"), env)).toBeNull();
  expect(await verifyWorkerUpload(upload(".deadbeef"), env)).toBeNull();
  vi.setSystemTime(tsMs - 1000);
  expect(await verifyWorkerUpload(upload(token), env)).toBeNull();
  vi.setSystemTime(exp * 1000);
  expect(await verifyWorkerUpload(upload(token), env)).toEqual({ login });
  vi.setSystemTime((exp + 1) * 1000);
  expect(await verifyWorkerUpload(upload(token), env)).toBeNull();
});

it("rejects a fresh obsolete upload token signed with the root secret", async () => {
  const login = "octocat";
  const exp = String(Math.floor(Date.now() / 1000) + 60);
  const sig = await hmacHex(secret, uploadTokenPayload(exp, login));
  const request = new Request("https://worker.test/api/archive-upload", {
    headers: { "x-openst-upload-token": `${exp}.${sig}`, "x-openst-upload-user": login },
  });
  expect(await verifyWorkerUpload(request, env)).toBeNull();
});

it("requires an exact origin and JSON media type for a cookie-authenticated write", async () => {
  const req = (origin: string, type: string) =>
    new Request("https://portal.test/api/submit-issue", {
      headers: { origin, "content-type": type },
    });
  expect(
    validateWrite(
      req("https://portal.test", "application/json; charset=utf-8"),
      "application/json",
    ),
  ).toBeNull();
  expect(
    validateWrite(req("https://other.test", "application/json"), "application/json")?.status,
  ).toBe(403);
  expect(validateWrite(req("https://portal.test", "text/plain"), "application/json")?.status).toBe(
    415,
  );
});
