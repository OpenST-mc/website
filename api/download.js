import crypto from "node:crypto";

// Count downloads before redirecting to the archive.
// GET /api/download accepts a stable sub_id or submission folder
// name.
// Download counters use Upstash Redis.
// （UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN）；
// Missing Redis configuration must not prevent downloads.
import { Redis } from "@upstash/redis";

import { archiveRevision, lookupItem, stableId } from "../data/function-index.js";
const RAW_BASE = "https://raw.githubusercontent.com/OpenST-mc/archive/" + archiveRevision;
const PROXY_BASE =
  "https://cdn.openstmc.com/https:/raw.githubusercontent.com/OpenST-mc/archive/" + archiveRevision;

let redisClient = null;

// Create Redis lazily; return null when credentials are absent.
function getRedis() {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  if (!redisClient) {
    redisClient = new Redis({ url, token });
  }
  return redisClient;
}

function badRequest(res, message) {
  res.statusCode = 400;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify({ error: message }));
}

// Reject slashes, backslashes and control characters in archive IDs.
function hasUnsafeIdChar(id) {
  for (let i = 0; i < id.length; i += 1) {
    const code = id.charCodeAt(i);
    if (code === 0x2f || code === 0x5c || code <= 0x1f) return true;
  }
  return false;
}

// Validate archive IDs to prevent path and Redis key injection.
function sanitizeId(id) {
  return typeof id === "string" && id.length > 0 && id.length <= 200 && !hasUnsafeIdChar(id)
    ? id
    : null;
}

export default async function handler(req, res) {
  const rawId = req.query.id;
  const id = sanitizeId(rawId);
  if (!id) return badRequest(res, "Invalid id");

  const item = lookupItem(id);
  if (!item || !item.filename) {
    res.statusCode = 404;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return res.end(JSON.stringify({ error: "Archive not found" }));
  }

  // Content lives under category/id/file; downloads use
  // OpenST-mc/archive.
  const repoPath = [item.folderPath, item.filename]
    .map((part) => String(part).split("/").map(encodeURIComponent).join("/"))
    .join("/");
  const target = `${PROXY_BASE}/${repoPath}`;
  const rawTarget = `${RAW_BASE}/${repoPath}`;

  // Skip unavailable Redis counters without blocking the download.
  const redis = getRedis();
  if (redis && req.method === "GET") {
    try {
      const counterKey = `dl:${stableId(id)}`;
      const forwarded = req.headers["x-forwarded-for"] || "";
      const ip = String(forwarded).split(",")[0].trim() || "unknown";
      const ipHash = crypto.createHash("sha256").update(ip).digest("hex").slice(0, 24);

      // Count each IP once per submission during a 24-hour window.
      const dedupKey = `dl:ip:${counterKey}:${ipHash}`;
      await redis.eval(
        `if redis.call('SET', KEYS[1], '1', 'NX', 'EX', 86400) then
           local count = redis.call('INCR', KEYS[2])
           redis.call('INCR', KEYS[3])
           return count
         end
         return 0`,
        [dedupKey, counterKey, "dl:total"],
        [],
      );
    } catch (e) {
      console.error("Redis 计数失败:", e.message);
    }
  }

  // The raw=1 option bypasses the CDN and links directly to GitHub.
  res.statusCode = 302;
  res.setHeader("Location", req.query.raw ? rawTarget : target);
  res.setHeader("Cache-Control", "no-store");
  res.end();
}
