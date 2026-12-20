// Route administrator actions through the same-origin Vercel proxy.
// The proxy verifies Auth.js sessions and signs Worker requests.

import type { ArchiveInfoPatch } from "../archive/archive-info.ts";
import type { WorkerResponse } from "../contracts/types.ts";
import { httpFetch } from "./http.ts";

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
      // Keep non-JSON responses undefined.
    }
  }
  const base = { status: response.status, text, json };
  return response.ok ? { ok: true, ...base } : { ok: false, ...base };
}

/**
 * Send editable fields only; let the Worker merge existing info.json.
 */
export function updateInfo(
  folder: string,
  newInfo: Partial<ArchiveInfoPatch>,
  revision: string,
): Promise<WorkerResponse> {
  return post("/api/admin/update-info", JSON.stringify({ folder, newInfo, revision }), true);
}

/** Issue fields accepted by the authenticated submission proxy. */
export interface SubmitIssuePayload {
  title: string;
  labels: string[];
  body: string;
}

/**
 * Create a submission Issue through the authenticated same-origin
 * proxy.
 */
export function submitIssue(payload: SubmitIssuePayload): Promise<WorkerResponse> {
  return post("/api/submit-issue", JSON.stringify(payload), true);
}

/** Delete a submission only against the reviewed archive revision. */
export function deleteArchive(folder: string, revision: string): Promise<WorkerResponse> {
  return post("/api/admin/delete-archive", JSON.stringify({ folder, revision }), true);
}

/** Read current archive edit metadata with cancellation support. */
export function editState(folder: string, signal: AbortSignal) {
  return post(
    "/api/admin/update-info",
    JSON.stringify({ mode: "edit-state", folder }),
    true,
    undefined,
    signal,
  );
}

/** Send a replacement file against the reviewed archive revision. */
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
