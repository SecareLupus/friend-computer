import { appendFile, mkdir, open, readFile, rename, truncate } from "node:fs/promises";
import { join } from "node:path";
import { apply, migrateState, type Action, type GameState, type StateStore } from "@friend-computer/core";

/**
 * A game on disk (D21): an append-only action log plus periodic snapshots.
 *
 *   <dir>/snapshot.json   {"seq":n,"state":{…}}, written atomically (temp file + rename)
 *   <dir>/actions.jsonl   one {"seq":n,"action":{…}} per line, fsynced before delivery
 *
 * A new game writes its initial state (with the seeded RNG) as snapshot 0. Loading reads
 * the snapshot and replays later actions through the engine; replay is exact because the
 * RNG lives in the state. A crash mid-append leaves at most one partial last line, which
 * is dropped: only the action being written is lost, and it was never delivered.
 */
export interface DiskStore extends StateStore {
  readonly dir: string;
  /** Write a snapshot now (e.g. on shutdown). */
  snapshot(): Promise<void>;
}

export interface DiskStoreOptions {
  /** Snapshot after this many actions. */
  readonly snapshotEvery?: number;
  readonly warn?: (message: string) => void;
}

interface LogEntry {
  readonly seq: number;
  readonly action: Action;
}

export async function openDiskStore(dir: string, options: DiskStoreOptions = {}): Promise<DiskStore> {
  const snapshotEvery = options.snapshotEvery ?? 50;
  const warn = options.warn ?? ((m: string) => console.warn(m));
  await mkdir(dir, { recursive: true });
  const logPath = join(dir, "actions.jsonl");
  const snapPath = join(dir, "snapshot.json");

  let seq = 0;
  let snapshotSeq = -1;
  let latest: GameState | undefined;

  async function writeSnapshot(): Promise<void> {
    if (!latest || snapshotSeq === seq) return;
    const tmp = `${snapPath}.tmp`;
    const fh = await open(tmp, "w");
    try {
      await fh.writeFile(JSON.stringify({ seq, state: latest }));
      await fh.sync();
    } finally {
      await fh.close();
    }
    await rename(tmp, snapPath);
    snapshotSeq = seq;
  }

  async function load(): Promise<GameState | undefined> {
    const snap = await readIfExists(snapPath);
    if (snap === undefined) {
      if ((await readIfExists(logPath)) !== undefined) throw new Error(`${logPath} exists but ${snapPath} is missing`);
      return undefined;
    }
    const parsed = JSON.parse(snap) as { seq: number; state: unknown };
    const migrated = migrateState(parsed.state);
    if (typeof migrated === "string") throw new Error(`cannot load ${snapPath}: ${migrated}`);
    let state = migrated;
    seq = snapshotSeq = parsed.seq;

    const log = (await readIfExists(logPath)) ?? "";
    // Every complete entry ends with "\n"; anything after the last newline is partial.
    const lines = log.split("\n");
    const complete = lines.slice(0, -1);
    const tail = lines.at(-1) ?? "";
    const entries: LogEntry[] = complete.map((line, i) => {
      try {
        return JSON.parse(line) as LogEntry;
      } catch {
        throw new Error(`${logPath}: corrupt entry on line ${String(i + 1)}`);
      }
    });
    if (tail !== "") {
      // Interrupted append: drop it. It was never delivered (the host commits first).
      warn(`${logPath}: dropping a partial last entry (interrupted write)`);
      await truncate(logPath, Buffer.byteLength(log) - Buffer.byteLength(tail));
    }
    for (const entry of entries) {
      if (entry.seq <= seq) continue;
      if (entry.seq !== seq + 1) throw new Error(`${logPath}: expected entry ${String(seq + 1)}, found ${String(entry.seq)}`);
      const result = apply(state, entry.action);
      if (!result.ok) throw new Error(`${logPath}: entry ${String(entry.seq)} no longer applies: ${result.error}`);
      state = result.state;
      seq = entry.seq;
    }
    latest = state;
    return state;
  }

  return {
    dir,
    load,
    async initialize(state) {
      seq = 0;
      latest = state;
      await writeSnapshot();
    },
    async commit(action, state) {
      const next = seq + 1;
      const fh = await open(logPath, "a");
      try {
        await fh.appendFile(`${JSON.stringify({ seq: next, action })}\n`);
        await fh.sync();
      } finally {
        await fh.close();
      }
      seq = next;
      latest = state;
      if (seq - snapshotSeq >= snapshotEvery) await writeSnapshot();
    },
    snapshot: writeSnapshot,
  };
}

async function readIfExists(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

/** Test helper: simulate a crash mid-append. */
export async function appendRaw(dir: string, text: string): Promise<void> {
  await appendFile(join(dir, "actions.jsonl"), text);
}
