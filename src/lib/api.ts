// 管理员端点封装：走同源 Vercel 代理 /api/admin/*（T3.1 方案 B），
// 由代理校验 Auth.js 会话并以服务签名转发 CF Worker。

import type { ArchiveInfoPatch } from "./archive-info.ts";
import { httpFetch } from "./http.ts";
import type { WorkerResponse } from "./types.ts";

async function post(
  path: string,
  body: BodyInit,
  isJson: boolean,
  grant?: string,
  signal?: AbortSignal,
): Promise<WorkerResponse> {
  const response = await httpFetch(path, {
    method: "POST",
    signal,
    credentials: grant ? "omit" : "include",
    headers: isJson
      ? { "Content-Type": "application/json" }
      : grant
        ? { Authorization: `Upload ${grant}` }
        : undefined,
    body,
    timeoutMs: isJson ? 20_000 : 60_000,
  });
  const text = await response.text();
  let json: unknown;
  if (text && response.headers.get("content-type")?.includes("application/json")) {
    try {
      json = JSON.parse(text) as unknown;
    } catch {
      /* 非 JSON 保持 undefined */
    }
  }
  const base = { status: response.status, text, json };
  return response.ok ? { ok: true, ...base } : { ok: false, ...base };
}

/** 只提交人工维护字段；Worker 读取现有 info.json 后按字段合并。 */
export function updateInfo(
  folder: string,
  newInfo: Partial<ArchiveInfoPatch>,
  revision: string,
): Promise<WorkerResponse> {
  return post("/api/admin/update-info", JSON.stringify({ folder, newInfo, revision }), true);
}

export interface SubmitIssuePayload {
  title: string;
  labels: string[];
  body: string;
}

/** 任意已登录用户：经同源 /api/submit-issue 代理创建投稿 Issue。 */
export function submitIssue(payload: SubmitIssuePayload): Promise<WorkerResponse> {
  return post("/api/submit-issue", JSON.stringify(payload), true);
}

export function deleteArchive(folder: string, revision: string): Promise<WorkerResponse> {
  return post("/api/admin/delete-archive", JSON.stringify({ folder, revision }), true);
}

export function editState(folder: string, signal: AbortSignal) {
  return post(
    "/api/admin/update-info",
    JSON.stringify({ mode: "edit-state", folder }),
    true,
    undefined,
    signal,
  );
}

export async function uploadAdminFile(
  action: "update-preview" | "replace-litematic",
  file: File,
  folder: string,
  revision: string,
) {
  const result = await post(
    "/api/admin/upload-grant",
    JSON.stringify({ action, folder, revision, name: file.name }),
    true,
  );
  if (!result.ok) return result;
  const { grant } = result.json as { grant: string };
  return post(`https://api.openstmc.com/api/admin/${action}`, file, false, grant);
}
