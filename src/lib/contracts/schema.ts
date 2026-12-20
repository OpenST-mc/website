import type { ArchiveItem, ArchiveDict, Session, SessionUser, WorkerUploadResponse } from './types.ts';

// Validate runtime data without adding schema dependencies.

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === 'string');
}

/** Recognize the required fields of a site archive entry. */
export function isArchiveItem(v: unknown): v is ArchiveItem {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.id === 'string' &&
    typeof o.name === 'string' &&
    typeof o.author === 'string' &&
    isStringArray(o.tags) &&
    typeof o.description === 'string' &&
    typeof o.category === 'string' &&
    typeof o.preview === 'string' &&
    (o.display === undefined || typeof o.display === 'string') &&
    (o.thumb === undefined || typeof o.thumb === 'string') &&
    (o.original === undefined || typeof o.original === 'string') &&
    (o.responsive === undefined || typeof o.responsive === 'string') &&
    typeof o.filename === 'string' &&
    typeof o.sub_id === 'string'
  );
}

/**
 * Discard and warn about malformed database entries without crashing
 * pages.
 */
export function parseDatabase(raw: unknown): ArchiveItem[] {
  if (!Array.isArray(raw)) {
    console.warn('[schema] database.json 不是数组，已忽略');
    return [];
  }
  const out: ArchiveItem[] = [];
  for (const item of raw) {
    if (isArchiveItem(item)) out.push(item);
    else console.warn('[schema] 跳过畸形稿件条目');
  }
  return out;
}

/** Flatten traditional-to-simplified pairs from STCharacters.txt. */
export function parseS2T(text: string): ArchiveDict {
  const s: string[] = [];
  const t: string[] = [];
  text.split(/\r?\n/).forEach((line) => {
    if (!line || line.startsWith('#')) return;
    const parts = line.trim().split(/\s+/);
    if (parts.length >= 2) {
      parts.slice(1).forEach((simple) => {
        s.push(parts[0]!);
        t.push(simple);
      });
    }
  });
  return { s, t };
}

function parseSessionUser(raw: unknown): SessionUser {
  const o = raw as Record<string, unknown>;
  return {
    name: typeof o.name === 'string' ? o.name : null,
    email: typeof o.email === 'string' ? o.email : null,
    image: typeof o.image === 'string' ? o.image : null,
    isAdmin: o.isAdmin === true,
  };
}

/**
 * Validate session responses; treat null or malformed user data as
 * signed out rather than exposing an invalid session.
 */
export function parseSession(raw: unknown): Session | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (o.user !== undefined && o.user !== null && typeof o.user !== 'object') return null;
  return {
    user: o.user ? parseSessionUser(o.user) : undefined,
    expires: typeof o.expires === 'string' ? o.expires : undefined,
  };
}

// Stable sub-ID format shared with server-side share validation.
const subIdRe = /^sub-\d+(-\d+)?$/;

/**
 * Recognize stable archive IDs, including historical two-part IDs.
 */
export function isSubId(v: unknown): v is string {
  return typeof v === 'string' && subIdRe.test(v);
}

/**
 * Extract valid stable sub-ID deep links; return null for invalid
 * input.
 */
export function parseSubIdFromSearch(search: string): string | null {
  const qs = search.startsWith('?') ? search.slice(1) : search;
  return isSubId(qs) ? qs : null;
}

const hasControlChars = (v: string): boolean => {
  for (let i = 0; i < v.length; i += 1) {
    const code = v.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
};

/** Reject empty, oversized or control-character query parameters. */
export function sanitizeQueryParam(raw: string | null, maxLen = 128): string | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > maxLen) return null;
  if (hasControlChars(raw)) return null;
  return raw;
}

// Accept only HTTPS URLs without control characters.
function safeHttpsUrl(v: string): string | null {
  if (hasControlChars(v)) return null;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}

const temporaryId = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const temporaryArchive = new RegExp(`^/tmp/submissions/(${temporaryId})/archive\\.zip$`);

function temporaryUrl(raw: unknown): URL | null {
  if (typeof raw !== 'string' || hasControlChars(raw)) return null;
  try {
    const url = new URL(raw);
    return url.origin === 'https://api.openstmc.com' && !url.username && !url.password && !url.search && !url.hash
      ? url
      : null;
  } catch {
    return null;
  }
}

/** Require complete unexpired temporary resources for one attempt. */
export function parseWorkerUpload(raw: unknown): WorkerUploadResponse | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (o.success !== true || typeof o.expiresAt !== 'string') return null;
  const expiry = Date.parse(o.expiresAt);
  if (!Number.isFinite(expiry) || expiry <= Date.now() || new Date(expiry).toISOString() !== o.expiresAt) return null;
  const archive = temporaryUrl(o.downloadUrl);
  const preview = temporaryUrl(o.previewUrl);
  const id = archive && temporaryArchive.exec(archive.pathname)?.[1];
  if (!id || !archive || !preview) return null;
  if (!new RegExp(`^/tmp/submissions/${id}/preview\\.(png|jpg|jpeg|webp)$`).test(preview.pathname)) return null;
  return { success: true, downloadUrl: archive.href, previewUrl: preview.href, expiresAt: o.expiresAt };
}

/** Accept canonical review issue links in the submission repo. */
export function parseSubmissionIssueUrl(raw: unknown): string | null {
  return typeof raw === 'string' && /^https:\/\/github\.com\/OpenST-mc\/Submissions\/issues\/[1-9]\d*$/.test(raw)
    ? raw
    : null;
}

/**
 * Short-lived upload authorization; malformed responses deny access.
 */
export interface UploadToken {
  token: string;
  login: string;
}

/** Read valid short-lived upload credentials or return null. */
export function parseUploadToken(raw: unknown): UploadToken | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.token !== 'string' || o.token.length === 0) return null;
  if (typeof o.login !== 'string' || o.login.length === 0) return null;
  return { token: o.token, login: o.login };
}

/** Accept only finite, nonnegative download counters. */
export function parseDownloadStats(raw: unknown): number | null {
  if (!raw || typeof raw !== 'object') return null;
  const count = (raw as Record<string, unknown>).count;
  if (typeof count !== 'number' || !Number.isFinite(count) || count < 0) return null;
  return count;
}

/** Retain only optional string fields from health metadata. */
export interface HealthExtra {
  region?: string;
  upstream?: string;
}

/** Retain optional string health metadata from unknown responses. */
export function parseHealthExtra(raw: unknown): HealthExtra {
  if (!raw || typeof raw !== 'object') return {};
  const o = raw as Record<string, unknown>;
  return {
    region: typeof o.region === 'string' ? o.region : undefined,
    upstream: typeof o.upstream === 'string' ? o.upstream : undefined,
  };
}

/**
 * Keep string favorites only; use an empty list for malformed
 * storage.
 */
export function parseFavoriteIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((v): v is string => typeof v === 'string');
}

/** Allow only GitHub HTTPS links for submission Issue redirects. */
export function sanitizeGithubUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const safe = safeHttpsUrl(raw);
  if (!safe) return '';
  const host = new URL(safe).hostname;
  return host === 'github.com' || host.endsWith('.github.com') ? safe : '';
}

/**
 * Escape less-than signs so JSON-LD cannot close its script element.
 */
export function toJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
