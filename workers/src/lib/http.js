// Share CORS, cookies, CSRF checks and per-isolate rate limiting.
const ALLOWED_ORIGINS = [
  "http://localhost:3000",
  "http://localhost:4000",
  "https://openstmc.com",
  "https://www.openstmc.com",
  "https://wiki.openstmc.com",
];

// Echo only allowed origins; otherwise use the canonical site origin.
export function getCORSHeaders(request) {
  const origin = request.headers.get("Origin");
  const headerOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[2];

  return {
    "Access-Control-Allow-Origin": headerOrigin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Authorization, x-openst-upload-token, x-openst-upload-user",
    "Access-Control-Allow-Credentials": "true",
  };
}

export function handleCORS(request) {
  return new Response(null, { headers: getCORSHeaders(request) });
}

// Require valid browser Origins; permit non-browser requests without
// one.
export function checkCSRF(request) {
  const origin = request.headers.get("Origin");
  if (origin && !ALLOWED_ORIGINS.includes(origin)) {
    return new Response("Forbidden", { status: 403, headers: getCORSHeaders(request) });
  }
  return null;
}

// Read tokens from HttpOnly cookies or Authorization headers.
export function getAuthToken(request) {
  const cookieHeader = request.headers.get("Cookie") || "";
  const match = cookieHeader
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith("gh_token="));
  if (match) return decodeURIComponent(match.slice("gh_token=".length));
  return request.headers.get("Authorization")?.replace("Bearer ", "") || null;
}

// Create an HttpOnly authentication cookie valid for seven days.
export function buildAuthCookie(token) {
  return `gh_token=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=604800`;
}

export function clearAuthCookie() {
  return "gh_token=; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=0";
}

// Use per-isolate sliding windows alongside production Cloudflare WAF
// limits.
const RATE_LIMIT_WINDOW = 60 * 1000;
const RATE_LIMIT_MAX = 30;
const rateBuckets = new Map();

// Record a rate-limit hit and report whether it exceeds the limit.
export function hitRateBucket(bucketKey) {
  const now = Date.now();

  let bucket = rateBuckets.get(bucketKey);
  if (!bucket || now > bucket.resetAt) {
    bucket = { count: 0, resetAt: now + RATE_LIMIT_WINDOW };
  }
  bucket.count++;
  rateBuckets.set(bucketKey, bucket);

  // Drop expired buckets to bound isolate memory use.
  if (rateBuckets.size > 10000) {
    for (const [k, v] of rateBuckets) {
      if (now > v.resetAt) rateBuckets.delete(k);
    }
  }

  return bucket.count > RATE_LIMIT_MAX;
}

export function isRateLimited(request, key) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  return hitRateBucket(`${ip}:${key}`);
}
