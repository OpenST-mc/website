// Read download counts for one submission or the entire archive.
// GET /api/stats accepts a stable sub_id, folder name or total.
// Return count: null without Redis so the UI can hide the counter.
import { Redis } from "@upstash/redis";

import { stableId } from "../data/function-index.js";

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

// Reject slashes, backslashes and control characters in archive IDs.
function hasUnsafeIdChar(id) {
  for (let i = 0; i < id.length; i += 1) {
    const code = id.charCodeAt(i);
    if (code === 0x2f || code === 0x5c || code <= 0x1f) return true;
  }
  return false;
}

export default async function handler(req, res) {
  const rawId = req.query.id;
  const id =
    typeof rawId === "string" && rawId.length > 0 && rawId.length <= 200 && !hasUnsafeIdChar(rawId)
      ? rawId
      : null;

  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=60, s-maxage=60");

  if (!id) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ error: "Invalid id" }));
  }

  const redis = getRedis();
  if (!redis) {
    return res.end(JSON.stringify({ id, count: null }));
  }

  try {
    const canonical = id === "total" ? id : stableId(id);
    const value = canonical ? await redis.get(`dl:${canonical}`) : 0;
    return res.end(JSON.stringify({ id, count: value == null ? 0 : Number(value) }));
  } catch (e) {
    console.error("Redis 查询失败:", e.message);
    return res.end(JSON.stringify({ id, count: null }));
  }
}
