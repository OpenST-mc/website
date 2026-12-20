// Share GitHub sessions, archive lookup caching and file cleanup.
import { sha256Hex } from "./crypto.js";

const SESSION_CACHE_TTL = 600;

function sessionCacheKey(tokenHash) {
  return `https://api.openstmc.com/__session_cache/${tokenHash}`;
}

async function readSessionCache(tokenHash) {
  try {
    const cached = await caches.default.match(sessionCacheKey(tokenHash));
    if (!cached) return null;
    return await cached.json();
  } catch {
    return null;
  }
}

export async function writeSessionCache(tokenHash, payload) {
  try {
    await caches.default.put(
      sessionCacheKey(tokenHash),
      new Response(JSON.stringify(payload), {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": `public, max-age=${SESSION_CACHE_TTL}`,
        },
      }),
    );
  } catch {
    // Cache write failures must not break session access.
  }
}

// Cache validated GitHub sessions to reduce API requests.
export async function resolveSession(token, ghRepo) {
  const tokenHash = await sha256Hex(token);

  const cached = await readSessionCache(tokenHash);
  if (cached && cached.user) return cached;

  // Fetch user data and repository permissions concurrently.
  const [userRes, repoRes] = await Promise.all([
    fetch("https://api.github.com/user", {
      headers: { Authorization: `token ${token}`, "User-Agent": "OpenST-Portal" },
    }),
    fetch(`https://api.github.com/repos/${ghRepo}`, {
      headers: { Authorization: `token ${token}`, "User-Agent": "OpenST-Portal" },
    }),
  ]);

  // Do not cache invalid tokens.
  if (!userRes.ok) return null;

  const [userData, repoData] = await Promise.all([
    userRes.json(),
    repoRes.ok ? repoRes.json() : Promise.resolve(null),
  ]);

  const payload = {
    user: {
      login: userData.login,
      avatar_url: userData.avatar_url,
    },
    isAdmin: repoData?.permissions?.push === true,
  };

  // A failed permission lookup must be retried on the next request.
  if (repoRes.ok) await writeSessionCache(tokenHash, payload);
  return payload;
}

// Resolve against the exact commit that will parent the edit.
export async function resolveReleaseItem(repo, revision, key) {
  const base = `https://raw.githubusercontent.com/${repo}/${revision}/data`;
  let response = await fetch(`${base}/release.json`);
  const legacy = response.status === 404;
  if (legacy) response = await fetch(`${base}/index.json`);
  if (!response.ok) throw new Error("Archive index unavailable");
  const entries = (await response.json()).map((entry) => {
    if (!legacy) return entry;
    const folderPath = entry.preview
      ?.replace(/^\/content\//, "")
      .split("/")
      .slice(0, -1)
      .join("/");
    return { ...entry, folderPath, aliases: [folderPath?.split("/").pop()] };
  });
  const stable = entries.find((entry) => entry.id === key);
  const matches = stable ? [stable] : entries.filter((entry) => entry.aliases.includes(key));
  if (matches.length > 1) return { status: 409 };
  if (!matches[0]?.folderPath) return { status: 404 };
  return { entry: matches[0] };
}
