import { decodeBase64Utf8, encodeBase64Bytes } from "../lib/encoding.js";
import { resolveReleaseItem, resolveSession } from "../lib/github.js";
import { openAdminGrant } from "../lib/grant.js";
import { getCORSHeaders } from "../lib/http.js";
import { adminRevision, readLegacyAdminUpload } from "../lib/legacy.js";
import {
  MAX_ARCHIVE_BYTES,
  MAX_IMAGE_BYTES,
  isArchiveFileName,
  isSafeFolder,
  normalizeInfoPatch,
  previewSourceName,
} from "../lib/validation.js";

function parseArchiveObject(content) {
  try {
    const value = JSON.parse(decodeBase64Utf8(content));
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function isPreviewSource(name) {
  return name.toLowerCase().startsWith("preview") && previewSourceName(name) !== null;
}

function gitBody(stream, limit) {
  let size = 0;
  let remainder = new Uint8Array();
  const encoder = new TextEncoder();
  return stream.pipeThrough(
    new TransformStream({
      start(controller) {
        controller.enqueue(encoder.encode('{"encoding":"base64","content":"'));
      },
      transform(chunk, controller) {
        size += chunk.length;
        if (size > limit) throw new Error("Upload exceeds limit");
        const bytes = new Uint8Array(remainder.length + chunk.length);
        bytes.set(remainder);
        bytes.set(chunk, remainder.length);
        const end = bytes.length - (bytes.length % 3);
        controller.enqueue(encoder.encode(encodeBase64Bytes(bytes.subarray(0, end))));
        remainder = bytes.slice(end);
      },
      flush(controller) {
        controller.enqueue(encoder.encode(`${encodeBase64Bytes(remainder)}"}`));
      },
    }),
  );
}

export async function handleAdmin({ request, env, config, proxy }) {
  const action = new URL(request.url).pathname.split("/").pop();
  const headers = getCORSHeaders(request);
  const fail = (status, error) => Response.json({ error }, { status, headers });
  const conflict = () => fail(409, "稿件已变更，请刷新页面后重新编辑。");
  const fileAction = action === "update-preview" || action === "replace-litematic";
  const grant = fileAction && (await openAdminGrant(request, env, action));
  const token = grant ? grant.token : proxy?.token;
  if (!token) return new Response("Missing Token", { status: 401, headers });
  if (!(await resolveSession(token, config.ghRepo))?.isAdmin) return fail(403, "Forbidden");
  if (fileAction && !grant && !proxy?.legacy) return fail(403, "Upload grant required");
  let input;
  try {
    input = grant || (fileAction ? await readLegacyAdminUpload(request) : await request.json());
  } catch {
    return fail(400, "Invalid edit parameters");
  }
  if (!input || typeof input !== "object") return fail(400, "Invalid edit parameters");
  const { folder } = input;
  const editState = action === "update-info" && input.mode === "edit-state";
  if (!isSafeFolder(folder)) return fail(400, "Invalid archive ID");
  const ghHeaders = {
    Authorization: `token ${token}`,
    "User-Agent": "OpenST-Portal",
    "Content-Type": "application/json",
  };
  const gh = async (path, method = "GET", body) => {
    const response = await fetch(`https://api.github.com/repos/${config.archiveRepo}/${path}`, {
      method,
      headers: ghHeaders,
      body: body instanceof ReadableStream ? body : JSON.stringify(body),
      ...(body instanceof ReadableStream ? { duplex: "half" } : {}),
    });
    if (!response.ok)
      throw Object.assign(new Error("GitHub request failed"), { status: response.status });
    return response.json();
  };
  const { commit } = await gh("branches/main");
  const { entry, status } = await resolveReleaseItem(config.archiveRepo, commit.sha, folder);
  if (!entry) return fail(status, "Archive location is missing or ambiguous");
  const prefix = entry.folderPath;
  const encodedPath = prefix.split("/").map(encodeURIComponent).join("/");
  const dir = `contents/${encodedPath}`;
  // The directory entry's tree SHA covers only this submission.
  const parent = dir.slice(0, dir.lastIndexOf("/"));
  const folderRevision = async (sha) => {
    const siblings = await gh(`${parent}?ref=${sha}`);
    return siblings.find((file) => file.type === "dir" && file.path === prefix)?.sha;
  };
  const revision = await folderRevision(commit.sha);
  if (!revision) return conflict();
  const expected = grant ? grant.revision : adminRevision(input, proxy, revision);
  if (!editState && expected !== revision) return conflict();
  const ref = `?ref=${commit.sha}`;
  const meta = parseArchiveObject((await gh(`${dir}/.meta.json${ref}`)).content);
  if (!meta) return fail(502, "Invalid .meta.json: expected a JSON object");
  if (meta.id !== entry.id) return conflict();
  const tree = [];
  if (action === "update-info") {
    const file = await gh(`${dir}/info.json${ref}`);
    const info = parseArchiveObject(file.content);
    if (!info) return fail(502, "Invalid info.json: expected a JSON object");
    if (editState) {
      const files = (await gh(`${dir}${ref}`))
        .filter((file) => file.type === "file")
        .map((file) => file.name);
      const source =
        files.find((name) => name !== "preview.webp" && isPreviewSource(name)) ||
        files.find(isPreviewSource);
      const folderName = prefix.split("/").pop();
      return Response.json(
        {
          id: entry.id,
          folder: folderName,
          revision,
          name: info.name || folderName,
          author: info.author || "Unknown",
          tags: info.tags || [],
          description: info.description || "",
          filename: files.find(isArchiveFileName) || "",
          preview: source
            ? `https://raw.githubusercontent.com/${config.archiveRepo}/${commit.sha}/${encodedPath}/${encodeURIComponent(source)}`
            : "",
        },
        { headers },
      );
    }
    const patch = normalizeInfoPatch(input.newInfo);
    if (!patch) return fail(400, "Invalid info fields");
    for (const key of ["id", "folder", "preview", "filename"]) delete info[key];
    tree.push({
      path: `${prefix}/info.json`,
      mode: "100644",
      type: "blob",
      content: JSON.stringify({ ...info, ...patch }, null, 4),
    });
  } else if (action === "delete-archive") {
    tree.push({ path: prefix, mode: "040000", type: "tree", sha: null });
  } else if (fileAction) {
    const preview = action === "update-preview";
    const name = preview ? previewSourceName(input.name) : input.name;
    if (!name || (!preview && !isArchiveFileName(name))) return fail(400, "Invalid filename");
    const limit = preview ? MAX_IMAGE_BYTES : MAX_ARCHIVE_BYTES;
    const length = grant ? Number(request.headers.get("content-length")) : input.size;
    const body = grant ? request.body : input.body;
    if (!body || !Number.isSafeInteger(length) || length < 1 || length > limit)
      return fail(413, "Invalid file size");
    const files = await gh(`${dir}${ref}`);
    for (const file of files) {
      const obsolete = preview
        ? isPreviewSource(file.name) || file.name === "thumb.webp"
        : isArchiveFileName(file.name);
      if (file.type === "file" && file.name !== name && obsolete)
        tree.push({ path: `${prefix}/${file.name}`, mode: "100644", type: "blob", sha: null });
    }
    const blob = await gh("git/blobs", "POST", gitBody(body, limit));
    tree.push({ path: `${prefix}/${name}`, mode: "100644", type: "blob", sha: blob.sha });
  } else return fail(404, "Unknown action");
  const nextTree = await gh("git/trees", "POST", { base_tree: commit.commit.tree.sha, tree });
  const next = await gh("git/commits", "POST", {
    message: `${action}: ${entry.id}`,
    tree: nextTree.sha,
    parents: [commit.sha],
  });
  const nextRevision = action === "delete-archive" ? null : await folderRevision(next.sha);
  if (action !== "delete-archive" && !nextRevision)
    return fail(502, "Missing updated archive folder");
  try {
    await gh("git/refs/heads/main", "PATCH", { sha: next.sha, force: false });
  } catch (error) {
    if (
      error.status === 409 ||
      (error.status === 422 && (await gh("branches/main")).commit.sha !== commit.sha)
    )
      return conflict();
    throw error;
  }
  return Response.json({ success: true, revision: nextRevision }, { headers });
}
