import { createHash } from 'node:crypto';
import type { ArchiveHistoryEntry } from '../src/lib/contracts/archive-history.ts';
import type { DownloadManifest } from './download-contract.js';
import type {
  ArchiveHistoryBuild,
  HistoricalSnapshot,
  HistoryCommit,
  HistoryFile,
  HistoryRepository,
} from './archive-history-model.ts';
import { resolveHistoryIdentities } from './archive-history-identity.ts';

function sameContent(left: HistoryFile | null, right: HistoryFile | null): boolean {
  return left === right || Boolean(left && right && left.sha256 === right.sha256 && left.size === right.size);
}

// Downloads still follow path changes omitted from the timeline.
function sameFile(left: HistoryFile | null, right: HistoryFile | null): boolean {
  return sameContent(left, right) && left?.path === right?.path;
}

function changesBetween(
  current: HistoricalSnapshot | undefined,
  previous: HistoricalSnapshot | undefined,
): ArchiveHistoryEntry['changes'] {
  const file = current?.file ?? null;
  const previousFile = previous?.file ?? null;
  if (sameContent(file, previousFile)) return [];
  return !file ? ['deleted'] : !previousFile ? ['created'] : ['file'];
}

function orderCommits(commits: HistoryCommit[]): HistoryCommit[] {
  const byId = new Map(commits.map((commit) => [commit.revision, commit]));
  const children = new Map(commits.map((commit) => [commit.revision, 0]));
  const times = new Map(commits.map((commit) => [commit.revision, Date.parse(commit.committedAt)]));
  for (const commit of commits) {
    for (const parent of commit.parents) {
      if (!children.has(parent)) throw new Error(`Missing parent ${parent}`);
      children.set(parent, children.get(parent)! + 1);
    }
  }
  const ready = commits.filter((commit) => children.get(commit.revision) === 0);
  const result: HistoryCommit[] = [];
  while (ready.length) {
    ready.sort(
      (left, right) =>
        times.get(right.revision)! - times.get(left.revision)! ||
        (left.revision < right.revision ? -1 : left.revision > right.revision ? 1 : 0),
    );
    const commit = ready.shift()!;
    result.push(commit);
    for (const parent of commit.parents) {
      const remaining = children.get(parent)! - 1;
      children.set(parent, remaining);
      if (remaining === 0) ready.push(byId.get(parent)!);
    }
  }
  if (result.length !== commits.length) throw new Error('Invalid cyclic history graph');
  return result;
}

/** Build full-DAG events and compact first-parent download deltas. */
export async function buildArchiveHistory(
  repository: HistoryRepository,
  originals?: DownloadManifest,
): Promise<ArchiveHistoryBuild> {
  const identity = await resolveHistoryIdentities(repository, originals);
  const commits = orderCommits(identity.commits);
  const selected = identity.byCommit.get(identity.revision)!;
  const histories: ArchiveHistoryBuild['histories'] = Object.create(null);
  const items: ArchiveHistoryBuild['downloads']['items'] = Object.create(null);
  const firstParents: Record<string, string | null> = Object.create(null);
  const sourcePreviews: ArchiveHistoryBuild['sourcePreviews'] = Object.create(null);
  const projections = new Set<HistoricalSnapshot>();
  const byRevision = new Map(commits.map((commit) => [commit.revision, commit]));
  for (const id of [...selected.keys()].sort()) {
    histories[id] = { version: 1, revision: identity.revision, subId: id, entries: [] };
    items[id] = Object.create(null);
  }
  const restored = (commit: HistoryCommit, id: string): boolean => {
    const pending = [...commit.parents];
    const seen = new Set<string>();
    while (pending.length) {
      const revision = pending.pop()!;
      if (seen.has(revision)) continue;
      seen.add(revision);
      if (identity.byCommit.get(revision)!.get(id)?.file) return true;
      pending.push(...byRevision.get(revision)!.parents);
    }
    return false;
  };
  for (const commit of commits) {
    firstParents[commit.revision] = commit.parents[0] ?? null;
    const currentItems = identity.byCommit.get(commit.revision)!;
    const parentItems = commit.parents.map((parent) => identity.byCommit.get(parent)!);
    const relevant = new Set(currentItems.keys());
    for (const parent of parentItems) for (const id of parent.keys()) relevant.add(id);
    for (const id of relevant) {
      const current = currentItems.get(id);
      const previous = parentItems[0]?.get(id);
      if (current) {
        projections.add(current);
        if (current.preview) {
          const preview = current.preview;
          const key = createHash('sha256')
            .update(JSON.stringify([preview.path, preview.sha256, preview.size]))
            .digest('hex');
          sourcePreviews[key] = preview;
        }
      }
      if (!sameFile(current?.file ?? null, previous?.file ?? null)) {
        items[id]![commit.revision] = current?.file ?? null;
      }
      const changes = changesBetween(current, previous);
      if (commit.parents.length > 1) {
        if (parentItems.some((parent) => changesBetween(current, parent.get(id)).length === 0)) continue;
      } else if (changes.length === 0) {
        continue;
      }
      const source = current ?? previous ?? parentItems.map((parent) => parent.get(id)).find(Boolean);
      if (!source) throw new Error(`Missing historical event state: ${commit.revision}:${id}`);
      let kind: ArchiveHistoryEntry['kind'] = !current?.file
        ? 'deleted'
        : !previous?.file
          ? restored(commit, id)
            ? 'restored'
            : 'created'
          : 'updated';
      if (commit.parents.length > 1) kind = 'merge';
      const file = current?.file;
      histories[id]!.entries.push({
        revision: commit.revision,
        parents: commit.parents,
        baselineRevision: commit.parents[0] ?? null,
        committedAt: commit.committedAt,
        contributor: commit.contributor,
        subject: commit.subject,
        kind,
        identityBasis: source.identityBasis,
        changes,
        download: file ? { filename: file.filename, sha256: file.sha256, size: file.size } : null,
      });
    }
  }
  return {
    revision: identity.revision,
    histories,
    downloads: { version: 1, revision: identity.revision, firstParents, items },
    sourcePreviews,
    metrics: {
      ...repository.metrics,
      commits: commits.length,
      edges: commits.reduce((count, commit) => count + commit.parents.length, 0),
      manuscripts: selected.size,
      projections: projections.size,
    },
  };
}
