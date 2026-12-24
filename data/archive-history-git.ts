import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import type { Readable } from 'node:stream';
import type { HistoryCommit, HistoryGitFile, HistoryRepository, HistoryWork } from './archive-history-model.ts';
import { historyGitEnvironment, runHistoryGit, validateHistorySource } from './archive-history-source.ts';

class BinaryReader {
  private iterator: AsyncIterator<Buffer>;
  private chunk: Buffer = Buffer.alloc(0);
  private offset = 0;

  constructor(stream: Readable) {
    this.iterator = stream[Symbol.asyncIterator]();
  }

  private async available(): Promise<void> {
    if (this.offset < this.chunk.length) return;
    const next = await this.iterator.next();
    if (next.done) throw new Error('Unexpected end of Git cat-file output');
    this.chunk = next.value;
    this.offset = 0;
  }

  async bytes(size: number): Promise<Buffer> {
    if (size === 0) return Buffer.alloc(0);
    await this.available();
    if (this.chunk.length - this.offset >= size) {
      const result = this.chunk.subarray(this.offset, this.offset + size);
      this.offset += size;
      return result;
    }
    const result = Buffer.allocUnsafe(size);
    let written = 0;
    while (written < size) {
      await this.available();
      const count = Math.min(size - written, this.chunk.length - this.offset);
      this.chunk.copy(result, written, this.offset, this.offset + count);
      this.offset += count;
      written += count;
    }
    return result;
  }

  async line(): Promise<string> {
    let pieces: Buffer[] | undefined;
    let length = 0;
    while (true) {
      await this.available();
      const end = this.chunk.indexOf(10, this.offset);
      if (end !== -1) {
        const last = this.chunk.subarray(this.offset, end);
        this.offset = end + 1;
        if (!pieces) return last.toString('ascii');
        pieces.push(last);
        return Buffer.concat(pieces).toString('ascii');
      }
      const piece = this.chunk.subarray(this.offset);
      length += piece.length;
      if (length > 1024) throw new Error('Invalid Git cat-file response header');
      (pieces ??= []).push(piece);
      this.offset = this.chunk.length;
    }
  }
}

class ObjectReader {
  private child: ChildProcessWithoutNullStreams;
  private output: BinaryReader;
  private pending: Promise<void> = Promise.resolve();
  private exited: Promise<void>;
  private failure: Error | undefined;
  private stderr = '';
  private closed = false;
  private oidPattern: RegExp;
  private metrics: HistoryWork;

  constructor(source: string, oidLength: number, metrics: HistoryWork) {
    this.oidPattern = new RegExp(`^[0-9a-f]{${oidLength}}$`);
    this.metrics = metrics;
    this.child = spawn('git', ['-C', source, 'cat-file', '--batch'], {
      env: historyGitEnvironment(),
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    metrics.gitProcesses++;
    this.output = new BinaryReader(this.child.stdout);
    this.child.stderr.on('data', (data: Buffer) => {
      if (this.stderr.length < 8192) this.stderr += data.toString('utf8');
    });
    this.child.on('error', (error) => {
      this.failure = error;
    });
    this.child.stdin.on('error', (error) => {
      this.failure = error;
    });
    this.exited = new Promise<void>((resolve) => {
      this.child.once('close', (code) => {
        if (code !== 0) this.failure ??= new Error(`Git cat-file exited ${code}: ${this.stderr.trim()}`);
        resolve();
      });
    });
  }

  read(oid: string, expectedType: string): Promise<Buffer> {
    if (this.closed) return Promise.reject(new Error('History repository is closed'));
    if (!this.oidPattern.test(oid)) {
      return Promise.reject(new Error(`Invalid Git object ID: ${oid}`));
    }
    // Consume queued binary frames in their request order.
    this.child.stdin.write(oid + '\n');
    const request = this.pending.then(async () => {
      if (this.failure) throw this.failure;
      const header = await this.output.line();
      const [actualOid, type, rawSize] = header.split(' ');
      const size = Number(rawSize);
      if (actualOid !== oid || type !== expectedType || !/^\d+$/.test(rawSize ?? '') || !Number.isSafeInteger(size)) {
        throw new Error(`Invalid or missing Git ${expectedType} ${oid}: ${header}`);
      }
      const bytes = await this.output.bytes(size);
      if ((await this.output.bytes(1))[0] !== 10) throw new Error(`Invalid Git object framing: ${oid}`);
      this.metrics.bytesRead += size;
      if (type === 'tree') this.metrics.treesRead++;
      if (type === 'blob') this.metrics.blobsRead++;
      return bytes;
    });
    this.pending = request.then(
      () => undefined,
      () => undefined,
    );
    return request;
  }

  async close(): Promise<void> {
    if (this.closed) return this.exited;
    this.closed = true;
    await this.pending;
    this.child.stdin.end();
    // A failed parse must not leave the Git writer blocked.
    this.child.stdout.resume();
    await this.exited;
    if (this.failure) throw this.failure;
  }
}

interface TreeEntry extends HistoryGitFile {
  name: string;
}

function parseTree(bytes: Buffer, oidBytes: number): TreeEntry[] {
  const entries: TreeEntry[] = [];
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  let offset = 0;
  while (offset < bytes.length) {
    const space = bytes.indexOf(32, offset);
    const nul = bytes.indexOf(0, space + 1);
    if (space <= offset || nul <= space + 1 || nul + 1 + oidBytes > bytes.length) {
      throw new Error('Malformed raw Git tree entry');
    }
    const mode = bytes.toString('ascii', offset, space).padStart(6, '0');
    if (!['040000', '100644', '100755', '120000', '160000'].includes(mode)) {
      throw new Error(`Unsupported Git tree mode: ${mode}`);
    }
    const name = decoder.decode(bytes.subarray(space + 1, nul));
    if (name.includes('/') || name === '.' || name === '..') throw new Error('Malformed Git tree filename');
    entries.push({ name, mode, oid: bytes.toString('hex', nul + 1, nul + 1 + oidBytes) });
    offset = nul + 1 + oidBytes;
  }
  return entries;
}

function parseCommit(revision: string, bytes: Buffer, oidLength: number): HistoryCommit {
  const content = bytes.toString('utf8');
  const separator = content.indexOf('\n\n');
  if (separator < 0) throw new Error(`Malformed Git commit ${revision}`);
  const headers = content.slice(0, separator).split('\n');
  const tree = headers.find((line) => line.startsWith('tree '))?.slice(5) ?? '';
  const parents = headers.filter((line) => line.startsWith('parent ')).map((line) => line.slice(7));
  const oidPattern = new RegExp(`^[0-9a-f]{${oidLength}}$`);
  if (![tree, ...parents].every((oid) => oidPattern.test(oid)))
    throw new Error(`Malformed commit graph at ${revision}`);
  const committer = headers.find((line) => line.startsWith('committer '));
  const match = committer && /^committer (.*) <[^>]*> (-?\d+) [+-]\d{4}$/.exec(committer);
  if (!match) throw new Error(`Malformed committer at ${revision}`);
  const time = new Date(Number(match[2]) * 1000);
  if (!Number.isFinite(time.getTime())) throw new Error(`Invalid commit timestamp at ${revision}`);
  return {
    revision,
    tree,
    parents,
    committedAt: time.toISOString(),
    contributor: match[1]!,
    subject:
      content
        .slice(separator + 2)
        .split('\n')
        .find((line) => line.trim() !== '') ?? '',
  };
}

function orderCommits(commits: HistoryCommit[]): HistoryCommit[] {
  const byId = new Map(commits.map((commit) => [commit.revision, commit]));
  const remainingChildren = new Map(commits.map((commit) => [commit.revision, 0]));
  for (const commit of commits) {
    for (const parent of commit.parents) {
      const count = remainingChildren.get(parent);
      if (count === undefined) throw new Error(`Missing parent ${parent} of history commit ${commit.revision}`);
      remainingChildren.set(parent, count + 1);
    }
  }
  const timestamps = new Map(commits.map((commit) => [commit.revision, Date.parse(commit.committedAt)]));
  const compare = (a: HistoryCommit, b: HistoryCommit) =>
    timestamps.get(b.revision)! - timestamps.get(a.revision)! ||
    (a.revision < b.revision ? -1 : a.revision > b.revision ? 1 : 0);
  const ready = commits.filter((commit) => remainingChildren.get(commit.revision) === 0).sort(compare);
  const ordered: HistoryCommit[] = [];
  while (ready.length > 0) {
    const commit = ready.shift()!;
    ordered.push(commit);
    for (const parent of commit.parents) {
      const count = remainingChildren.get(parent)! - 1;
      remainingChildren.set(parent, count);
      if (count !== 0) continue;
      const ancestor = byId.get(parent)!;
      let low = 0;
      let high = ready.length;
      while (low < high) {
        const middle = (low + high) >>> 1;
        if (compare(ready[middle]!, ancestor) < 0) low = middle + 1;
        else high = middle;
      }
      ready.splice(low, 0, ancestor);
    }
  }
  if (ordered.length !== commits.length) throw new Error('Cyclic history graph');
  return ordered;
}

/** Read a pinned DAG through one cached binary object process. */
export async function readHistoryRepository(source: string, revision = 'HEAD'): Promise<HistoryRepository> {
  const validated = await validateHistorySource(source, revision);
  const metrics: HistoryWork = { gitProcesses: validated.gitProcesses, treesRead: 0, blobsRead: 0, bytesRead: 0 };
  metrics.gitProcesses++;
  const revisions = (await runHistoryGit(validated.source, ['rev-list', validated.revision])).split('\n');
  const reader = new ObjectReader(validated.source, validated.revision.length, metrics);
  try {
    const commits = orderCommits(
      await Promise.all(
        revisions.map(async (oid) => parseCommit(oid, await reader.read(oid, 'commit'), validated.revision.length)),
      ),
    );
    const trees = new Map<string, Promise<TreeEntry[]>>();
    const files = new Map<string, Promise<ReadonlyMap<string, HistoryGitFile>>>();
    const blobs = new Map<string, Promise<Buffer>>();
    let closed = false;
    const readTree = (oid: string) => {
      let tree = trees.get(oid);
      if (!tree) {
        tree = reader.read(oid, 'tree').then((bytes) => parseTree(bytes, validated.revision.length / 2));
        trees.set(oid, tree);
      }
      return tree;
    };
    return {
      revision: validated.revision,
      commits,
      metrics,
      getFiles(tree) {
        if (closed) return Promise.reject(new Error('History repository is closed'));
        let result = files.get(tree);
        if (!result) {
          result = (async () => {
            const map = new Map<string, HistoryGitFile>();
            const visit = async (oid: string, prefix: string): Promise<void> => {
              let children: Promise<void>[] | undefined;
              for (const entry of await readTree(oid)) {
                const filename = prefix + entry.name;
                if (entry.mode === '040000') (children ??= []).push(visit(entry.oid, filename + '/'));
                else map.set(filename, { oid: entry.oid, mode: entry.mode });
              }
              if (children) await Promise.all(children);
            };
            await visit(tree, '');
            return map;
          })();
          files.set(tree, result);
        }
        return result;
      },
      readBlob(oid) {
        if (closed) return Promise.reject(new Error('History repository is closed'));
        let blob = blobs.get(oid);
        if (!blob) {
          blob = reader.read(oid, 'blob');
          blobs.set(oid, blob);
        }
        return blob;
      },
      async close() {
        closed = true;
        await reader.close();
        trees.clear();
        files.clear();
        blobs.clear();
      },
    };
  } catch (error) {
    await reader.close();
    throw error;
  }
}
