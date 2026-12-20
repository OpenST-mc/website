// Serve archive relays, downloads, Issues, health checks and Wiki
// submissions.
import { verifyUploadToken } from "../lib/crypto.js";
import {
  checkCSRF,
  getAuthToken,
  getCORSHeaders,
  hitRateBucket,
  isRateLimited,
} from "../lib/http.js";
import { MAX_ARCHIVE_BYTES } from "../lib/validation.js";

const MAX_TELEGRAM_DOWNLOAD_BYTES = 20 * 1024 * 1024;

async function readArchiveForm(request) {
  if (Number(request.headers.get("Content-Length")) > MAX_ARCHIVE_BYTES) return null;

  let bytes = 0;
  const body = request.body?.pipeThrough(
    new TransformStream({
      transform(chunk, controller) {
        bytes += chunk.byteLength;
        if (bytes > MAX_ARCHIVE_BYTES) {
          controller.error(new Error("Payload Too Large"));
          return;
        }
        controller.enqueue(chunk);
      },
    }),
  );

  try {
    const payload = await new Response(body).blob();
    return await new Response(payload, { headers: request.headers }).formData();
  } catch (error) {
    if (bytes > MAX_ARCHIVE_BYTES) return null;
    throw error;
  }
}

async function sendTelegramRequest(url, init) {
  try {
    const response = await fetch(url, init);
    if (!response.ok) return null;
    const data = await response.json();
    return data?.ok === true ? data.result : null;
  } catch {
    return null;
  }
}

function telegramRelayError(request) {
  return Response.json(
    { error: "Telegram Relay Failed" },
    { status: 502, headers: getCORSHeaders(request) },
  );
}

export async function handleArchiveUpload({ request, env, url, config }) {
  const uploader = await verifyUploadToken(request, env);
  if (!uploader) {
    return new Response("Unauthorized", { status: 401, headers: getCORSHeaders(request) });
  }

  const csrf = checkCSRF(request);
  if (csrf) return csrf;
  if (isRateLimited(request, "archive-upload") || hitRateBucket(`upload-user:${uploader.login}`)) {
    return new Response("Too Many Requests", { status: 429, headers: getCORSHeaders(request) });
  }

  const fd = await readArchiveForm(request);
  if (!fd) {
    return new Response("Payload Too Large", { status: 413, headers: getCORSHeaders(request) });
  }

  const zipFile = fd.get("zip");
  const previewFile = fd.get("preview");
  const rawName = fd.get("name");
  const name = typeof rawName === "string" ? rawName.slice(0, 100) : "";

  // Require an image preview and a ZIP archive.
  if (!previewFile || (previewFile.type && !previewFile.type.startsWith("image/"))) {
    return new Response("Invalid preview file", { status: 400, headers: getCORSHeaders(request) });
  }
  const zipName = ((zipFile && zipFile.name) || "").toLowerCase();
  const zipTypeOk =
    zipFile &&
    (zipFile.type === "application/zip" ||
      zipFile.type === "application/x-zip-compressed" ||
      zipName.endsWith(".zip"));
  if (!zipTypeOk) {
    return new Response("Invalid zip file", { status: 400, headers: getCORSHeaders(request) });
  }

  const photoFd = new FormData();
  photoFd.append("chat_id", config.chatId);
  photoFd.append("photo", previewFile);
  photoFd.append("caption", `新投稿：${name}`);

  const docFd = new FormData();
  docFd.append("chat_id", config.chatId);
  docFd.append("document", zipFile);

  // Send the preview and archive to Telegram concurrently.
  const [photo, document] = await Promise.all([
    sendTelegramRequest(`${config.tgApiBase}/sendPhoto`, { method: "POST", body: photoFd }),
    sendTelegramRequest(`${config.tgApiBase}/sendDocument`, { method: "POST", body: docFd }),
  ]);
  const fileId = document?.document?.file_id;
  if (!photo || !fileId) return telegramRelayError(request);

  const headers = getCORSHeaders(request);
  if (zipFile.size > MAX_TELEGRAM_DOWNLOAD_BYTES) {
    return Response.json({ success: true }, { headers });
  }

  const fileInfo = await sendTelegramRequest(
    `${config.tgApiBase}/getFile?file_id=${encodeURIComponent(fileId)}`,
  );
  if (!fileInfo?.file_id) return telegramRelayError(request);

  const downloadUrl = `${url.origin}/dl/${fileId}?fn=Archive_${encodeURIComponent(name)}.zip`;
  return Response.json({ success: true, filePath: fileInfo.file_id, downloadUrl }, { headers });
}

export async function handleDownload({ request, url, config }) {
  const fileId = url.pathname.replace("/dl/", "");
  const customFileName = url.searchParams.get("fn");

  const tgRes = await fetch(`${config.tgApiBase}/getFile?file_id=${fileId}`);
  if (!tgRes.ok) {
    return Response.json(
      { error: "Telegram unavailable" },
      { status: 502, headers: getCORSHeaders(request) },
    );
  }
  const tgInfo = await tgRes.json();

  if (!tgInfo.ok) {
    return new Response("Telegram 文件已失效或已被清理", {
      status: 410,
      headers: getCORSHeaders(request),
    });
  }

  const realPath = tgInfo.result.file_path;
  const fileResponse = await fetch(
    `https://api.telegram.org/file/bot${config.botToken}/${realPath}`,
  );

  const newHeaders = new Headers(fileResponse.headers);
  // Allow cross-origin access to public download relays.
  newHeaders.set("Access-Control-Allow-Origin", "*");
  newHeaders.set("Content-Type", "application/octet-stream");

  const finalName = customFileName || realPath.split("/").pop();
  if (finalName) {
    const safeName = encodeURIComponent(finalName);
    newHeaders.set("Content-Disposition", `attachment; filename*=UTF-8''${safeName}`);
  }

  return new Response(fileResponse.body, {
    status: fileResponse.status,
    headers: newHeaders,
  });
}

export async function handleSubmitIssue({ request, proxyToken }) {
  const csrf = checkCSRF(request);
  if (csrf) return csrf;
  if (isRateLimited(request, "submit-issue")) {
    return new Response("Too Many Requests", { status: 429, headers: getCORSHeaders(request) });
  }

  if (!proxyToken) {
    return new Response("Unauthorized", { status: 401, headers: getCORSHeaders(request) });
  }

  // Bound request bodies and individual field lengths.
  const contentLength = Number(request.headers.get("Content-Length") || 0);
  if (contentLength > 100 * 1024) {
    return new Response("Payload Too Large", { status: 413, headers: getCORSHeaders(request) });
  }

  const payload = await request.json();
  const title = String(payload.title || "").slice(0, 256);
  const body = String(payload.body || "").slice(0, 65536);

  if (!title) {
    return new Response("Missing title", { status: 400, headers: getCORSHeaders(request) });
  }

  // Allow only known labels to prevent arbitrary label creation.
  const labels = ["档案馆"];

  const issueRes = await fetch("https://api.github.com/repos/OpenST-mc/Submissions/issues", {
    method: "POST",
    headers: {
      Authorization: `token ${proxyToken}`,
      "User-Agent": "OpenST-Portal",
      Accept: "application/vnd.github.v3+json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ title: title, body: body, labels: labels }),
  });

  const issueData = await issueRes.json();
  if (!issueRes.ok) {
    return new Response(
      JSON.stringify({ success: false, error: "GitHub Error", detail: issueData }),
      {
        status: issueRes.status,
        headers: { ...getCORSHeaders(request), "Content-Type": "application/json" },
      },
    );
  }

  return new Response(
    JSON.stringify({
      success: true,
      issueNumber: issueData.number,
      html_url: issueData.html_url,
    }),
    {
      headers: { ...getCORSHeaders(request), "Content-Type": "application/json" },
    },
  );
}

const UPSTREAM_STATUS_TTL = 60_000;
const UPSTREAM_STATUS_TIMEOUT = 2_000;
let upstreamStatus = "Unknown";
let upstreamExpiresAt = 0;
let refreshingUpstream = false;

async function refreshUpstreamStatus() {
  try {
    const response = await fetch("https://www.cloudflarestatus.com/api/v2/status.json", {
      signal: globalThis.AbortSignal.timeout(UPSTREAM_STATUS_TIMEOUT),
    });
    const data = response.ok ? await response.json() : null;
    const description = data?.status?.description;
    upstreamStatus = typeof description === "string" ? description : "Unknown";
  } catch {
    upstreamStatus = "Unknown";
  } finally {
    upstreamExpiresAt = Date.now() + UPSTREAM_STATUS_TTL;
    refreshingUpstream = false;
  }
}

export function handleHealth({ request, ctx }) {
  const startTime = Date.now();
  const isFresh = startTime < upstreamExpiresAt;
  if (!isFresh && !refreshingUpstream) {
    refreshingUpstream = true;
    ctx.waitUntil(refreshUpstreamStatus());
  }

  return new Response(
    JSON.stringify({
      status: "Operational",
      region: request.cf?.colo || "Edge",
      latency: Date.now() - startTime,
      upstream: isFresh ? upstreamStatus : "Unknown",
      timestamp: startTime,
    }),
    {
      headers: {
        ...getCORSHeaders(request),
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    },
  );
}

export async function handleWikiSubmit({ request, url, config }) {
  if (isRateLimited(request, "wiki-submit")) {
    return new Response("Too Many Requests", { status: 429, headers: getCORSHeaders(request) });
  }

  const csrf = checkCSRF(request);
  if (csrf) return csrf;
  const token = getAuthToken(request);
  const identity =
    token &&
    (await fetch("https://api.github.com/user", {
      headers: { Authorization: `token ${token}`, "User-Agent": "OpenST-Portal" },
    }));
  const user = identity?.ok && (await identity.json()).login;
  if (typeof user !== "string" || !user)
    return new Response("Unauthorized", { status: 401, headers: getCORSHeaders(request) });
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data;")) {
    return new Response("Expected multipart upload", {
      status: 415,
      headers: getCORSHeaders(request),
    });
  }
  let fd;
  try {
    fd = await readArchiveForm(request);
  } catch {
    return new Response("Invalid multipart body", {
      status: 400,
      headers: getCORSHeaders(request),
    });
  }
  if (!fd) {
    return new Response("Payload Too Large", { status: 413, headers: getCORSHeaders(request) });
  }

  const zipFile = fd.get("file");
  const title = fd.get("title");
  const path = fd.get("path");
  const customBody = fd.get("body");
  if (
    !(zipFile instanceof File) ||
    !zipFile.size ||
    !/\.zip$/i.test(zipFile.name) ||
    typeof title !== "string" ||
    !title.trim() ||
    title.length > 256 ||
    typeof path !== "string" ||
    !path.trim() ||
    path.length > 512 ||
    (customBody !== null && (typeof customBody !== "string" || customBody.length > 64000))
  ) {
    return new Response("Invalid wiki submission", {
      status: 400,
      headers: getCORSHeaders(request),
    });
  }

  const docFd = new FormData();
  docFd.append("chat_id", config.chatId);
  docFd.append("document", zipFile);
  docFd.append("caption", `Wiki 待审核提交\n贡献者: @${user}\n路径: ${path}`);

  const document = await sendTelegramRequest(`${config.tgApiBase}/sendDocument`, {
    method: "POST",
    body: docFd,
  });
  const fileId = document?.document?.file_id;
  if (!fileId) return telegramRelayError(request);

  const wikiDownloadUrl =
    zipFile.size > MAX_TELEGRAM_DOWNLOAD_BYTES
      ? undefined
      : `${url.origin}/dl/${fileId}?fn=Wiki_Pending_${encodeURIComponent(title)}.zip`;
  const reviewResource = wikiDownloadUrl
    ? `[${customBody ? "点击下载提交包 (Zip)" : "Zip存档"}](${wikiDownloadUrl})`
    : "请在 Telegram 审核群下载存档。";
  const finalIssueBody = customBody
    ? `${customBody}\n\n---\n**审核资源**: ${reviewResource}`
    : `### Wiki 提交申请\n\n- **提交者**: @${user}\n- **资源包**: ${reviewResource}`;

  // Send Wiki labels in the JSON body as the API's expected string
  // array.
  const issueRes = await fetch(`https://api.github.com/repos/OpenST-mc/Submissions/issues`, {
    method: "POST",
    headers: {
      Authorization: `token ${token}`,
      "User-Agent": "OpenST-Portal",
      Accept: "application/vnd.github.v3+json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      title: title,
      body: finalIssueBody,
      labels: ["wiki"],
    }),
  });

  const issueData = await issueRes.json();
  if (!issueRes.ok) {
    return new Response(
      JSON.stringify({ success: false, error: "GitHub Error", detail: issueData }),
      {
        status: issueRes.status,
        headers: { ...getCORSHeaders(request), "Content-Type": "application/json" },
      },
    );
  }

  return new Response(
    JSON.stringify({
      success: true,
      issueNumber: issueData.number,
      downloadUrl: wikiDownloadUrl,
    }),
    { headers: { ...getCORSHeaders(request), "Content-Type": "application/json" } },
  );
}
