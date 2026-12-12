// 管理员端点封装：走同源 Vercel 代理 /api/admin/*（T3.1 方案 B），
// 由代理校验 Auth.js 会话并以服务签名转发 CF Worker。

import { httpFetch } from '../../../../../src/lib/http.ts';
import type { ArchiveInfoPatch } from '../../../../../src/lib/archive-info.ts';
import type { WorkerResponse } from '../../../../../src/lib/types.ts';

async function post(path: string, body: BodyInit, isJson: boolean): Promise<WorkerResponse> {
  const response = await httpFetch(path, {
    method: 'POST',
    credentials: 'include',
    headers: isJson ? { 'Content-Type': 'application/json' } : undefined,
    body,
    timeoutMs: isJson ? 20_000 : 60_000,
  });
  const text = await response.text();
  let json: unknown;
  if (text && response.headers.get('content-type')?.includes('application/json')) {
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
export function updateInfo(folder: string, newInfo: ArchiveInfoPatch): Promise<WorkerResponse> {
  return post('/api/admin/update-info', JSON.stringify({ folder, newInfo }), true);
}

export interface SubmitIssuePayload {
  title: string;
  labels: string[];
  body: string;
}

/** 任意已登录用户：经同源 /api/submit-issue 代理创建投稿 Issue。 */
export function submitIssue(payload: SubmitIssuePayload): Promise<WorkerResponse> {
  return post('/api/submit-issue', JSON.stringify(payload), true);
}

export function deleteArchive(folder: string): Promise<WorkerResponse> {
  return post('/api/admin/delete-archive', JSON.stringify({ folder }), true);
}

export function replaceLitematic(file: File, folder: string): Promise<WorkerResponse> {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('folder', folder);
  return post('/api/admin/replace-litematic', fd, false);
}

export function updatePreview(file: File, folder: string): Promise<WorkerResponse> {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('folder', folder);
  return post('/api/admin/update-preview', fd, false);
}
