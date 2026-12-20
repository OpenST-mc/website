// Shared domain types for site data and authenticated requests.

/** One submission entry in archive/data/database.json. */
export interface ArchiveItem {
  id: string;
  name: string;
  author: string;
  tags: string[];
  description: string;
  category: string;
  preview: string;
  /**
   * Bounded detail image; an empty value falls back to the source
   * preview.
   */
  display?: string;
  /**
   * Generated card thumbnail; an empty value falls back to the
   * preview.
   */
  thumb?: string;
  original?: string;
  responsive?: string;
  filename: string;
  sub_id: string;
}

/** Flattened traditional-to-simplified character mapping. */
export interface ArchiveDict {
  s: string[];
  t: string[];
}

/** Fields injected into archive cards at build time. */
export type ArchiveCardItem = Pick<
  ArchiveItem,
  'id' | 'name' | 'author' | 'tags' | 'preview' | 'thumb' | 'responsive' | 'sub_id'
>;

/**
 * Build-time card data, totals and tags for the archive's first page.
 */
export interface ArchiveData {
  firstPage: ArchiveCardItem[];
  total: number;
  tagGroups: Record<string, string[]>;
}

/** Non-sensitive Auth.js profile data outside the HttpOnly cookie. */
export interface SessionUser {
  name?: string | null;
  email?: string | null;
  image?: string | null;
  isAdmin?: boolean;
}

/** Auth.js session response from /api/auth/session. */
export interface Session {
  user?: SessionUser;
  expires?: string;
}

/** Successful Worker or Vercel proxy write result, narrowed by ok. */
export interface WorkerResponseOk {
  ok: true;
  status: number;
  text: string;
  json?: unknown;
}

/** Failed Worker write result, narrowed by a false ok flag. */
export interface WorkerResponseErr {
  ok: false;
  status: number;
  text: string;
  json?: unknown;
}

/** Discriminated result of an authenticated Worker write request. */
export type WorkerResponse = WorkerResponseOk | WorkerResponseErr;

/** Complete temporary resources for a stored archive submission. */
export interface WorkerUploadResponse {
  success: true;
  downloadUrl: string;
  previewUrl: string;
  expiresAt: string;
}

/** Download counter response from /api/stats. */
export interface DownloadStats {
  count: number;
}
