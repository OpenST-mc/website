import type { DownloadManifest } from './download-contract.js';
import type { HistoricalSnapshot, HistoryRepository, IdentityHistory } from './archive-history-model.ts';
import { readSnapshotTrees, type UnidentifiedSnapshot } from './archive-history-state.ts';

interface IdentityNode {
  parent: number;
  rank: number;
  id: string | null;
  revision: string;
  snapshot: UnidentifiedSnapshot;
  infoBlob: string;
}

/** Resolve canonical IDs and inferred historical continuity. */
export async function resolveHistoryIdentities(
  repository: HistoryRepository,
  originals?: DownloadManifest,
): Promise<IdentityHistory> {
  const trees = await readSnapshotTrees(repository, originals);
  const nodes: IdentityNode[] = [];
  const byCommit = new Map<string, Map<string, number>>();
  const uncertainMoves: { removed: number[]; added: number[]; previous: number[] }[] = [];
  const root = (index: number): number => {
    const node = nodes[index]!;
    if (node.parent !== index) node.parent = root(node.parent);
    return node.parent;
  };
  const join = (leftIndex: number, rightIndex: number) => {
    let left = root(leftIndex);
    let right = root(rightIndex);
    if (left === right) return;
    if (nodes[left]!.id && nodes[right]!.id && nodes[left]!.id !== nodes[right]!.id) {
      throw new Error(
        `Ambiguous manuscript identity: ${nodes[left]!.id} / ${nodes[right]!.id} ` +
          `at ${nodes[leftIndex]!.revision}:${nodes[leftIndex]!.snapshot.folder}`,
      );
    }
    if (nodes[left]!.rank < nodes[right]!.rank) [left, right] = [right, left];
    nodes[right]!.parent = left;
    nodes[left]!.id ??= nodes[right]!.id;
    if (nodes[left]!.rank === nodes[right]!.rank) nodes[left]!.rank++;
  };

  for (const commit of repository.commits) {
    const locations = new Map<string, number>();
    const identities = new Set<string>();
    const files = await repository.getFiles(commit.tree);
    for (const snapshot of trees.get(commit.tree)!.values()) {
      if (snapshot.canonicalId && identities.has(snapshot.canonicalId)) {
        throw new Error(`Duplicate historical ID ${snapshot.canonicalId} at ${commit.revision}:${snapshot.folder}`);
      }
      if (snapshot.canonicalId) identities.add(snapshot.canonicalId);
      const index = nodes.length;
      nodes.push({
        parent: index,
        rank: 0,
        id: snapshot.canonicalId,
        revision: commit.revision,
        snapshot,
        infoBlob: files.get(`${snapshot.folder}/info.json`)!.oid,
      });
      locations.set(snapshot.folder, index);
    }
    byCommit.set(commit.revision, locations);
  }

  const anchors = (node: IdentityNode): string[] => {
    const result: string[] = [];
    if (node.snapshot.file) {
      result.push(`${node.infoBlob}:file:${node.snapshot.file.sha256}:${node.snapshot.file.size}`);
    }
    if (node.snapshot.preview) result.push(`${node.infoBlob}:preview:${node.snapshot.preview.sha256}`);
    return result;
  };
  for (const commit of repository.commits) {
    const current = byCommit.get(commit.revision)!;
    for (const parentRevision of commit.parents) {
      const previous = byCommit.get(parentRevision);
      if (!previous) throw new Error(`Missing parent ${parentRevision} for ${commit.revision}`);
      const previousIds = new Map<string, number>();
      for (const index of previous.values()) {
        const id = nodes[index]!.snapshot.canonicalId;
        if (id) previousIds.set(id, index);
      }
      for (const [folder, index] of current) {
        const earlier = previous.get(folder);
        if (earlier !== undefined) {
          const oldId = nodes[earlier]!.snapshot.canonicalId;
          const newId = nodes[index]!.snapshot.canonicalId;
          if (!oldId || !newId || oldId === newId) join(index, earlier);
        }
        const id = nodes[index]!.snapshot.canonicalId;
        const oldLocation = id ? previousIds.get(id) : undefined;
        if (oldLocation !== undefined) join(index, oldLocation);
      }
      const removed = [...previous.entries()].filter(([folder]) => !current.has(folder)).map(([, index]) => index);
      const added = [...current.entries()].filter(([folder]) => !previous.has(folder)).map(([, index]) => index);
      if (!removed.length || !added.length) continue;
      const oldAnchors = new Map<string, number[]>();
      for (const index of removed) {
        for (const anchor of anchors(nodes[index]!)) {
          const group = oldAnchors.get(anchor);
          if (group) group.push(index);
          else oldAnchors.set(anchor, [index]);
        }
      }
      const candidates = new Map<number, number>();
      const claimed = new Set<number>();
      for (const index of added) {
        const matches = new Set<number>();
        for (const anchor of anchors(nodes[index]!)) {
          for (const earlier of oldAnchors.get(anchor) ?? []) {
            const oldId = nodes[earlier]!.snapshot.canonicalId;
            const newId = nodes[index]!.snapshot.canonicalId;
            if (!oldId || !newId || oldId === newId) matches.add(earlier);
          }
        }
        if (matches.size > 1)
          throw new Error(`Ambiguous historical move: ${commit.revision}:${nodes[index]!.snapshot.folder}`);
        const earlier = matches.values().next().value;
        if (earlier !== undefined) {
          if (claimed.has(earlier)) throw new Error(`Ambiguous copied historical source at ${commit.revision}`);
          claimed.add(earlier);
          candidates.set(index, earlier);
        }
      }
      for (const [index, earlier] of candidates) join(index, earlier);
      uncertainMoves.push({ removed, added, previous: [...previous.values()] });
    }
  }

  const canonicalRoots = new Set(nodes.flatMap((node, index) => (node.snapshot.canonicalId ? [root(index)] : [])));
  const canonicalIds = new Set(nodes.flatMap((node) => (node.snapshot.canonicalId ? [node.snapshot.canonicalId] : [])));
  const selectedIds = new Set<string>();
  for (const index of byCommit.get(repository.revision)!.values()) {
    const group = nodes[root(index)]!;
    const legacy = nodes[index]!.snapshot.explicitId;
    if (!group.id && legacy && canonicalIds.has(legacy)) {
      throw new Error(`Unanchored legacy ID conflicts with canonical identity: ${legacy}`);
    }
    group.id ??= legacy;
    const id = group.id;
    if (!id) throw new Error(`Current manuscript has no stable ID: ${nodes[index]!.snapshot.folder}`);
    selectedIds.add(id);
  }
  for (const move of uncertainMoves) {
    const unresolved = move.removed.filter((index) => !nodes[root(index)]!.id);
    const previousRoots = new Set(move.previous.map(root));
    if (
      unresolved.length &&
      move.added.some((index) => {
        const id = nodes[root(index)]!.id;
        return id && selectedIds.has(id) && !previousRoots.has(root(index));
      })
    ) {
      throw new Error(
        `Unresolved legacy identity near ${nodes[unresolved[0]!]!.revision}:` + nodes[unresolved[0]!]!.snapshot.folder,
      );
    }
  }

  const resolved = new Map<string, Map<string, HistoricalSnapshot>>();
  const shared = new WeakMap<UnidentifiedSnapshot, Map<string, HistoricalSnapshot>>();
  for (const commit of repository.commits) {
    const manuscripts = new Map<string, HistoricalSnapshot>();
    for (const index of byCommit.get(commit.revision)!.values()) {
      const node = nodes[index]!;
      const id = nodes[root(index)]!.id;
      if (!id || !selectedIds.has(id)) continue;
      if (manuscripts.has(id)) throw new Error(`Duplicate resolved ID ${id} at ${commit.revision}`);
      let variants = shared.get(node.snapshot);
      if (!variants) {
        variants = new Map();
        shared.set(node.snapshot, variants);
      }
      const identityBasis =
        node.snapshot.canonicalId || (!canonicalRoots.has(root(index)) && node.snapshot.explicitId === id)
          ? 'explicit'
          : 'inferred';
      const key = `${id}:${identityBasis}`;
      let snapshot = variants.get(key);
      if (!snapshot) {
        const { explicitId: _explicitId, canonicalId: _canonicalId, ...source } = node.snapshot;
        snapshot = { ...source, id, identityBasis };
        variants.set(key, snapshot);
      }
      manuscripts.set(id, snapshot);
    }
    resolved.set(commit.revision, manuscripts);
  }

  const commits = new Map(repository.commits.map((commit) => [commit.revision, commit]));
  const ancestor = (earlier: string, later: string) => {
    const pending = [later];
    const visited = new Set<string>();
    while (pending.length) {
      const revision = pending.pop()!;
      if (revision === earlier) return true;
      if (visited.has(revision)) continue;
      visited.add(revision);
      pending.push(...commits.get(revision)!.parents);
    }
    return false;
  };
  for (const id of selectedIds) {
    let initialOrigin: string | undefined;
    for (const commit of [...repository.commits].reverse()) {
      if (!resolved.get(commit.revision)!.has(id) || commit.parents.some((parent) => resolved.get(parent)!.has(id)))
        continue;
      if (initialOrigin && !ancestor(initialOrigin, commit.revision)) {
        throw new Error(`Independent historical creations reuse ${id}: ${initialOrigin} / ${commit.revision}`);
      }
      initialOrigin ??= commit.revision;
    }
  }
  return { revision: repository.revision, commits: repository.commits, byCommit: resolved };
}
