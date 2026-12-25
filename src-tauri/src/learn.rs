//! Learn (fork, L-565): questions made by AI, answers, feedback, card
//! schedules, discussions and saved items. The meaning of a record lives in
//! TypeScript; this table only keeps JSON by kind and id.
//!
//! A paired phone keeps its own copy and trades changes with `learn.sync`: the
//! newer `updated_at` wins, deletions travel as empty marker rows, and `rev`
//! (this table's own counter) is how far a phone has read. `learn_cloud` does
//! the same with the user's own online copy.
use std::collections::{HashMap, HashSet};
use std::sync::{LazyLock, Mutex};

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::session_store::{now_millis, validate_id, SessionStore};

const KINDS: [&str; 7] = [
    "question", "attempt", "card", "talk", "saved", "example", "setting",
];
const JSON_MAX: usize = 400_000;
const BATCH_MAX: usize = 1_000;
const ID_MAX: usize = 120;
/// One reply to a phone holds at most this much, far below the link's limit.
const PAGE_BYTES: usize = 3_000_000;
const PAGE_ROWS: usize = 500;
const CHANGED_EVENT: &str = "monocode://learn-changed";
/// The next value of the table's change counter.
const NEXT_REV: &str = "(SELECT COALESCE(MAX(rev), 0) + 1 FROM learn_records)";

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LearnRecord {
    pub kind: String,
    pub id: String,
    pub json: String,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LearnPut {
    pub kind: String,
    pub id: String,
    pub json: String,
}

/// A record as the phone and the computer trade it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncRecord {
    pub kind: String,
    pub id: String,
    pub json: String,
    pub updated_at: i64,
    #[serde(default)]
    pub deleted: bool,
}

type Key = (String, String);

impl SyncRecord {
    fn key(&self) -> Key {
        (self.kind.clone(), self.id.clone())
    }
}

pub fn ensure_table(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS learn_records (
           kind TEXT NOT NULL,
           id TEXT NOT NULL,
           json TEXT NOT NULL,
           updated_at INTEGER NOT NULL,
           deleted INTEGER NOT NULL DEFAULT 0,
           rev INTEGER NOT NULL DEFAULT 0,
           PRIMARY KEY (kind, id)
         );",
    )?;
    let has_rev: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('learn_records') WHERE name = 'rev')",
        [],
        |row| row.get(0),
    )?;
    if !has_rev {
        conn.execute(
            "ALTER TABLE learn_records ADD COLUMN rev INTEGER NOT NULL DEFAULT 0",
            [],
        )?;
    }
    conn.execute(
        "CREATE INDEX IF NOT EXISTS learn_records_rev_idx ON learn_records (rev)",
        [],
    )?;
    crate::learn_cloud::ensure_table(conn)
}

fn check_key(kind: &str, id: &str) -> Result<(), String> {
    if !KINDS.contains(&kind) {
        return Err("Unknown Learn record".into());
    }
    validate_id(id, "Learn record")?;
    if id.len() > ID_MAX {
        return Err("Learn record id is too long".into());
    }
    Ok(())
}

fn check_record(kind: &str, id: &str, json: &str) -> Result<(), String> {
    check_key(kind, id)?;
    if json.len() > JSON_MAX {
        return Err("This is too long to save in Learn".into());
    }
    match serde_json::from_str::<Value>(json) {
        Ok(value) if value.is_object() => Ok(()),
        _ => Err("Learn record is not valid".into()),
    }
}

pub(crate) fn list_records(conn: &Connection) -> rusqlite::Result<Vec<LearnRecord>> {
    let mut statement = conn.prepare(
        "SELECT kind, id, json, updated_at FROM learn_records
         WHERE deleted = 0 ORDER BY updated_at, kind, id",
    )?;
    let rows = statement.query_map([], |row| {
        Ok(LearnRecord {
            kind: row.get(0)?,
            id: row.get(1)?,
            json: row.get(2)?,
            updated_at: row.get(3)?,
        })
    })?;
    rows.collect()
}

/// All or nothing, so an import never leaves half its records behind.
pub(crate) fn put_records(
    conn: &mut Connection,
    puts: &[LearnPut],
    now: i64,
) -> Result<(), String> {
    if puts.len() > BATCH_MAX {
        return Err("Too many Learn records at once".into());
    }
    for put in puts {
        check_record(&put.kind, &put.id, &put.json)?;
    }
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    for put in puts {
        tx.execute(
            &format!(
                "INSERT INTO learn_records (kind, id, json, updated_at, deleted, rev)
                 VALUES (?1, ?2, ?3, ?4, 0, {NEXT_REV})
                 ON CONFLICT(kind, id) DO UPDATE SET
                   json = excluded.json,
                   updated_at = MAX(excluded.updated_at, learn_records.updated_at + 1),
                   deleted = 0,
                   rev = excluded.rev"
            ),
            params![put.kind, put.id, put.json, now],
        )
        .map_err(|e| e.to_string())?;
    }
    tx.commit().map_err(|e| e.to_string())
}

/// Clears the text and keeps the row as a marker, so a later sync can tell
/// "deleted here" from "never seen".
fn delete_record(conn: &Connection, kind: &str, id: &str, now: i64) -> Result<(), String> {
    check_key(kind, id)?;
    conn.execute(
        &format!(
            "UPDATE learn_records
             SET json = '{{}}', deleted = 1, updated_at = MAX(?3, updated_at + 1), rev = {NEXT_REV}
             WHERE kind = ?1 AND id = ?2 AND deleted = 0"
        ),
        params![kind, id, now],
    )
    .map(|_| ())
    .map_err(|e| e.to_string())
}

/// What became of the records a phone sent.
#[derive(Debug, Default)]
struct Merged {
    /// Saved here; the phone has them already.
    taken: HashSet<Key>,
    /// Older than what is here; the phone needs this copy instead.
    refused: Vec<SyncRecord>,
}

/// Keeps the newer of each pair. A record that can't be read is passed over,
/// so one bad row never stops a phone from syncing the rest.
fn merge_records(conn: &mut Connection, incoming: &[SyncRecord]) -> Result<Merged, String> {
    if incoming.len() > BATCH_MAX {
        return Err("Too many Learn records at once".into());
    }
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let mut merged = Merged::default();
    for record in incoming {
        let json = if record.deleted { "{}" } else { &record.json };
        if check_record(&record.kind, &record.id, json).is_err() {
            continue;
        }
        let held = held_record(&tx, record).map_err(|e| e.to_string())?;
        if let Some(held) = held.filter(|held| held.updated_at >= record.updated_at) {
            if held.json != json || held.deleted != record.deleted {
                merged.refused.push(held);
            }
            continue;
        }
        store_record(&tx, record, json).map_err(|e| e.to_string())?;
        merged.taken.insert(record.key());
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(merged)
}

fn held_record(conn: &Connection, record: &SyncRecord) -> rusqlite::Result<Option<SyncRecord>> {
    conn.query_row(
        "SELECT kind, id, json, updated_at, deleted FROM learn_records
         WHERE kind = ?1 AND id = ?2",
        params![record.kind, record.id],
        sync_record,
    )
    .optional()
}

fn store_record(conn: &Connection, record: &SyncRecord, json: &str) -> rusqlite::Result<()> {
    conn.execute(
        &format!(
            "INSERT INTO learn_records (kind, id, json, updated_at, deleted, rev)
             VALUES (?1, ?2, ?3, ?4, ?5, {NEXT_REV})
             ON CONFLICT(kind, id) DO UPDATE SET
               json = excluded.json,
               updated_at = excluded.updated_at,
               deleted = excluded.deleted,
               rev = excluded.rev"
        ),
        params![
            record.kind,
            record.id,
            json,
            record.updated_at,
            record.deleted
        ],
    )
    .map(|_| ())
}

/// Takes in what the online copy sent. The newer of each pair stays, and the
/// online one on a tie, as it decided there. True when something changed.
pub(crate) fn adopt(conn: &Connection, records: &[SyncRecord]) -> Result<bool, String> {
    let mut changed = false;
    for record in records {
        let json = if record.deleted { "{}" } else { &record.json };
        if check_record(&record.kind, &record.id, json).is_err() {
            continue;
        }
        let held = held_record(conn, record).map_err(|e| e.to_string())?;
        if held.is_some_and(|held| {
            held.updated_at > record.updated_at
                || (held.json == json && held.deleted == record.deleted)
        }) {
            continue;
        }
        store_record(conn, record, json).map_err(|e| e.to_string())?;
        changed = true;
    }
    Ok(changed)
}

pub(crate) fn latest_rev(conn: &Connection) -> rusqlite::Result<i64> {
    conn.query_row(
        "SELECT COALESCE(MAX(rev), 0) FROM learn_records",
        [],
        |row| row.get(0),
    )
}

fn sync_record(row: &rusqlite::Row<'_>) -> rusqlite::Result<SyncRecord> {
    Ok(SyncRecord {
        kind: row.get(0)?,
        id: row.get(1)?,
        json: row.get(2)?,
        updated_at: row.get(3)?,
        deleted: row.get(4)?,
    })
}

pub(crate) struct Page {
    pub(crate) records: Vec<SyncRecord>,
    pub(crate) rev: i64,
    pub(crate) more: bool,
}

/// What changed after `since`, oldest change first, deletions included.
pub(crate) fn changes_since(
    conn: &Connection,
    since: i64,
    page_bytes: usize,
) -> rusqlite::Result<Page> {
    let latest = latest_rev(conn)?;
    // A counter ahead of this table's was read from another one: start over.
    let since = if since > latest { -1 } else { since };
    let mut page = Page {
        records: Vec::new(),
        rev: latest,
        more: false,
    };
    let mut bytes = 0;
    let mut last = since;
    let mut statement = conn.prepare(
        "SELECT kind, id, json, updated_at, deleted, rev FROM learn_records
         WHERE rev > ?1 ORDER BY rev, kind, id",
    )?;
    let mut rows = statement.query(params![since])?;
    while let Some(row) = rows.next()? {
        let record = sync_record(row)?;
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

/// Learn's running and failed AI work, by window.
static JOBS: LazyLock<Mutex<HashMap<String, Value>>> = LazyLock::new(Default::default);

fn all_jobs(app: &AppHandle) -> Value {
    let mut all = serde_json::Map::new();
    if let Ok(mut windows) = JOBS.lock() {
        windows.retain(|window, _| app.get_window(window).is_some());
        for jobs in windows.values() {
            for (key, job) in jobs.as_object().into_iter().flatten() {
                all.insert(key.clone(), job.clone());
            }
        }
    }
    Value::Object(all)
}

/// The window that has a job under one of these keys, so stopping it reaches
/// the right one and starting it again doesn't run it twice.
pub(crate) fn job_window(keys: &Value) -> Option<String> {
    let windows = JOBS.lock().ok()?;
    let keys: Vec<&str> = keys.as_array()?.iter().filter_map(Value::as_str).collect();
    windows
        .iter()
        .find(|(_, jobs)| keys.iter().any(|key| jobs[*key].is_object()))
        .map(|(window, _)| window.clone())
}

/// `source` is the window that made the change, which has it already.
pub(crate) fn announce(app: &AppHandle, source: Option<&str>) {
    let _ = app.emit(CHANGED_EVENT, source);
    crate::mobile_events::signal("learn.changed", json!({ "at": now_millis() }));
}

/// A change made here or by a paired phone, which the online copy lacks.
fn changed(app: &AppHandle, source: Option<&str>) {
    announce(app, source);
    crate::learn_cloud::changed(app);
}

pub(crate) fn handles(method: &str) -> bool {
    method == "learn.sync"
}

/// `learn.sync` from a paired phone: `{ since, records }` in; the changes it
/// lacks, how far it has now read, and the AI work under way out.
pub(crate) async fn handle(app: &AppHandle, params: Value) -> Result<Value, String> {
    let since = params["since"].as_i64().unwrap_or(-1);
    let incoming: Vec<SyncRecord> = match &params["records"] {
        Value::Null => Vec::new(),
        records => serde_json::from_value(records.clone())
            .map_err(|_| "Learn records are not valid".to_string())?,
    };
    let (merged, page) = crate::background_work::store(app.clone(), move |app| {
        let store: State<'_, SessionStore> = app.state();
        let mut conn = store.lock_conn()?;
        let merged = merge_records(&mut conn, &incoming)?;
        let page = changes_since(&conn, since, PAGE_BYTES).map_err(|e| e.to_string())?;
        Ok((merged, page))
    })
    .await?;
    if !merged.taken.is_empty() {
        changed(app, None);
    }
    let mut records: Vec<SyncRecord> = page
        .records
        .into_iter()
        .filter(|record| !merged.taken.contains(&record.key()))
        .collect();
    let listed: HashSet<Key> = records.iter().map(SyncRecord::key).collect();
    records.extend(
        merged
            .refused
            .into_iter()
            .filter(|record| !listed.contains(&record.key())),
    );
    Ok(json!({
        "records": records,
        "rev": page.rev,
        "more": page.more,
        "jobs": all_jobs(app),
    }))
}

/// Keeps what this window's AI work is doing, and tells connected phones.
#[tauri::command]
pub fn learn_jobs(window: tauri::Window, jobs: Value) {
    if let Ok(mut windows) = JOBS.lock() {
        windows.insert(window.label().to_owned(), jobs);
    }
    let all = all_jobs(window.app_handle());
    crate::mobile_events::signal("learn.jobs", json!({ "jobs": all }));
}

#[tauri::command]
pub async fn learn_list(app: tauri::AppHandle) -> Result<Vec<LearnRecord>, String> {
    crate::background_work::store(app, move |app| {
        let store: State<'_, SessionStore> = app.state();
        store.read(|conn| list_records(conn).map_err(|e| e.to_string()))
    })
    .await
}

#[tauri::command]
pub async fn learn_put(window: tauri::Window, records: Vec<LearnPut>) -> Result<(), String> {
    let app = window.app_handle().clone();
    crate::background_work::store(app.clone(), move |app| {
        let store: State<'_, SessionStore> = app.state();
        let mut conn = store.lock_conn()?;
        put_records(&mut conn, &records, now_millis())
    })
    .await?;
    changed(&app, Some(window.label()));
    Ok(())
}

#[tauri::command]
pub async fn learn_delete(window: tauri::Window, kind: String, id: String) -> Result<(), String> {
    let app = window.app_handle().clone();
    crate::background_work::store(app.clone(), move |app| {
        let store: State<'_, SessionStore> = app.state();
        let conn = store.lock_conn()?;
        delete_record(&conn, &kind, &id, now_millis())
    })
    .await?;
    changed(&app, Some(window.label()));
    Ok(())
}

/// An empty folder for Learn's AI calls. No project's files or rules are read,
/// and only this folder is marked as trusted for the Claude CLI.
#[tauri::command]
pub async fn learn_folder(app: tauri::AppHandle) -> Result<String, String> {
    crate::background_work::store(app, move |app| {
        let folder = app
            .path()
            .app_data_dir()
            .map_err(|e| e.to_string())?
            .join("learn");
        std::fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
        Ok(folder.to_string_lossy().into_owned())
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    fn conn() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        ensure_table(&conn).unwrap();
        conn
    }

    fn put(kind: &str, id: &str, json: &str) -> LearnPut {
        LearnPut {
            kind: kind.into(),
            id: id.into(),
            json: json.into(),
        }
    }

    #[test]
    fn saves_replaces_and_lists_records() {
        let mut conn = conn();
        ensure_table(&conn).unwrap();
        put_records(&mut conn, &[put("attempt", "a-1", r#"{"n":1}"#)], 10).unwrap();
        put_records(&mut conn, &[put("attempt", "a-1", r#"{"n":2}"#)], 20).unwrap();
        put_records(&mut conn, &[put("card", "a-1", r#"{"box":0}"#)], 30).unwrap();
        let records = list_records(&conn).unwrap();
        assert_eq!(records.len(), 2);
        assert_eq!(records[0].json, r#"{"n":2}"#);
        assert_eq!(records[0].updated_at, 20);
        assert_eq!(records[1].kind, "card");
    }

    #[test]
    fn an_edit_is_always_newer_than_the_one_before() {
        let mut conn = conn();
        put_records(&mut conn, &[put("card", "c", "{}")], 100).unwrap();
        // The clock moved back.
        put_records(&mut conn, &[put("card", "c", "{}")], 50).unwrap();
        assert_eq!(list_records(&conn).unwrap()[0].updated_at, 101);
    }

    #[test]
    fn deleting_clears_the_text_and_keeps_a_marker() {
        let mut conn = conn();
        put_records(&mut conn, &[put("saved", "s", r#"{"title":"x"}"#)], 10).unwrap();
        delete_record(&conn, "saved", "s", 20).unwrap();
        assert!(list_records(&conn).unwrap().is_empty());
        let (json, deleted, at): (String, i64, i64) = conn
            .query_row(
                "SELECT json, deleted, updated_at FROM learn_records",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .unwrap();
        assert_eq!((json.as_str(), deleted, at), ("{}", 1, 20));
        put_records(&mut conn, &[put("saved", "s", r#"{"title":"y"}"#)], 30).unwrap();
        assert_eq!(list_records(&conn).unwrap().len(), 1);
    }

    fn row(kind: &str, id: &str, json: &str, updated_at: i64) -> SyncRecord {
        SyncRecord {
            kind: kind.into(),
            id: id.into(),
            json: json.into(),
            updated_at,
            deleted: false,
        }
    }

    fn gone(kind: &str, id: &str, updated_at: i64) -> SyncRecord {
        SyncRecord {
            deleted: true,
            ..row(kind, id, "{}", updated_at)
        }
    }

    #[test]
    fn a_table_from_before_syncing_gains_the_counter() {
        let mut conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE learn_records (kind TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL,
               updated_at INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (kind, id));
             INSERT INTO learn_records (kind, id, json, updated_at) VALUES ('card', 'old', '{}', 5);
             INSERT INTO learn_records (kind, id, json, updated_at) VALUES ('card', 'old2', '{}', 6);",
        )
        .unwrap();
        ensure_table(&conn).unwrap();
        ensure_table(&conn).unwrap();
        // Even a full page keeps rows of the same number together.
        let first = changes_since(&conn, -1, 1).unwrap();
        assert_eq!((first.records.len(), first.rev, first.more), (2, 0, false));
        put_records(&mut conn, &[put("card", "new", "{}")], 10).unwrap();
        let next = changes_since(&conn, first.rev, PAGE_BYTES).unwrap();
        assert_eq!(next.records, [row("card", "new", "{}", 10)]);
    }

    #[test]
    fn the_newer_copy_wins_in_both_directions() {
        let mut conn = conn();
        put_records(
            &mut conn,
            &[
                put("card", "a", r#"{"n":1}"#),
                put("card", "b", r#"{"n":1}"#),
            ],
            100,
        )
        .unwrap();
        let merged = merge_records(
            &mut conn,
            &[
                row("card", "a", r#"{"n":2}"#, 101),
                row("card", "b", r#"{"n":0}"#, 99),
                row("card", "c", r#"{"n":3}"#, 50),
            ],
        )
        .unwrap();
        assert_eq!(merged.refused, [row("card", "b", r#"{"n":1}"#, 100)]);
        assert_eq!(merged.taken.len(), 2);
        let kept: Vec<_> = list_records(&conn)
            .unwrap()
            .into_iter()
            .map(|record| (record.id, record.json))
            .collect();
        assert!(kept.contains(&("a".into(), r#"{"n":2}"#.into())));
        assert!(kept.contains(&("b".into(), r#"{"n":1}"#.into())));
        assert!(kept.contains(&("c".into(), r#"{"n":3}"#.into())));
        // Sent again after a lost reply: nothing changes, nothing comes back.
        let again = merge_records(&mut conn, &[row("card", "a", r#"{"n":2}"#, 101)]).unwrap();
        assert!(again.taken.is_empty() && again.refused.is_empty());
    }

    #[test]
    fn deletions_travel_both_ways() {
        let mut conn = conn();
        put_records(
            &mut conn,
            &[put("saved", "s", "{}"), put("saved", "t", "{}")],
            10,
        )
        .unwrap();
        let read = changes_since(&conn, -1, PAGE_BYTES).unwrap().rev;
        delete_record(&conn, "saved", "s", 20).unwrap();
        assert_eq!(
            changes_since(&conn, read, PAGE_BYTES).unwrap().records,
            [gone("saved", "s", 20)]
        );
        // An edit made before the deletion doesn't bring it back.
        let merged = merge_records(&mut conn, &[row("saved", "s", r#"{"n":1}"#, 15)]).unwrap();
        assert_eq!(merged.refused, [gone("saved", "s", 20)]);
        merge_records(
            &mut conn,
            &[gone("saved", "t", 30), gone("saved", "unseen", 30)],
        )
        .unwrap();
        assert!(list_records(&conn).unwrap().is_empty());
    }

    #[test]
    fn a_long_history_comes_in_pages() {
        let mut conn = conn();
        let text = format!(r#"{{"a":"{}"}}"#, "x".repeat(100));
        for n in 0..5 {
            put_records(&mut conn, &[put("attempt", &format!("a{n}"), &text)], n).unwrap();
        }
        let mut since = -1;
        let mut seen = Vec::new();
        loop {
            let page = changes_since(&conn, since, 250).unwrap();
            seen.extend(page.records.iter().map(|record| record.id.clone()));
            since = page.rev;
            if !page.more {
                break;
            }
        }
        assert_eq!(seen, ["a0", "a1", "a2", "a3", "a4"]);
        // A phone that last read another computer's store starts over.
        assert_eq!(
            changes_since(&conn, 999, PAGE_BYTES).unwrap().records.len(),
            5
        );
    }

    #[test]
    fn a_bad_record_from_a_phone_is_passed_over() {
        let mut conn = conn();
        let merged = merge_records(
            &mut conn,
            &[
                row("other", "a", "{}", 1),
                row("card", "a", "[1]", 1),
                row("card", "ok", "{}", 1),
            ],
        )
        .unwrap();
        assert_eq!(merged.taken.len(), 1);
        assert_eq!(list_records(&conn).unwrap().len(), 1);
    }

    #[test]
    fn one_bad_record_saves_nothing() {
        let mut conn = conn();
        for bad in [
            put("other", "a", "{}"),
            put("card", "../a", "{}"),
            put("card", &"a".repeat(ID_MAX + 1), "{}"),
            put("card", "a", "[1]"),
            put("card", "a", "not json"),
            put(
                "card",
                "a",
                &format!("{{\"a\":\"{}\"}}", "x".repeat(JSON_MAX)),
            ),
        ] {
            assert!(put_records(&mut conn, &[put("card", "ok", "{}"), bad], 1).is_err());
        }
        assert!(list_records(&conn).unwrap().is_empty());
    }
}
