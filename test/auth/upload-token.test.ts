import { encode, type JWT } from "@auth/core/jwt";
import { describe, it, expect, beforeEach } from "vite-plus/test";

import handler from "../../api/upload-token.ts";
import { verifyUploadToken } from "../../src/lib/auth/proxy-sign.ts";

const authSecret = "test-auth-secret";
const workerSecret = "test-worker-secret";
const salt = "authjs.session-token";

async function tokenRequest(token: Partial<JWT> | null): Promise<Request> {
  const headers: Record<string, string> = {};
  if (token) {
    const jwt = await encode({ token, secret: authSecret, salt: salt });
    headers.cookie = `${salt}=${jwt}`;
  }
  return new Request("https://openstmc.com/api/upload-token", { method: "POST", headers });
}

beforeEach(() => {
  process.env.AUTH_SECRET = authSecret;
  process.env.WORKER_PROXY_SECRET = workerSecret;
});

describe("api/upload-token (投稿上传授权)", () => {
  it("issues a verifiable token for a logged-in session only", async () => {
    const res = await handler(
      await tokenRequest({ sub: "123", ghToken: "gho_user_token", login: "octocat" }),
    );
    expect(res.status).toBe(200);

    const data = (await res.json()) as { token: string; login: string };
    expect(data.login).toBe("octocat");
    expect(await verifyUploadToken(workerSecret, data.token, "octocat")).toBe(true);
    expect(await verifyUploadToken(workerSecret, data.token, "evil")).toBe(false);
    expect(await verifyUploadToken("wrong-secret", data.token, "octocat")).toBe(false);
  });

  it("falls back to sub when login is absent", async () => {
    const res = await handler(await tokenRequest({ sub: "user-42", ghToken: "gho_user_token" }));
    expect(res.status).toBe(200);
    const data = (await res.json()) as { token: string; login: string };
    expect(data.login).toBe("user-42");
    expect(await verifyUploadToken(workerSecret, data.token, "user-42")).toBe(true);
  });

  it("rejects anonymous / token-less sessions and non-POST methods", async () => {
    expect((await handler(await tokenRequest(null))).status).toBe(401);
    expect((await handler(await tokenRequest({ sub: "1" }))).status).toBe(401);
    const getRes = await handler(
      new Request("https://openstmc.com/api/upload-token", { method: "GET" }),
    );
    expect(getRes.status).toBe(405);
  });
});
