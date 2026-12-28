import { openDatabaseSync, type SQLiteDatabase } from "expo-sqlite";

import type { SyncRecord } from "./cloudCrypto";

/*
 * Fork (Hari, L-565, L-579): a feature's records on this phone, in a database
 * of their own. `rev` counts changes made here; per place they sync with (a
 * paired computer, the online copy), `sync` keeps how far each side has read
 * the other's. The computer does the same in `cloud_sync/records.rs`.
 */

export type SyncCursor = { pulled: number | null; pushed: number };
export type RecordChange = { kind: string; id: string; json: string | null };

export type RecordDb = {
  readRecords: () => SyncRecord[];
  /** Saves changes made here. A deletion leaves an empty marker, so it reaches the other devices too. */
  writeRecords: (changes: readonly RecordChange[], now: number) => void;
  readCursor: (place: string) => SyncCursor;
  /** What the other side hasn't seen, oldest change first, and the last change among it. */
  changesAfter: (pushed: number) => { records: SyncRecord[]; last: number };
  /**
   * Takes an answer in and moves the cursor on, together. The newer copy wins;
   * on a tie the other side's does, as it decided there. Returns the records
   * that changed here and whether some of ours still have to go.
   */
  applyReply: (
    place: string,
    sent: number,
    reply: { records: readonly SyncRecord[]; rev: number },
  ) => { taken: SyncRecord[]; pending: boolean };
  /** Tests only. */
  close: () => void;
};

type Row = { kind: string; id: string; json: string; updated_at: number; deleted: number; rev: number };

const NEXT_REV = "(SELECT COALESCE(MAX(rev), 0) + 1 FROM records)";
const PUSH_ROWS = 200;
/** One request holds at most about this many characters, well below the link's limit. */
const PUSH_CHARS = 1_500_000;

const toRecord = (row: Row): SyncRecord => ({
  kind: row.kind,
  id: row.id,
  json: row.json,
  updatedAt: row.updated_at,
  deleted: row.deleted !== 0,
});

/**
 * The records kept in `file`. `join` puts an edit made here and one made
 * elsewhere meanwhile together: the newer text plus what only the other has;
 * null keeps the newer one as it is.
 */
export function recordDb(file: string, join?: (newer: string, other: string) => string | null): RecordDb {
  let open: SQLiteDatabase | null = null;

  function db(): SQLiteDatabase {
    if (open) return open;
    const next = openDatabaseSync(file);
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

  function transaction<T>(run: (database: SQLiteDatabase) => T): T {
    const database = db();
    let result: { value: T } | undefined;
    database.withTransactionSync(() => {
      result = { value: run(database) };
    });
    if (!result) throw new Error("The records could not be saved on this phone");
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

  const held = (database: SQLiteDatabase, kind: string, id: string): Row | null =>
    database.getFirstSync<Row>("SELECT * FROM records WHERE kind = ? AND id = ?", [kind, id]);

  /** An edit made here that nobody has seen, joined with the one that came. */
  function joined(before: Row, came: SyncRecord, sent: number): SyncRecord | null {
    if (!join || before.rev <= sent || before.deleted || came.deleted) return null;
    const json = before.updated_at > came.updatedAt ? join(before.json, came.json) : join(came.json, before.json);
    return json === null ? null : { ...came, json, updatedAt: Math.max(before.updated_at, came.updatedAt) + 1 };
  }

  const readCursor = (place: string): SyncCursor =>
    db().getFirstSync<SyncCursor>("SELECT pulled, pushed FROM sync WHERE computer = ?", [place]) ?? {
      pulled: null,
      pushed: 0,
    };

  return {
    readRecords: () =>
      db().getAllSync<Row>("SELECT * FROM records WHERE deleted = 0 ORDER BY rev", []).map(toRecord),

    writeRecords(changes, now) {
      transaction((database) => {
        for (const { kind, id, json } of changes) {
          const before = held(database, kind, id);
          if (json === null && !before) continue;
          store(database, {
            kind,
            id,
            json: json ?? "{}",
            // Always later than the copy it replaces, even if a clock is behind.
            updatedAt: Math.max(now, (before?.updated_at ?? 0) + 1),
            deleted: json === null,
          });
        }
      });
    },

    readCursor,

    changesAfter(pushed) {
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
    },

    applyReply(place, sent, reply) {
      return transaction((database) => {
        const latest = (): number =>
          database.getFirstSync<{ rev: number }>("SELECT COALESCE(MAX(rev), 0) AS rev FROM records", [])?.rev ?? 0;
        // Something changed here while the request was away.
        let pending = latest() > sent;
        const taken: SyncRecord[] = [];
        for (const record of reply.records) {
          const before = held(database, record.kind, record.id);
          if (before && before.json === record.json && (before.deleted !== 0) === record.deleted) continue;
          const both = before && joined(before, record, sent);
          if (before && !both && before.updated_at > record.updatedAt) continue;
          const next = both ?? record;
          store(database, next);
          taken.push(next);
          pending ||= both !== null;
        }
        const cursor = readCursor(place);
        // Its counter went back: its records were lost or replaced, so send ours again.
        const restarted = cursor.pulled !== null && reply.rev < cursor.pulled;
        database.runSync(
          `INSERT INTO sync (computer, pulled, pushed) VALUES (?, ?, ?)
           ON CONFLICT (computer) DO UPDATE SET pulled = excluded.pulled, pushed = excluded.pushed`,
          [place, reply.rev, restarted ? 0 : pending ? sent : latest()],
        );
        return { taken, pending: pending || restarted };
      });
    },

    close() {
      open = null;
    },
  };
}
