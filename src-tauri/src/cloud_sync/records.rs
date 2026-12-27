//! The record table a feature trades through the online copy: JSON by kind and
//! id, the newer `updated_at` wins, deletions stay as empty marker rows, and
//! `rev` (the table's own counter) is how far another device has read.
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

const PAGE_ROWS: usize = 500;

/// A record as devices trade it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SyncRecord {
    pub(crate) kind: String,
    pub(crate) id: String,
    pub(crate) json: String,
    pub(crate) updated_at: i64,
    #[serde(default)]
    pub(crate) deleted: bool,
}

pub(crate) struct Page {
    pub(crate) records: Vec<SyncRecord>,
    pub(crate) rev: i64,
    pub(crate) more: bool,
}

/// What became of records from the online copy.
#[derive(Debug, Default, PartialEq)]
pub(crate) struct Adopted {
    /// Something here changed.
    pub(crate) changed: bool,
    /// Two edits were joined, so the result still has to go online.
    pub(crate) joined: bool,
}

/// One feature's table.
pub(crate) struct Table {
    pub(crate) name: &'static str,
    /// Whether a record (kind, id, JSON) is one this feature can keep.
    pub(crate) accepts: fn(&str, &str, &str) -> bool,
    /// Joins an edit made here with one made elsewhere meanwhile: the newer
    /// text, plus what only the other has. None keeps the newer one as it is.
    pub(crate) join: Option<fn(&str, &str) -> Option<String>>,
}

impl Table {
    pub(crate) fn ensure(&self, conn: &Connection) -> rusqlite::Result<()> {
        let name = self.name;
        conn.execute_batch(&format!(
            "CREATE TABLE IF NOT EXISTS {name} (
               kind TEXT NOT NULL,
               id TEXT NOT NULL,
               json TEXT NOT NULL,
               updated_at INTEGER NOT NULL,
               deleted INTEGER NOT NULL DEFAULT 0,
               rev INTEGER NOT NULL DEFAULT 0,
               PRIMARY KEY (kind, id)
             );
             CREATE INDEX IF NOT EXISTS {name}_rev_idx ON {name} (rev);"
        ))
    }

    /// The next value of the table's change counter.
    pub(crate) fn next_rev(&self) -> String {
        format!("(SELECT COALESCE(MAX(rev), 0) + 1 FROM {})", self.name)
    }

    pub(crate) fn held(
        &self,
        conn: &Connection,
        kind: &str,
        id: &str,
    ) -> rusqlite::Result<Option<(SyncRecord, i64)>> {
        conn.query_row(
            &format!(
                "SELECT kind, id, json, updated_at, deleted, rev FROM {}
                 WHERE kind = ?1 AND id = ?2",
                self.name
            ),
            params![kind, id],
            |row| Ok((read(row)?, row.get(5)?)),
        )
        .optional()
    }

    pub(crate) fn store(&self, conn: &Connection, record: &SyncRecord) -> rusqlite::Result<()> {
        conn.execute(
            &format!(
                "INSERT INTO {} (kind, id, json, updated_at, deleted, rev)
                 VALUES (?1, ?2, ?3, ?4, ?5, {})
                 ON CONFLICT(kind, id) DO UPDATE SET
                   json = excluded.json,
                   updated_at = excluded.updated_at,
                   deleted = excluded.deleted,
                   rev = excluded.rev",
                self.name,
                self.next_rev()
            ),
            params![
                record.kind,
                record.id,
                if record.deleted { "{}" } else { &record.json },
                record.updated_at,
                record.deleted
            ],
        )
        .map(|_| ())
    }

    /// Takes in what the online copy sent. The newer of each pair stays, and
    /// the online one on a tie, as it decided there. `sent` is how far this
    /// table was sent before: a row past it holds an edit nobody has seen.
    pub(crate) fn adopt(
        &self,
        conn: &Connection,
        records: &[SyncRecord],
        sent: i64,
    ) -> Result<Adopted, String> {
        let mut adopted = Adopted::default();
        for record in records {
            let json = if record.deleted { "{}" } else { &record.json };
            if !(self.accepts)(&record.kind, &record.id, json) {
                continue;
            }
            let held = self
                .held(conn, &record.kind, &record.id)
                .map_err(|e| e.to_string())?;
            let mut next = SyncRecord {
                json: json.to_owned(),
                ..record.clone()
            };
            if let Some((held, rev)) = held {
                if held.json == json && held.deleted == record.deleted {
                    continue;
                }
                let ours_first = held.updated_at > record.updated_at;
                let joined = self
                    .join
                    .filter(|_| rev > sent && !held.deleted && !record.deleted)
                    .and_then(|join| {
                        if ours_first {
                            join(&held.json, json)
                        } else {
                            join(json, &held.json)
                        }
                    });
                if let Some(joined) = joined {
                    next.json = joined;
                    next.updated_at = held.updated_at.max(record.updated_at) + 1;
                    adopted.joined = true;
                } else if ours_first {
                    continue;
                }
            }
            self.store(conn, &next).map_err(|e| e.to_string())?;
            adopted.changed = true;
        }
        Ok(adopted)
    }

    pub(crate) fn latest_rev(&self, conn: &Connection) -> rusqlite::Result<i64> {
        conn.query_row(
            &format!("SELECT COALESCE(MAX(rev), 0) FROM {}", self.name),
            [],
            |row| row.get(0),
        )
    }

    /// What changed after `since`, oldest change first, deletions included.
    pub(crate) fn changes_since(
        &self,
        conn: &Connection,
        since: i64,
        page_bytes: usize,
    ) -> rusqlite::Result<Page> {
        let latest = self.latest_rev(conn)?;
        // A counter ahead of this table's was read from another one: start over.
        let since = if since > latest { -1 } else { since };
        let mut page = Page {
            records: Vec::new(),
            rev: latest,
            more: false,
        };
        let mut bytes = 0;
        let mut last = since;
        let mut statement = conn.prepare(&format!(
            "SELECT kind, id, json, updated_at, deleted, rev FROM {}
             WHERE rev > ?1 ORDER BY rev, kind, id",
            self.name
        ))?;
        let mut rows = statement.query(params![since])?;
        while let Some(row) = rows.next()? {
            let record = read(row)?;
            let rev: i64 = row.get(5)?;
            bytes += record.json.len();
            // Rows from before the counter share one number, so a page never ends
            // between two rows of the same one.
            let full = page.records.len() >= PAGE_ROWS || bytes > page_bytes;
            if full && rev != last && !page.records.is_empty() {
                page.rev = last;
                page.more = true;
                break;
            }
            last = rev;
            page.records.push(record);
        }
        Ok(page)
    }
}

fn read(row: &rusqlite::Row<'_>) -> rusqlite::Result<SyncRecord> {
    Ok(SyncRecord {
        kind: row.get(0)?,
        id: row.get(1)?,
        json: row.get(2)?,
        updated_at: row.get(3)?,
        deleted: row.get(4)?,
    })
}
