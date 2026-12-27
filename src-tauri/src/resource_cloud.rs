//! Resources in the online copy (fork, L-578). The files in the library folder
//! stay the main copy; `resource_records` mirrors them for `cloud_sync`.
//!
//! `resource_disk` remembers each item as it was last written or read here.
//! That tells an edit made in the folder from one that came from another
//! device and still has to be written, also after a crash in between.
//!
//! Only Delete in Hari deletes on other devices. A folder that is just missing
//! (a drive that isn't there, a tidy-up by hand) is left alone.
use std::collections::{BTreeSet, HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, Instant};

use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter};

use crate::cloud_sync::records::{SyncRecord, Table};
use crate::cloud_sync::{self, with_store, Fault, Files, Left, Space, SpaceFiles};
use crate::resource_library::{
    list_items, safe_file_name, trash_item, valid_id, write_atomic, write_item, ITEMS,
    LOCAL_ONLY_BYTES, WRITES,
};
use crate::session_store::now_millis;

const KIND: &str = "resources/item";
/// About 530,000 characters once locked, below the server's 700,000.
const JSON_MAX: usize = 400_000;
const CHANGED_EVENT: &str = "monocode://resources-changed";
/// Files get this long in one round; then the other features have a turn.
const ROUND: Duration = Duration::from_secs(40);
/// A file nobody has sent yet is asked for again after this.
const ASK_AGAIN: Duration = Duration::from_secs(600);

static TABLE: Table = Table {
    name: "resource_records",
    accepts: accepts_record,
    join: Some(join_comments),
};

/// Resources' plug for the online copy.
pub(crate) static SPACE: Space = Space {
    id: "resources",
    table: &TABLE,
    collect: Some(collect),
    arrived: collect,
    files: Some(SpaceFiles {
        send: send_files,
        fetch: fetch_files,
    }),
};

pub(crate) fn ensure_tables(conn: &Connection) -> rusqlite::Result<()> {
    TABLE.ensure(conn)?;
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS resource_disk (id TEXT PRIMARY KEY, hash TEXT NOT NULL);
         CREATE TABLE IF NOT EXISTS resource_files (id TEXT PRIMARY KEY, copy TEXT NOT NULL);
         CREATE TABLE IF NOT EXISTS resource_root (
           id INTEGER PRIMARY KEY CHECK (id = 1),
           path TEXT NOT NULL
         );",
    )
}

fn accepts_record(kind: &str, id: &str, json: &str) -> bool {
    if kind != KIND || !valid_id(id) || json.len() > JSON_MAX {
        return false;
    }
    match serde_json::from_str::<Value>(json) {
        // A deletion is an empty marker.
        Ok(Value::Object(fields)) if fields.is_empty() => true,
        Ok(value) => value["item"]["id"].as_str() == Some(id) && value["notes"].is_string(),
        Err(_) => false,
    }
}

/// The newer item, with the comments only the other one has.
fn join_comments(newer: &str, other: &str) -> Option<String> {
    let mut newer: Value = serde_json::from_str(newer).ok()?;
    let other: Value = serde_json::from_str(other).ok()?;
    let mut comments = newer["item"]["comments"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    let known: HashSet<String> = comments
        .iter()
        .filter_map(|comment| comment["id"].as_str().map(str::to_owned))
        .collect();
    let before = comments.len();
    comments.extend(
        other["item"]["comments"]
            .as_array()?
            .iter()
            .filter(|comment| comment["id"].as_str().is_some_and(|id| !known.contains(id)))
            .cloned(),
    );
    if comments.len() == before {
        return None;
    }
    comments.sort_by_key(|comment| comment["at"].as_i64().unwrap_or(0));
    newer["item"]["comments"] = Value::Array(comments);
    Some(newer.to_string())
}

/// One spelling per content, whatever order a device wrote the fields in.
fn hash(json: &str) -> String {
    let text = serde_json::from_str::<Value>(json)
        .map(|value| value.to_string())
        .unwrap_or_default();
    format!("{:x}", Sha256::digest(text.as_bytes()))
}

/// An item as it is in the folder.
struct OnDisk {
    json: String,
    updated_at: i64,
}

fn read_disk(root: &Path) -> HashMap<String, OnDisk> {
    list_items(root)
        .into_iter()
        .filter_map(|record| {
            let id = record.item["id"].as_str()?.to_owned();
            let updated_at = record.item["updatedAt"].as_f64().unwrap_or(0.0) as i64;
            let notes = if record.notes.trim().is_empty() {
                ""
            } else {
                &record.notes
            };
            let json = json!({ "item": record.item, "notes": notes }).to_string();
            Some((id, OnDisk { json, updated_at }))
        })
        .collect()
}

#[derive(Debug, PartialEq)]
enum Write {
    Item(String),
    Trash,
}

/// What brings one item's folder and its record together.
#[derive(Debug, Default, PartialEq)]
struct Step {
    /// The record, as (JSON, time), when the folder has something new.
    store: Option<(String, i64)>,
    write: Option<Write>,
    /// What the folder holds afterwards; None when the item isn't there.
    seen: Option<String>,
}

fn settle(disk: Option<&OnDisk>, row: Option<&SyncRecord>, seen: Option<&str>) -> Step {
    let Some(disk) = disk else {
        return match row.filter(|row| !row.deleted) {
            None => Step::default(),
            // It was here and its folder went by hand.
            Some(row) if seen == Some(&hash(&row.json)) => Step {
                seen: seen.map(str::to_owned),
                ..Step::default()
            },
            Some(row) => take(&row.json),
        };
    };
    let now = hash(&disk.json);
    let unchanged = seen == Some(&now);
    let keep = |store| Step {
        store,
        write: None,
        seen: Some(now.clone()),
    };
    let Some(row) = row else {
        return keep(Some((disk.json.clone(), disk.updated_at)));
    };
    if row.deleted {
        return if !unchanged && disk.updated_at > row.updated_at {
            // Edited here after it was deleted elsewhere: the edit wins.
            keep(Some((disk.json.clone(), disk.updated_at)))
        } else {
            Step {
                write: Some(Write::Trash),
                ..Step::default()
            }
        };
    }
    let online = hash(&row.json);
    if online == now {
        return keep(None);
    }
    if unchanged {
        return take(&row.json);
    }
    // Edited here. When nothing came from elsewhere meanwhile, that's all.
    if seen == Some(&online) {
        return keep(Some((
            disk.json.clone(),
            disk.updated_at.max(row.updated_at + 1),
        )));
    }
    if disk.updated_at < row.updated_at {
        return match join_comments(&row.json, &disk.json) {
            Some(joined) => Step {
                store: Some((joined.clone(), row.updated_at + 1)),
                ..take(&joined)
            },
            None => take(&row.json),
        };
    }
    let at = disk.updated_at.max(row.updated_at + 1);
    match join_comments(&disk.json, &row.json) {
        Some(joined) => Step {
            store: Some((joined.clone(), at)),
            ..take(&joined)
        },
        None => keep(Some((disk.json.clone(), at))),
    }
}

fn take(json: &str) -> Step {
    Step {
        store: None,
        write: Some(Write::Item(json.to_owned())),
        seen: Some(hash(json)),
    }
}

/// The first item too long to sync, to say so.
static LONG: Mutex<Option<String>> = Mutex::new(None);

type Known = (HashMap<String, SyncRecord>, HashMap<String, String>);

fn read_known(conn: &Connection) -> rusqlite::Result<Known> {
    let rows = TABLE
        .changes_since(conn, -1, usize::MAX)
        .map(|page| page.records)?;
    let mut statement = conn.prepare("SELECT id, hash FROM resource_disk")?;
    let seen = statement
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
        .collect::<rusqlite::Result<_>>()?;
    Ok((
        rows.into_iter().map(|row| (row.id.clone(), row)).collect(),
        seen,
    ))
}

/// Works out a step for every item and writes the folder's part. The caller
/// holds `WRITES` and saves the rest with `save_steps`.
fn settle_folder(root: &Path, (rows, seen): &Known) -> Result<Vec<(String, Step)>, String> {
    let disk = read_disk(root);
    let ids: BTreeSet<&String> = disk.keys().chain(rows.keys()).chain(seen.keys()).collect();
    let mut steps = Vec::new();
    let mut long = None;
    for id in ids {
        let mut step = settle(disk.get(id), rows.get(id), seen.get(id).map(String::as_str));
        if step
            .store
            .as_ref()
            .is_some_and(|(json, _)| json.len() > JSON_MAX)
        {
            long = long.or_else(|| disk.get(id).map(|item| title_of(&item.json)));
            continue;
        }
        let written = match &step.write {
            Some(Write::Trash) => trash_item(root, id),
            Some(Write::Item(json)) => write_json(root, json),
            None => Ok(()),
        };
        if let Err(error) = written {
            // Tried again the next time, as `resource_disk` still says so.
            eprintln!("monocode: online sync couldn't save a resource: {error}");
            step.write = None;
            step.seen = seen.get(id).cloned();
        }
        if step.store.is_some() || step.write.is_some() || step.seen != seen.get(id).cloned() {
            steps.push((id.clone(), step));
        }
    }
    if let Ok(mut held) = LONG.lock() {
        *held = long;
    }
    Ok(steps)
}

fn title_of(json: &str) -> String {
    serde_json::from_str::<Value>(json)
        .ok()
        .and_then(|value| value["item"]["title"].as_str().map(str::to_owned))
        .unwrap_or_default()
        .chars()
        .take(80)
        .collect()
}

fn write_json(root: &Path, json: &str) -> Result<(), String> {
    let value: Value = serde_json::from_str(json).map_err(|e| e.to_string())?;
    write_item(root, &value["item"], value["notes"].as_str().unwrap_or("")).map(|_| ())
}

fn save_steps(conn: &mut Connection, steps: &[(String, Step)]) -> rusqlite::Result<()> {
    let tx = conn.transaction()?;
    for (id, step) in steps {
        if let Some((json, updated_at)) = &step.store {
            TABLE.store(
                &tx,
                &SyncRecord {
                    kind: KIND.into(),
                    id: id.clone(),
                    json: json.clone(),
                    updated_at: *updated_at,
                    deleted: false,
                },
            )?;
        }
        match &step.seen {
            Some(hash) => tx.execute(
                "INSERT OR REPLACE INTO resource_disk (id, hash) VALUES (?1, ?2)",
                params![id, hash],
            )?,
            None => tx.execute("DELETE FROM resource_disk WHERE id = ?1", params![id])?,
        };
    }
    tx.commit()
}

fn read_root(conn: &Connection) -> rusqlite::Result<Option<PathBuf>> {
    conn.query_row("SELECT path FROM resource_root WHERE id = 1", [], |row| {
        row.get::<_, String>(0).map(PathBuf::from)
    })
    .optional()
}

fn root_of(app: &AppHandle) -> Result<PathBuf, String> {
    with_store(app, |conn| read_root(conn).map_err(Fault::said))
        .ok()
        .flatten()
        .ok_or_else(|| "Open Resources once on this computer, then sync again.".into())
}

fn stored<T>(
    app: &AppHandle,
    work: impl FnOnce(&mut Connection) -> rusqlite::Result<T>,
) -> Result<T, String> {
    use tauri::Manager;
    let store: tauri::State<'_, crate::session_store::SessionStore> = app.state();
    let mut conn = store.lock_conn()?;
    work(&mut conn).map_err(|e| e.to_string())
}

/// Brings the folder and the records together, in both directions.
fn collect(app: &AppHandle) -> Result<(), String> {
    let root = root_of(app)?;
    let wrote = {
        let _writes = WRITES.lock().map_err(|e| e.to_string())?;
        let known = stored(app, |conn| read_known(conn))?;
        let steps = settle_folder(&root, &known)?;
        stored(app, |conn| save_steps(conn, &steps))?;
        steps.iter().any(|(_, step)| step.write.is_some())
    };
    if wrote {
        announce(app);
    }
    Ok(())
}

fn announce(app: &AppHandle) {
    let _ = app.emit(CHANGED_EVENT, ());
}

/// Leaves a marker for a deleted item, so it goes on the other devices too.
fn mark_deleted(conn: &Connection, id: &str, now: i64) -> rusqlite::Result<()> {
    if let Some((held, _)) = TABLE.held(conn, KIND, id)? {
        if !held.deleted {
            TABLE.store(
                conn,
                &SyncRecord {
                    updated_at: now.max(held.updated_at + 1),
                    deleted: true,
                    ..held
                },
            )?;
        }
    }
    conn.execute("DELETE FROM resource_disk WHERE id = ?1", params![id])
        .map(|_| ())
}

/// An item was deleted in Hari. The caller holds `WRITES`.
pub(crate) fn deleted(app: &AppHandle, id: &str) -> Result<(), String> {
    stored(app, |conn| mark_deleted(conn, id, now_millis()))
}

/// Something in the library changed.
pub(crate) fn changed(app: &AppHandle) {
    cloud_sync::changed(app, &SPACE);
}

/// The library folder in use. Another folder is another library: it takes in
/// everything online, and what it holds goes there.
pub(crate) fn use_root(app: &AppHandle, root: &Path) -> Result<(), String> {
    let path = root.to_string_lossy().into_owned();
    let known = stored(app, |conn| read_root(conn))?;
    if known.as_deref() == Some(root) {
        return Ok(());
    }
    if known.is_none() {
        return stored(app, |conn| save_root(conn, &path));
    }
    cloud_sync::between(app, &SPACE, move |app| {
        stored(app, |conn| save_root(conn, &path))
    });
    Ok(())
}

fn save_root(conn: &mut Connection, path: &str) -> rusqlite::Result<()> {
    let tx = conn.transaction()?;
    tx.execute(
        "INSERT OR REPLACE INTO resource_root (id, path) VALUES (1, ?1)",
        params![path],
    )?;
    tx.execute("DELETE FROM resource_records", [])?;
    tx.execute("DELETE FROM resource_disk", [])?;
    cloud_sync::start_over(&tx, SPACE.id)?;
    tx.commit()
}

/// A picture, video or other file of an item.
#[derive(Debug, Clone, PartialEq)]
struct Media {
    item: String,
    file: String,
    /// Its name online. The size is part of it, so a replaced file is a new one.
    id: String,
}

impl Media {
    fn path(&self, root: &Path) -> PathBuf {
        root.join(ITEMS).join(&self.item).join(&self.file)
    }
}

/// The files that belong online. Larger ones stay on their own computer.
fn media_of(row: &SyncRecord) -> Vec<Media> {
    let value: Value = serde_json::from_str(&row.json).unwrap_or_default();
    let list = value["item"]["media"].as_array().cloned();
    list.unwrap_or_default()
        .iter()
        .filter_map(|media| {
            let file = media["file"].as_str()?;
            let bytes = media["bytes"].as_u64()?;
            // Another device wrote this name, so it has to be a plain one.
            let own = ["item.json", "notes.md"]
                .iter()
                .any(|own| file.eq_ignore_ascii_case(own));
            let plain = !own && safe_file_name(file) == file;
            let small = bytes <= LOCAL_ONLY_BYTES && media["localOnly"] != json!(true);
            (plain && small).then(|| Media {
                item: row.id.clone(),
                file: file.to_owned(),
                id: format!("resources/{}/{file}\n{bytes}", row.id),
            })
        })
        .collect()
}

fn wanted(app: &AppHandle) -> Result<Vec<Media>, String> {
    let (rows, _) = stored(app, |conn| read_known(conn))?;
    let mut rows: Vec<SyncRecord> = rows.into_values().filter(|row| !row.deleted).collect();
    // The newest first: they are looked at first.
    rows.sort_by_key(|row| std::cmp::Reverse(row.updated_at));
    Ok(rows.iter().flat_map(media_of).collect())
}

/// The files known to be in this online copy.
fn online(app: &AppHandle, copy: &str) -> Result<HashSet<String>, String> {
    stored(app, |conn| {
        conn.prepare("SELECT id FROM resource_files WHERE copy = ?1")?
            .query_map(params![copy], |row| row.get(0))?
            .collect()
    })
}

fn note_online(app: &AppHandle, copy: &str, id: &str) -> Result<(), String> {
    stored(app, |conn| {
        conn.execute(
            "INSERT OR REPLACE INTO resource_files (id, copy) VALUES (?1, ?2)",
            params![id, copy],
        )
        .map(|_| ())
    })
}

fn send_files(app: &AppHandle, files: &Files<'_>) -> Result<Left, Fault> {
    let started = Instant::now();
    let root = root_of(app)?;
    let wanted = wanted(app)?;
    let there = online(app, files.copy)?;
    for media in wanted.iter().filter(|media| !there.contains(&media.id)) {
        let path = media.path(&root);
        // Replaced by hand with a large one, or not on this computer (yet).
        if !std::fs::metadata(&path).is_ok_and(|meta| meta.len() <= LOCAL_ONLY_BYTES) {
            continue;
        }
        if started.elapsed() > ROUND {
            return Ok(Left::More);
        }
        let Ok(content) = std::fs::read(&path) else {
            continue;
        };
        files.put(&media.id, content)?;
        note_online(app, files.copy, &media.id)?;
    }
    let keep: HashSet<&String> = wanted.iter().map(|media| &media.id).collect();
    let gone: Vec<String> = there.into_iter().filter(|id| !keep.contains(id)).collect();
    if !gone.is_empty() {
        files.drop(&gone)?;
        stored(app, |conn| {
            for id in &gone {
                conn.execute("DELETE FROM resource_files WHERE id = ?1", params![id])?;
            }
            Ok(())
        })?;
    }
    Ok(Left::Nothing)
}

/// Files asked for and not online, by when.
static MISSED: LazyLock<Mutex<HashMap<String, Instant>>> = LazyLock::new(Default::default);

fn fetch_files(app: &AppHandle, files: &Files<'_>) -> Result<Left, Fault> {
    let started = Instant::now();
    let root = root_of(app)?;
    let mut came = false;
    let mut done = Ok(Left::Nothing);
    for media in wanted(app)? {
        let path = media.path(&root);
        // An item whose folder was removed by hand gets no files either.
        if path.exists() || !path.parent().is_some_and(Path::exists) {
            continue;
        }
        let asked = MISSED.lock().map_err(Fault::said)?.get(&media.id).copied();
        if asked.is_some_and(|at| at.elapsed() < ASK_AGAIN) {
            continue;
        }
        if started.elapsed() > ROUND {
            done = Ok(Left::More);
            break;
        }
        match files.get(&media.id) {
            Ok(Some(content)) => {
                write_atomic(&path, &content)?;
                note_online(app, files.copy, &media.id)?;
                came = true;
            }
            Ok(None) => {
                let mut missed = MISSED.lock().map_err(Fault::said)?;
                missed.insert(media.id, Instant::now());
            }
            Err(fault) => {
                done = Err(fault);
                break;
            }
        }
    }
    if came {
        announce(app);
    }
    let long = LONG.lock().map_err(Fault::said)?.clone();
    match (done, long) {
        (Ok(Left::Nothing), Some(title)) => Err(Fault::Said(format!(
            "“{title}” is too long to sync, so it stays on this computer. Everything else is synced."
        ))),
        (done, _) => done,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const ID: &str = "abc123-one";

    fn item(title: &str, at: i64, comments: &[(&str, i64)]) -> String {
        let comments: Vec<Value> = comments
            .iter()
            .map(|(id, at)| json!({ "id": id, "text": id, "at": at }))
            .collect();
        json!({
            "item": { "id": ID, "title": title, "comments": comments, "updatedAt": at },
            "notes": "",
        })
        .to_string()
    }

    fn row(json: &str, updated_at: i64) -> SyncRecord {
        SyncRecord {
            kind: KIND.into(),
            id: ID.into(),
            json: json.into(),
            updated_at,
            deleted: json == "{}",
        }
    }

    fn comments(json: &str) -> Vec<String> {
        let value: Value = serde_json::from_str(json).unwrap();
        value["item"]["comments"]
            .as_array()
            .unwrap()
            .iter()
            .map(|comment| comment["id"].as_str().unwrap().to_owned())
            .collect()
    }

    /// One computer: a folder and its tables.
    struct Computer {
        root: PathBuf,
        conn: Connection,
    }

    impl Computer {
        fn new() -> Self {
            let root = std::env::temp_dir().join(format!("hari-cloud-{}", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(root.join(ITEMS)).unwrap();
            let conn = Connection::open_in_memory().unwrap();
            cloud_sync::ensure_tables(&conn).unwrap();
            Self { root, conn }
        }

        fn edit(&self, json: &str) {
            write_json(&self.root, json).unwrap();
        }

        fn settle(&mut self) -> Vec<(String, Step)> {
            let steps = settle_folder(&self.root, &read_known(&self.conn).unwrap()).unwrap();
            save_steps(&mut self.conn, &steps).unwrap();
            steps
        }

        fn row(&self) -> SyncRecord {
            TABLE.held(&self.conn, KIND, ID).unwrap().unwrap().0
        }

        fn disk(&self) -> Option<String> {
            read_disk(&self.root).remove(ID).map(|item| item.json)
        }

        /// Takes what the other one has, as a sync does.
        fn read(&mut self, other: &Computer, sent: i64) -> crate::cloud_sync::records::Adopted {
            let page = TABLE.changes_since(&other.conn, -1, usize::MAX).unwrap();
            let adopted = TABLE.adopt(&self.conn, &page.records, sent).unwrap();
            self.settle();
            adopted
        }
    }

    impl Drop for Computer {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.root);
        }
    }

    #[test]
    fn an_item_travels_to_an_empty_folder_and_back() {
        let (mut a, mut b) = (Computer::new(), Computer::new());
        a.edit(&item("One", 10, &[]));
        a.settle();
        assert_eq!(a.row().updated_at, 10);
        assert!(a.settle().is_empty(), "nothing changed since");
        assert!(b.read(&a, 0).changed);
        assert_eq!(b.disk(), a.disk());

        b.edit(&item("Two", 20, &[]));
        b.settle();
        a.read(&b, 1);
        assert_eq!(hash(&a.disk().unwrap()), hash(&item("Two", 20, &[])));
    }

    #[test]
    fn an_edit_that_keeps_its_time_still_counts_as_newer() {
        let mut a = Computer::new();
        a.edit(&item("One", 10, &[]));
        a.settle();
        // The AI analysis leaves `updatedAt` alone.
        a.edit(&item("One, analysed", 10, &[]));
        a.settle();
        assert_eq!(a.row().updated_at, 11);
    }

    #[test]
    fn a_crash_before_writing_does_not_send_the_old_text_back() {
        let (mut a, b) = (Computer::new(), Computer::new());
        a.edit(&item("One", 10, &[]));
        a.settle();
        TABLE
            .adopt(&a.conn, &[row(&item("Two", 20, &[]), 20)], 1)
            .unwrap();
        // Hari closed here; the folder still has the old text.
        a.settle();
        assert_eq!(hash(&a.disk().unwrap()), hash(&item("Two", 20, &[])));
        assert_eq!(a.row().updated_at, 20);
        drop(b);
    }

    #[test]
    fn comments_made_on_two_devices_are_both_kept() {
        let (mut a, mut b) = (Computer::new(), Computer::new());
        a.edit(&item("One", 10, &[]));
        a.settle();
        b.read(&a, 0);
        let sent = TABLE.latest_rev(&b.conn).unwrap();
        a.edit(&item("One", 20, &[("from-a", 20)]));
        a.settle();
        b.edit(&item("New title", 30, &[("from-b", 30)]));
        b.settle();
        let adopted = b.read(&a, sent);
        assert!(adopted.joined, "goes online again");
        let json = b.disk().unwrap();
        assert_eq!(comments(&json), ["from-a", "from-b"]);
        assert!(json.contains("New title"));
        // The first one takes the joined item as it is.
        a.read(&b, TABLE.latest_rev(&a.conn).unwrap());
        assert_eq!(a.disk(), b.disk());
    }

    #[test]
    fn a_deleted_comment_stays_deleted() {
        let mut a = Computer::new();
        a.edit(&item("One", 10, &[("first", 5)]));
        a.settle();
        a.edit(&item("One", 20, &[]));
        a.settle();
        assert!(comments(&a.row().json).is_empty());
    }

    #[test]
    fn deleting_in_hari_deletes_elsewhere_but_a_missing_folder_does_not() {
        let (mut a, mut b) = (Computer::new(), Computer::new());
        a.edit(&item("One", 10, &[]));
        a.settle();
        b.read(&a, 0);

        std::fs::remove_dir_all(a.root.join(ITEMS).join(ID)).unwrap();
        a.settle();
        assert!(!a.row().deleted);
        assert_eq!(a.disk(), None, "not brought back either");

        mark_deleted(&a.conn, ID, 50).unwrap();
        a.settle();
        assert!(a.row().deleted);
        b.read(&a, 1);
        assert_eq!(b.disk(), None);
        assert!(b.root.join(".trash").exists());
    }

    #[test]
    fn an_edit_after_a_deletion_elsewhere_brings_the_item_back() {
        let mut a = Computer::new();
        a.edit(&item("One", 10, &[]));
        a.settle();
        a.edit(&item("Still needed", 40, &[]));
        TABLE.adopt(&a.conn, &[row("{}", 30)], 1).unwrap();
        a.settle();
        assert!(!a.row().deleted && a.disk().is_some());
    }

    #[test]
    fn another_folder_starts_over() {
        let mut a = Computer::new();
        a.edit(&item("One", 10, &[]));
        a.settle();
        save_root(&mut a.conn, "/elsewhere").unwrap();
        assert_eq!(TABLE.latest_rev(&a.conn).unwrap(), 0);
        assert_eq!(
            read_root(&a.conn).unwrap(),
            Some(PathBuf::from("/elsewhere"))
        );
    }

    #[test]
    fn an_item_too_long_to_sync_is_left_out() {
        let mut a = Computer::new();
        a.edit(&item(&"x".repeat(JSON_MAX), 10, &[]));
        assert!(a.settle().is_empty());
        assert_eq!(TABLE.latest_rev(&a.conn).unwrap(), 0);
    }

    #[test]
    fn only_whole_items_are_accepted() {
        assert!(accepts_record(KIND, ID, &item("One", 1, &[])));
        assert!(accepts_record(KIND, ID, "{}"));
        assert!(!accepts_record(KIND, "../escape", "{}"));
        assert!(!accepts_record(KIND, "other-id", &item("One", 1, &[])));
        assert!(!accepts_record("card", ID, "{}"));
        assert!(!accepts_record(KIND, ID, r#"{"item":1}"#));
    }

    #[test]
    fn only_plain_small_files_go_online() {
        let media = |file: &str, bytes: u64, local: bool| json!({ "file": file, "bytes": bytes, "localOnly": local });
        let json = json!({ "item": { "id": ID, "media": [
            media("shot.png", 10, false),
            media("local/clip.mp4", LOCAL_ONLY_BYTES + 1, true),
            media("large.mp4", LOCAL_ONLY_BYTES + 1, false),
            media("../../escape.png", 10, false),
            media("..\\escape.png", 10, false),
            media("ITEM.json", 10, false),
            media(".hidden", 10, false),
        ]}, "notes": "" });
        let found = media_of(&row(&json.to_string(), 1));
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].file, "shot.png");
        assert_eq!(found[0].id, format!("resources/{ID}/shot.png\n10"));
    }
}
