import type { HistoryDownloadIndex, HistoryFile } from './archive-history-model.ts';

/** A private index verified against the public generation. */
export type VerifiedHistoryDownloads = HistoryDownloadIndex & { generation: string };

/** Distinguish missing snapshots from broken deployment data. */
export type HistoricalDownload =
  | { status: 'found'; file: HistoryFile }
  | { status: 'absent' }
  | { status: 'invalidGeneration' };

/** Resolve a reachable tree using verified file deltas. */
export declare function resolveHistoryDownload(
  archiveRevision: string,
  id: string,
  revision: string,
): Promise<HistoricalDownload>;
