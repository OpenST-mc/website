import type { ArchiveHistoryEntry, IdentityBasis } from '../src/lib/contracts/archive-history.ts';

/** A reachable Git commit before manuscript projection. */
export interface HistoryCommit {
  revision: string;
  tree: string;
  parents: string[];
  committedAt: string;
  contributor: string;
  subject: string;
}

/** Raw Git entry preserving modes for source validation. */
export interface HistoryGitFile {
  oid: string;
  mode: string;
}

/** Measured work performed by a single history reader. */
export interface HistoryWork {
  gitProcesses: number;
  treesRead: number;
  blobsRead: number;
  bytesRead: number;
}

/** Batched immutable access to the exact selected Git history. */
export interface HistoryRepository {
  revision: string;
  commits: HistoryCommit[];
  metrics: HistoryWork;
  getFiles(tree: string): Promise<ReadonlyMap<string, HistoryGitFile>>;
  readBlob(oid: string): Promise<Buffer>;
  close(): Promise<void>;
}

/** Exact original bytes and historical path of a primary file. */
export interface HistoryFile {
  path: string;
  filename: string;
  blob: string;
  sha256: string;
  size: number;
}

/** A manuscript's consumer-visible state in one immutable tree. */
export interface HistoricalSnapshot {
  id: string;
  folder: string;
  identityBasis: IdentityBasis;
  name: string;
  author: string;
  tags: string[];
  description: string;
  preview: { path: string; sha256: string; size: number } | null;
  file: HistoryFile | null;
}

/** Resolved identities before commit events are generated. */
export interface IdentityHistory {
  revision: string;
  commits: HistoryCommit[];
  byCommit: Map<string, Map<string, HistoricalSnapshot>>;
}

/** Private file deltas with explicit nulls for absent files. */
export interface HistoryDownloadIndex {
  version: 1;
  revision: string;
  firstParents: Record<string, string | null>;
  items: Record<string, Record<string, HistoryFile | null>>;
}

/** Logical inputs to deterministic generation and publication. */
export interface ArchiveHistoryBuild {
  revision: string;
  histories: Record<string, { version: 1; revision: string; subId: string; entries: ArchiveHistoryEntry[] }>;
  downloads: HistoryDownloadIndex;
  sourcePreviews: Record<string, { path: string; sha256: string; size: number }>;
  metrics: HistoryWork & { commits: number; edges: number; manuscripts: number; projections: number };
}
