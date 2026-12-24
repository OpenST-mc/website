import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createHistoryFixture, type HistoryFixture } from './archive-history-fixture.ts';

/** Git fixture dimensions created outside generation timing. */
export interface HistoryWorkload {
  source: string;
  revision: string;
  shape: { commits: number; manuscripts: number; merges: number; stateChanges: number; metadataBytes: number };
  dispose(): void;
}

type Item = { folder: string; version: number; explicit: boolean };

/**
 * Create doubled histories with real merges and source edits.
 */
export function createHistoryWorkload(scale: 1 | 2): HistoryWorkload {
  const fixture: HistoryFixture = createHistoryFixture();
  const commits = 64 * scale;
  const manuscripts = 128 * scale;
  const merges = 8 * scale;
  const stateChanges = 256 * scale;
  const states: Array<Map<number, Item>> = [];
  const stream: Buffer[] = [];
  const metadata = new Map<string, number>();
  const preview = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==',
    'base64',
  );
  let mutation = 0;
  let ownRemaining = stateChanges - manuscripts - merges;
  let mutableCommits = commits - 1;
  const sideIndexes = new Set(Array.from({ length: merges }, (_, n) => 1 + n * 3));
  const ordinaryIds = Array.from({ length: manuscripts }, (_, id) => id).filter((id) => id % 128 >= 8);
  let sideRemaining = sideIndexes.size;
  function file(filename: string, value: Buffer | string): void {
    const bytes = typeof value === 'string' ? Buffer.from(value) : value;
    stream.push(
      Buffer.from(`M 100644 inline ${JSON.stringify(filename)}\ndata ${bytes.length}\n`),
      bytes,
      Buffer.from('\n'),
    );
    if (filename.endsWith('.json')) metadata.set(createHash('sha256').update(bytes).digest('hex'), bytes.length);
  }
  try {
    for (let index = 0; index < commits; index++) {
      let parents: number[];
      if (index === 0) parents = [];
      else if (index <= merges * 3 && index % 3 === 2) parents = [index - 2];
      else if (index <= merges * 3 && index % 3 === 0) parents = [index - 1, index - 2];
      else parents = [index - 1];
      const state = index === 0 ? new Map<number, Item>() : new Map(states[parents[0]!]!);
      if (parents.length === 2) {
        const branch = states[parents[1]!]!;
        const base = states[index - 3]!;
        for (const id of new Set([...branch.keys(), ...base.keys()])) {
          if (branch.get(id) !== base.get(id)) {
            const item = branch.get(id);
            if (item) state.set(id, item);
            else state.delete(id);
          }
        }
      }
      if (index === 0) {
        for (let id = 0; id < manuscripts; id++)
          state.set(id, { folder: `items/item-${id}`, version: 0, explicit: id % 128 !== 0 });
      } else {
        const side = sideIndexes.has(index);
        const count = side ? 1 : Math.ceil((ownRemaining - sideRemaining) / (mutableCommits - sideRemaining));
        if (side) sideRemaining--;
        ownRemaining -= count;
        mutableCommits--;
        const block = Math.floor((index - 1) / 24);
        const local = index - block * 24;
        const offset = block * 128;
        for (let n = 0; n < count; n++) {
          if (n === 0 && block < scale && local === 1)
            state.set(offset + 1, { ...state.get(offset + 1)!, folder: `moved/explicit-${block}` });
          else if (n === 0 && block < scale && local === 2)
            state.set(offset, { ...state.get(offset)!, folder: `moved/inferred-${block}` });
          else if (n === 0 && block < scale && local === 3) state.delete(offset + 2);
          else if (n === 0 && block < scale && local === 4)
            state.set(offset + 2, { folder: `items/item-${offset + 2}`, version: 0, explicit: true });
          else {
            const id = ordinaryIds[mutation++ % ordinaryIds.length]!;
            const item = state.get(id)!;
            state.set(id, { ...item, version: item.version + 1 });
          }
        }
        // Anchor the moved item without a visible edit.
        if (block < scale && local === 6) state.set(offset, { ...state.get(offset)!, explicit: true });
      }
      states.push(state);
      stream.push(
        Buffer.from(
          `commit refs/heads/main\nmark :${index + 1}\n` +
            `committer Workload <workload@example.invalid> ${1577836800 + index * 60} +0000\n` +
            `data ${Buffer.byteLength(`workload ${index}`)}\nworkload ${index}\n`,
        ),
      );
      for (const [n, parent] of parents.entries())
        stream.push(Buffer.from(`${n === 0 ? 'from' : 'merge'} :${parent + 1}\n`));
      stream.push(Buffer.from('deleteall\n'));
      for (const [id, item] of state) {
        file(
          `${item.folder}/info.json`,
          JSON.stringify({
            name: `Item ${id}`,
            author: 'Workload',
            tags: ['fixture'],
            description: `state ${item.version}`,
          }),
        );
        if (item.explicit) file(`${item.folder}/.meta.json`, JSON.stringify({ id: `sub-${1700000000000 + id}` }));
        file(`${item.folder}/image.png`, preview);
        const comment = Buffer.from(`item ${id} version ${item.version}`);
        const zip = Buffer.alloc(22 + comment.length);
        zip.writeUInt32LE(0x06054b50, 0);
        zip.writeUInt16LE(comment.length, 20);
        comment.copy(zip, 22);
        file(`${item.folder}/archive.zip`, zip);
      }
      stream.push(Buffer.from('\n'));
    }
    if (ownRemaining !== 0) throw new Error('Workload change distribution is inconsistent');
    const env = { ...process.env };
    for (const key of Object.keys(env)) if (key.startsWith('GIT_')) delete env[key];
    Object.assign(env, {
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
      LC_ALL: 'C',
    });
    execFileSync('git', ['-C', fixture.root, '-c', 'core.hooksPath=.no-hooks', 'fast-import', '--quiet'], {
      input: Buffer.concat(stream),
      env,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
      maxBuffer: 8 * 1024 ** 2,
    });
    return {
      source: fixture.root,
      revision: fixture.git('rev-parse', 'HEAD'),
      shape: {
        commits,
        manuscripts,
        merges,
        stateChanges,
        metadataBytes: [...metadata.values()].reduce((sum, size) => sum + size, 0),
      },
      dispose() {
        fixture.dispose();
      },
    };
  } catch (error) {
    fixture.dispose();
    throw error;
  }
}
