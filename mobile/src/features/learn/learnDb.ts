import { openDatabaseSync, type SQLiteDatabase } from "expo-sqlite";

/*
 * Fork (Hari, L-565): Learn's records on this phone, in a database of their
 * own, so questions, cards and answers work without the computer. `rev` counts
 * changes made here; per paired computer, `sync` keeps how far each side has
 * read the other's.
 */

/** A record as the phone and the computer trade it (`learn.sync`). */
export type SyncRecord = {
  kind: string;
  id: string;
  json: string;
  updatedAt: number;
  deleted: boolean;
};

export type SyncCursor = { pulled: number | null; pushed: number };

type Row = { kind: string; id: string; json: string; updated_at: number; deleted: number; rev: number };

const NEXT_REV = "(SELECT COALESCE(MAX(rev), 0) + 1 FROM records)";
const PUSH_ROWS = 200;
/** One request holds at most about this many characters, well below the link's limit. */
const PUSH_CHARS = 1_500_000;

let open: SQLiteDatabase | null = null;

function db(): SQLiteDatabase {
  if (open) return open;
  const next = openDatabaseSync("hari-learn.db");
  next.execSync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS records (
      kind TEXT NOT NULL,
      id TEXT NOT NULL,
      json TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      deleted INTEGER NOT NULL DEFAULT 0,
      rev INTEGER NOT NULL,
      PRIMARY KEY (kind, id)
    );
    CREATE INDEX IF NOT EXISTS records_rev ON records (rev);
    CREATE TABLE IF NOT EXISTS sync (
      computer TEXT PRIMARY KEY,
      pulled INTEGER,
      pushed INTEGER NOT NULL DEFAULT 0
    );
  `);
  open = next;
  return next;
}

const toRecord = (row: Row): SyncRecord => ({
  kind: row.kind,
  id: row.id,
  json: row.json,
  updatedAt: row.updated_at,
  deleted: row.deleted !== 0,
});

function transaction<T>(run: (database: SQLiteDatabase) => T): T {
  const database = db();
  let result: { value: T } | undefined;
  database.withTransactionSync(() => {
    result = { value: run(database) };
  });
  if (!result) throw new Error("Learn's records could not be saved");
  return result.value;
}

function store(database: SQLiteDatabase, record: SyncRecord): void {
  database.runSync(
    `INSERT INTO records (kind, id, json, updated_at, deleted, rev)
     VALUES (?, ?, ?, ?, ?, ${NEXT_REV})
     ON CONFLICT (kind, id) DO UPDATE SET
       json = excluded.json,
       updated_at = excluded.updated_at,
       deleted = excluded.deleted,
       rev = excluded.rev`,
    [record.kind, record.id, record.json, record.updatedAt, record.deleted ? 1 : 0],
  );
}

function held(database: SQLiteDatabase, kind: string, id: string): SyncRecord | null {
  const row = database.getFirstSync<Row>("SELECT * FROM records WHERE kind = ? AND id = ?", [kind, id]);
  return row ? toRecord(row) : null;
}

export function readRecords(): SyncRecord[] {
  return db()
    .getAllSync<Row>("SELECT * FROM records WHERE deleted = 0 ORDER BY rev", [])
    .map(toRecord);
}

/** Saves changes made here. A deletion leaves an empty marker, so it reaches the computer too. */
export function writeRecords(
  changes: readonly { kind: string; id: string; json: string | null }[],
  now: number,
): void {
  transaction((database) => {
    for (const { kind, id, json } of changes) {
      const before = held(database, kind, id);
      if (json === null && !before) continue;
      store(database, {
        kind,
        id,
        json: json ?? "{}",
        // Always later than the copy it replaces, even if a clock is behind.
        updatedAt: Math.max(now, (before?.updatedAt ?? 0) + 1),
        deleted: json === null,
      });
    }
  });
}

export function readCursor(computer: string): SyncCursor {
  return (
    db().getFirstSync<SyncCursor>("SELECT pulled, pushed FROM sync WHERE computer = ?", [computer]) ?? {
      pulled: null,
      pushed: 0,
    }
  );
}

/** What this computer hasn't seen, oldest change first, and the last change among it. */
export function changesAfter(pushed: number): { records: SyncRecord[]; last: number } {
  const rows = db().getAllSync<Row>("SELECT * FROM records WHERE rev > ? ORDER BY rev LIMIT ?", [
    pushed,
    PUSH_ROWS,
  ]);
  const records: SyncRecord[] = [];
  let last = pushed;
  let size = 0;
  for (const row of rows) {
    size += row.json.length;
    if (records.length && size > PUSH_CHARS) break;
    records.push(toRecord(row));
    last = row.rev;
  }
  return { records, last };
}

/**
 * Takes in a computer's answer and moves its cursor on, together. The newer
 * copy wins; on a tie the computer's does, as it decided there. Returns the
 * records that changed here and whether some of ours still have to go.
 */
export function applyReply(
  computer: string,
  sent: number,
  reply: { records: readonly SyncRecord[]; rev: number },
): { taken: SyncRecord[]; pending: boolean } {
  return transaction((database) => {
    const latest = (): number =>
      database.getFirstSync<{ rev: number }>("SELECT COALESCE(MAX(rev), 0) AS rev FROM records", [])?.rev ?? 0;
    // Something changed here while the request was away.
    const pending = latest() > sent;
    const taken: SyncRecord[] = [];
    for (const record of reply.records) {
      const before = held(database, record.kind, record.id);
      if (before && before.updatedAt > record.updatedAt) continue;
      if (before && before.json === record.json && before.deleted === record.deleted) continue;
      store(database, record);
      taken.push(record);
    }
    const cursor = readCursor(computer);
    // Its counter went back: its records were lost or replaced, so send ours again.
    const restarted = cursor.pulled !== null && reply.rev < cursor.pulled;
    database.runSync(
      `INSERT INTO sync (computer, pulled, pushed) VALUES (?, ?, ?)
       ON CONFLICT (computer) DO UPDATE SET pulled = excluded.pulled, pushed = excluded.pushed`,
      [computer, reply.rev, restarted ? 0 : pending ? sent : latest()],
    );
    return { taken, pending: pending || restarted };
  });
}

/** Tests only. */
export function closeLearnDb(): void {
  open = null;
}
