//! Online sync (fork, L-565, L-578): one connection to the user's own Convex
//! project, shared by every feature that plugs in.
//!
//! A feature is a `Space`: a record table, and what to do before and after a
//! sync. Everything else is here: the link, the recovery code, locking, taking
//! turns, retries and status. To plug another feature in, describe it as a
//! `Space`, add it to `SPACES`, and name it in the desktop's `cloudSpaces.ts`.
//! The server is in `cloud/sync`; the phone's side is
//! `mobile/src/features/cloud`.
use std::collections::{BTreeSet, HashMap};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{LazyLock, Mutex};
use std::time::Duration;

use ring::rand::{SecureRandom, SystemRandom};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::json;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::session_store::{now_millis, SessionStore};

mod lock;
pub(crate) mod records;
mod web;

use lock::{read_code, write_code, Code, Keys, Locked, CODE_BYTES};
use records::{SyncRecord, Table};
use web::{clean_url, unreadable, Site};

pub(crate) use web::Fault;

const STATUS_EVENT: &str = "monocode://cloud-sync";
/// Learn made the first one, and its codes are still there.
const KEYCHAIN_SERVICE: &str = "com.monocode.learn";
/// The server refuses more than this in one record (`cloud/sync/convex/http.ts`).
const DATA_MAX: usize = 700_000;
/// One request holds at most this much text to lock, and this many records.
const SEND_BYTES: usize = 3_000_000;
const SEND_ROWS: usize = 500;
/// The server takes this many file keys at once.
const DROP_FILES: usize = 100;
/// Answering a run of cards is one sync, not one each.
const SETTLE: Duration = Duration::from_secs(3);
const AFTER_START: Duration = Duration::from_secs(20);
const RETRY: Duration = Duration::from_secs(300);

/// Learn, whose records came before the server knew about spaces.
const LEARN: &str = "learn";

/// One feature that syncs online.
pub(crate) struct Space {
    pub(crate) id: &'static str,
    pub(crate) table: &'static Table,
    /// Brings the table up to date before a sync, for a feature that keeps its
    /// data elsewhere (files). Runs on the blocking pool.
    pub(crate) collect: Option<TableStep>,
    /// Records arrived and are saved in the table.
    pub(crate) arrived: TableStep,
    pub(crate) files: Option<SpaceFiles>,
}

type TableStep = fn(&AppHandle) -> Result<(), String>;
type FileStep = fn(&AppHandle, &Files<'_>) -> Result<Left, Fault>;

/// How a feature trades files. Each step does a part and says what is left, so
/// a large library never holds up the other features for long.
pub(crate) struct SpaceFiles {
    /// Before the records go, so a record never points at a missing file.
    pub(crate) send: FileStep,
    /// After the records came.
    pub(crate) fetch: FileStep,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) enum Left {
    Nothing,
    More,
}

/// Every feature that can sync, in the order they do.
static SPACES: [&Space; 2] = [&crate::learn::SPACE, &crate::resource_cloud::SPACE];

fn space(id: &str) -> Result<&'static Space, String> {
    SPACES
        .iter()
        .find(|space| space.id == id)
        .copied()
        .ok_or_else(|| "This can’t be synced online.".into())
}

/// The online copy's files, locked and unlocked on the way.
pub(crate) struct Files<'a> {
    site: Site<'a>,
    keys: &'a Keys,
    /// Which online copy this is; another one holds other files.
    pub(crate) copy: &'a str,
}

impl Files<'_> {
    pub(crate) fn put(&self, id: &str, content: Vec<u8>) -> Result<(), Fault> {
        let key = self.keys.file_key(id);
        let data = self.keys.lock_file(&key, content)?;
        self.site.put_file(&key, &data)
    }

    /// None when no device has sent it, or it can't be opened.
    pub(crate) fn get(&self, id: &str) -> Result<Option<Vec<u8>>, Fault> {
        let key = self.keys.file_key(id);
        let data = self.site.get_file(&key)?;
        Ok(data.and_then(|data| self.keys.unlock_file(&key, data)))
    }

    pub(crate) fn drop(&self, ids: &[String]) -> Result<(), Fault> {
        for part in ids.chunks(DROP_FILES) {
            let keys: Vec<String> = part.iter().map(|id| self.keys.file_key(id)).collect();
            self.site.post("/file/drop", &json!({ "keys": keys }))?;
        }
        Ok(())
    }
}

/// The online copy this computer is linked to.
#[derive(Debug, Clone, PartialEq)]
struct Link {
    url: String,
    copy: String,
}

/// How far one feature here and online have read each other.
#[derive(Debug, Clone, PartialEq)]
struct Place {
    on: bool,
    pulled: i64,
    pushed: i64,
    synced_at: Option<i64>,
}

pub(crate) fn ensure_tables(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS cloud_link (
           id INTEGER PRIMARY KEY CHECK (id = 1),
           url TEXT NOT NULL,
           copy TEXT NOT NULL
         );
         CREATE TABLE IF NOT EXISTS cloud_spaces (
           space TEXT PRIMARY KEY,
           is_on INTEGER NOT NULL,
           pulled INTEGER NOT NULL DEFAULT 0,
           pushed INTEGER NOT NULL DEFAULT -1,
           synced_at INTEGER
         );",
    )?;
    let before: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'learn_cloud')",
        [],
        |row| row.get(0),
    )?;
    if before {
        // Learn had the connection to itself. It goes on where it was; other
        // features start off, so nothing new leaves without being asked for.
        conn.execute_batch(
            "BEGIN;
             INSERT OR IGNORE INTO cloud_link (id, url, copy)
               SELECT id, url, copy FROM learn_cloud;
             INSERT OR IGNORE INTO cloud_spaces (space, is_on, pulled, pushed, synced_at)
               SELECT 'learn', 1, pulled, pushed, synced_at FROM learn_cloud;
             DROP TABLE learn_cloud;
             COMMIT;",
        )?;
    }
    crate::resource_cloud::ensure_tables(conn)
}

fn read_link(conn: &Connection) -> rusqlite::Result<Option<Link>> {
    conn.query_row("SELECT url, copy FROM cloud_link WHERE id = 1", [], |row| {
        Ok(Link {
            url: row.get(0)?,
            copy: row.get(1)?,
        })
    })
    .optional()
}

fn save_link(conn: &mut Connection, url: &str, copy: &str, on: &[String]) -> rusqlite::Result<()> {
    let tx = conn.transaction()?;
    tx.execute(
        "INSERT OR REPLACE INTO cloud_link (id, url, copy) VALUES (1, ?1, ?2)",
        params![url, copy],
    )?;
    // Nothing read and nothing sent yet.
    tx.execute("DELETE FROM cloud_spaces", [])?;
    for space in on {
        turn_space(&tx, space, true)?;
    }
    tx.commit()
}

fn drop_link(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch("DELETE FROM cloud_link; DELETE FROM cloud_spaces;")
}

fn read_place(conn: &Connection, space: &str) -> rusqlite::Result<Option<Place>> {
    conn.query_row(
        "SELECT is_on, pulled, pushed, synced_at FROM cloud_spaces WHERE space = ?1",
        params![space],
        |row| {
            Ok(Place {
                on: row.get(0)?,
                pulled: row.get(1)?,
                pushed: row.get(2)?,
                synced_at: row.get(3)?,
            })
        },
    )
    .optional()
}

/// Off keeps its place, so turning it on again goes on from there.
fn turn_space(conn: &Connection, space: &str, on: bool) -> rusqlite::Result<()> {
    conn.execute(
        "INSERT INTO cloud_spaces (space, is_on) VALUES (?1, ?2)
         ON CONFLICT(space) DO UPDATE SET is_on = excluded.is_on",
        params![space, on],
    )
    .map(|_| ())
}

/// Reads everything online again and sends everything here, for a feature
/// whose own data was swapped for another.
pub(crate) fn start_over(conn: &Connection, space: &str) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE cloud_spaces SET pulled = 0, pushed = -1 WHERE space = ?1",
        params![space],
    )
    .map(|_| ())
}

/// What the last request of a round sent: how far this table was read.
#[derive(Clone, Copy)]
struct Sent {
    rev: i64,
    more: bool,
}

struct Taken {
    /// Something here changed, so the feature has to hear about it.
    changed: bool,
    /// Something changed here while the request was away, and still has to go.
    pending: bool,
}

/// Saves a reply and moves this computer's place on, together.
fn take_reply(
    conn: &mut Connection,
    space: &Space,
    copy: &str,
    records: &[SyncRecord],
    pulled: i64,
    sent: Option<Sent>,
) -> Result<Taken, Fault> {
    let table = space.table;
    let tx = conn.transaction().map_err(Fault::said)?;
    // Turned off, or linked to another copy, while the request was away.
    read_link(&tx)
        .map_err(Fault::said)?
        .filter(|link| link.copy == copy)
        .ok_or(Fault::Off)?;
    let place = read_place(&tx, space.id)
        .map_err(Fault::said)?
        .filter(|place| place.on)
        .ok_or(Fault::Off)?;
    let before = table.latest_rev(&tx).map_err(Fault::said)?;
    let adopted = table.adopt(&tx, records, place.pushed)?;
    let (pushed, pending) = match sent {
        None => (place.pushed, true),
        Some(sent) if sent.more || before > sent.rev || adopted.joined => (sent.rev, true),
        // What just arrived is there already, so it needn't go back.
        Some(_) => (table.latest_rev(&tx).map_err(Fault::said)?, false),
    };
    tx.execute(
        "UPDATE cloud_spaces SET pulled = ?2, pushed = ?3 WHERE space = ?1",
        params![space.id, pulled, pushed],
    )
    .map_err(Fault::said)?;
    tx.commit().map_err(Fault::said)?;
    Ok(Taken {
        changed: adopted.changed,
        pending,
    })
}

fn keychain(app: &AppHandle) -> Result<keyring::Entry, String> {
    // The dev build and the installed app keep their own.
    keyring::Entry::new(KEYCHAIN_SERVICE, &app.config().identifier).map_err(|e| e.to_string())
}

fn saved_code(app: &AppHandle) -> Result<Option<Code>, String> {
    match keychain(app)?.get_password() {
        Ok(text) => Ok(read_code(&text)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(error) => Err(format!("Couldn’t read the recovery code: {error}")),
    }
}

fn save_code(app: &AppHandle, code: &Code) -> Result<(), String> {
    keychain(app)?
        .set_password(&write_code(code))
        .map_err(|error| format!("Couldn’t save the recovery code: {error}"))
}

fn forget_code(app: &AppHandle) -> Result<(), String> {
    match keychain(app)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(format!("Couldn’t remove the recovery code: {error}")),
    }
}

pub(crate) fn with_store<T>(
    app: &AppHandle,
    work: impl FnOnce(&mut Connection) -> Result<T, Fault>,
) -> Result<T, Fault> {
    let store: State<'_, SessionStore> = app.state();
    let mut conn = store.lock_conn()?;
    work(&mut conn)
}

/// What is going on right now, on top of what the tables say.
#[derive(Default)]
struct Now {
    /// The feature being synced.
    syncing: Option<&'static str>,
    /// Trouble with the connection itself.
    error: String,
    /// Trouble with one feature; the others go on.
    errors: HashMap<&'static str, String>,
}

static NOW: LazyLock<Mutex<Now>> = LazyLock::new(Default::default);
/// One sync, link or deletion at a time.
static TURN: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
/// The newest planned sync; an older one gives way to it.
static PLAN: AtomicU64 = AtomicU64::new(0);
/// The features with something to sync.
static WAITING: Mutex<BTreeSet<&'static str>> = Mutex::new(BTreeSet::new());

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudSpaceStatus {
    id: &'static str,
    on: bool,
    synced_at: Option<i64>,
    syncing: bool,
    error: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudStatus {
    on: bool,
    url: String,
    error: String,
    spaces: Vec<CloudSpaceStatus>,
}

fn status(app: &AppHandle) -> Result<CloudStatus, String> {
    let (link, places) = with_store(app, |conn| {
        let link = read_link(conn).map_err(Fault::said)?;
        let mut places = Vec::new();
        for space in SPACES {
            places.push(read_place(conn, space.id).map_err(Fault::said)?);
        }
        Ok((link, places))
    })
    .map_err(Fault::message)?;
    let now = NOW.lock().map_err(|e| e.to_string())?;
    let spaces = SPACES
        .iter()
        .zip(places)
        .map(|(space, place)| CloudSpaceStatus {
            id: space.id,
            on: place.as_ref().is_some_and(|place| place.on),
            synced_at: place.and_then(|place| place.synced_at),
            syncing: now.syncing == Some(space.id),
            error: now.errors.get(space.id).cloned().unwrap_or_default(),
        })
        .collect();
    Ok(CloudStatus {
        on: link.is_some(),
        url: link.map(|link| link.url).unwrap_or_default(),
        error: now.error.clone(),
        spaces,
    })
}

/// Notes what is going on and tells every window. Runs on the blocking pool.
fn tell(app: &AppHandle, change: impl FnOnce(&mut Now)) {
    if let Ok(mut now) = NOW.lock() {
        change(&mut now);
    }
    if let Ok(status) = status(app) {
        let _ = app.emit(STATUS_EVENT, status);
    }
}

/// The records as they are sent, in requests the server accepts.
fn batches(records: Vec<Locked>) -> Vec<Vec<Locked>> {
    let mut all = vec![Vec::new()];
    let mut size = 0;
    for record in records {
        size += record.data.len();
        let batch = all.last_mut().expect("starts with one");
        if batch.len() >= SEND_ROWS || (size > SEND_BYTES * 4 / 3 && !batch.is_empty()) {
            size = record.data.len();
            all.push(vec![record]);
        } else {
            batch.push(record);
        }
    }
    all
}

#[derive(Deserialize)]
struct Reply {
    records: Vec<Locked>,
    rev: i64,
    more: bool,
}

/// One feature's turn with the online copy. The database is never held while a
/// request is away.
struct Round<'a> {
    app: &'a AppHandle,
    space: &'static Space,
    files: Files<'a>,
}

impl Round<'_> {
    fn place(&self) -> Result<Place, Fault> {
        with_store(self.app, |conn| {
            read_place(conn, self.space.id).map_err(Fault::said)
        })?
        .filter(|place| place.on)
        .ok_or(Fault::Off)
    }

    /// Sends some records and saves what comes back: true when more waits online.
    fn trade(
        &self,
        since: i64,
        batch: &[Locked],
        sent: Option<Sent>,
    ) -> Result<(Reply, Taken), Fault> {
        let mut body = json!({ "copy": self.files.copy, "since": since, "records": batch });
        // Learn's own address works in a project without the newer functions.
        let path = if self.space.id == LEARN {
            "/learn/sync"
        } else {
            body["space"] = json!(self.space.id);
            "/sync"
        };
        let reply: Reply =
            serde_json::from_value(self.files.site.post(path, &body)?).map_err(|_| unreadable())?;
        let records: Vec<SyncRecord> = reply
            .records
            .iter()
            .filter_map(|record| {
                let open = self.files.keys.unlock(record);
                if open.is_none() {
                    eprintln!("monocode: online sync skipped a record it couldn't unlock");
                }
                open
            })
            .collect();
        let taken = with_store(self.app, |conn| {
            take_reply(conn, self.space, self.files.copy, &records, reply.rev, sent)
        })?;
        if taken.changed {
            (self.space.arrived)(self.app)?;
        }
        Ok((reply, taken))
    }

    /// Reads what is online first, so an edit made on two devices is joined
    /// here before this one's goes over the other.
    fn pull(&self) -> Result<(), Fault> {
        loop {
            let (reply, _) = self.trade(self.place()?.pulled, &[], None)?;
            if !reply.more {
                return Ok(());
            }
        }
    }

    /// Trades records until neither side has more.
    fn push(&self) -> Result<(), Fault> {
        loop {
            let place = self.place()?;
            let page = with_store(self.app, |conn| {
                self.space
                    .table
                    .changes_since(conn, place.pushed, SEND_BYTES)
                    .map_err(Fault::said)
            })?;
            let mut locked = Vec::with_capacity(page.records.len());
            for record in &page.records {
                let record = self.files.keys.lock(record)?;
                // The features' own limits are lower; one odd record mustn't stop the rest.
                if record.data.len() <= DATA_MAX {
                    locked.push(record);
                }
            }
            let batches = batches(locked);
            let count = batches.len();
            let mut pulled = place.pulled;
            let mut again = false;
            for (index, batch) in batches.iter().enumerate() {
                let sent = (index + 1 == count).then_some(Sent {
                    rev: page.rev,
                    more: page.more,
                });
                let (reply, taken) = self.trade(pulled, batch, sent)?;
                pulled = reply.rev;
                again = reply.more || taken.pending;
            }
            if !again {
                return Ok(());
            }
        }
    }

    fn run(&self) -> Result<Left, Fault> {
        if let Some(collect) = self.space.collect {
            collect(self.app)?;
        }
        if self.space.table.join.is_some() {
            self.pull()?;
        }
        // Text goes on even when files can't, such as when Convex is full.
        let sent = match &self.space.files {
            Some(files) => (files.send)(self.app, &self.files),
            None => Ok(Left::Nothing),
        };
        self.push()?;
        with_store(self.app, |conn| {
            conn.execute(
                "UPDATE cloud_spaces SET synced_at = ?2 WHERE space = ?1",
                params![self.space.id, now_millis()],
            )
            .map_err(Fault::said)
        })?;
        let got = match &self.space.files {
            Some(files) => (files.fetch)(self.app, &self.files)?,
            None => Left::Nothing,
        };
        Ok(if sent? == Left::More { Left::More } else { got })
    }
}

/// What to do after a round.
#[derive(Debug, Clone, Copy, PartialEq)]
enum Next {
    Rest,
    /// More files wait.
    Soon,
    /// The network or Convex is away.
    Later,
}

/// Syncs the features that wait, one after the other.
fn sync_waiting(app: &AppHandle) -> Result<Next, String> {
    let Some(link) =
        with_store(app, |conn| read_link(conn).map_err(Fault::said)).map_err(Fault::message)?
    else {
        return Ok(Next::Rest);
    };
    let waiting: Vec<&'static Space> = {
        let mut waiting = WAITING.lock().map_err(|e| e.to_string())?;
        let ids = std::mem::take(&mut *waiting);
        SPACES
            .into_iter()
            .filter(|space| ids.contains(space.id))
            .collect()
    };
    let mut keys = None;
    let mut next = Next::Rest;
    for (index, space) in waiting.iter().enumerate() {
        let place = with_store(app, |conn| read_place(conn, space.id).map_err(Fault::said))
            .map_err(Fault::message)?;
        if !place.is_some_and(|place| place.on) {
            continue;
        }
        tell(app, |now| {
            now.syncing = Some(space.id);
            now.error.clear();
            now.errors.remove(space.id);
        });
        let done = open_keys(app, &mut keys).and_then(|keys| {
            let site = Site {
                url: &link.url,
                token: &keys.token,
            };
            Round {
                app,
                space,
                files: Files {
                    site,
                    keys,
                    copy: &link.copy,
                },
            }
            .run()
        });
        match done {
            Ok(Left::Nothing) | Err(Fault::Off) => tell(app, |now| now.syncing = None),
            Ok(Left::More) => {
                wait(&[space.id]);
                if next == Next::Rest {
                    next = Next::Soon;
                }
                tell(app, |now| now.syncing = None);
            }
            Err(Fault::Missing) => {
                // Deleted from another device: everything stays here, unsynced.
                let error = with_store(app, |conn| drop_link(conn).map_err(Fault::said))
                    .map_err(Fault::message)
                    .and_then(|()| forget_code(app))
                    .err()
                    .unwrap_or_else(|| {
                        "The online copy was deleted, so sync is off. Everything is still on this computer.".into()
                    });
                tell(app, |now| {
                    *now = Now {
                        error,
                        ..Now::default()
                    }
                });
                return Ok(Next::Rest);
            }
            Err(Fault::Later(message) | Fault::Busy(message)) => {
                // The others would meet the same, so all of them wait.
                let rest: Vec<&'static str> =
                    waiting[index..].iter().map(|space| space.id).collect();
                wait(&rest);
                tell(app, |now| {
                    now.syncing = None;
                    now.error = message;
                });
                return Ok(Next::Later);
            }
            Err(Fault::Code) => {
                tell(app, |now| {
                    now.syncing = None;
                    now.error = Fault::Code.message();
                });
                return Ok(Next::Rest);
            }
            Err(fault) => tell(app, |now| {
                now.syncing = None;
                now.errors.insert(space.id, fault.message());
            }),
        }
    }
    Ok(next)
}

fn open_keys<'a>(app: &AppHandle, keys: &'a mut Option<Keys>) -> Result<&'a Keys, Fault> {
    if keys.is_none() {
        let code = saved_code(app)?.ok_or_else(|| {
            Fault::Said(
                "The recovery code is missing on this computer. Turn sync off and on again with it."
                    .into(),
            )
        })?;
        *keys = Some(Keys::new(&code));
    }
    Ok(keys.as_ref().expect("just made"))
}

fn wait(ids: &[&'static str]) {
    if let Ok(mut waiting) = WAITING.lock() {
        waiting.extend(ids);
    }
}

/// Syncs what waits, and plans another round when that could help.
async fn sync(app: AppHandle) -> Result<(), String> {
    let _turn = TURN.lock().await;
    PLAN.fetch_add(1, Ordering::SeqCst);
    match crate::background_work::store(app.clone(), sync_waiting).await? {
        Next::Rest => {}
        Next::Soon => plan(&app, SETTLE),
        Next::Later => plan(&app, RETRY),
    }
    Ok(())
}

/// Syncs after a pause, unless a later call plans it again.
fn plan(app: &AppHandle, after: Duration) {
    let own = PLAN.fetch_add(1, Ordering::SeqCst) + 1;
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(after).await;
        if PLAN.load(Ordering::SeqCst) == own {
            if let Err(error) = sync(app).await {
                eprintln!("monocode: online sync: {error}");
            }
        }
    });
}

/// Something in a feature changed on this computer, or came from a paired phone.
pub(crate) fn changed(app: &AppHandle, space: &Space) {
    wait(&[space.id]);
    plan(app, SETTLE);
}

/// Runs `work` between syncs, for a change a running one mustn't meet.
pub(crate) fn between(
    app: &AppHandle,
    space: &'static Space,
    work: impl FnOnce(&AppHandle) -> Result<(), String> + Send + 'static,
) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let done = {
            let _turn = TURN.lock().await;
            crate::background_work::store(app.clone(), work).await
        };
        match done {
            Ok(()) => changed(&app, space),
            Err(error) => eprintln!("monocode: online sync: {error}"),
        }
    });
}

fn wait_all() {
    wait(&SPACES.map(|space| space.id));
}

pub(crate) fn init(app: &AppHandle) {
    wait_all();
    plan(app, AFTER_START);
}

#[tauri::command]
pub async fn cloud_sync_status(app: AppHandle) -> Result<CloudStatus, String> {
    crate::background_work::store(app, status).await
}

/// Links this computer: to a new online copy, or with a code to the one it
/// opens. `spaces` are the features that sync from the start.
#[tauri::command]
pub async fn cloud_sync_connect(
    app: AppHandle,
    url: String,
    code: Option<String>,
    spaces: Vec<String>,
) -> Result<(), String> {
    let url = clean_url(&url)?;
    let code = code
        .map(|text| {
            read_code(&text).ok_or("This recovery code isn’t complete, or has a wrong character.")
        })
        .transpose()?;
    for id in &spaces {
        space(id)?;
    }
    {
        let _turn = TURN.lock().await;
        crate::background_work::store(app.clone(), move |app| {
            connect(app, &url, code, &spaces).map_err(Fault::message)
        })
        .await?;
    }
    wait_all();
    // Linked either way; how the first sync went shows in the status.
    plan(&app, Duration::ZERO);
    Ok(())
}

fn connect(app: &AppHandle, url: &str, given: Option<Code>, on: &[String]) -> Result<(), Fault> {
    if with_store(app, |conn| read_link(conn).map_err(Fault::said))?.is_some() {
        return Err(Fault::Said("Online sync is already on.".into()));
    }
    let (code, create) = match given {
        Some(code) => (code, false),
        None => {
            // One from before opens the same copy again. A new one is kept
            // before it is used, so a lost answer can't lock the user out.
            let code = match saved_code(app)? {
                Some(code) => code,
                None => {
                    let mut code = [0; CODE_BYTES];
                    SystemRandom::new()
                        .fill(&mut code)
                        .map_err(|_| Fault::Said("Couldn’t make a recovery code.".into()))?;
                    save_code(app, &code)?;
                    code
                }
            };
            (code, true)
        }
    };
    let keys = Keys::new(&code);
    let site = Site {
        url,
        token: &keys.token,
    };
    let reply = site
        .post("/learn/open", &json!({ "create": create }))
        .map_err(|fault| match fault {
            Fault::Code if create => Fault::Said(
                "This Convex project already has an online copy. Choose “I have a recovery code” to use it.".into(),
            ),
            Fault::Missing => Fault::Said(
                "This Convex project has no online copy yet. Start a new one instead.".into(),
            ),
            other => other,
        })?;
    let copy = reply["copy"].as_str().ok_or_else(unreadable)?;
    if given.is_some() {
        save_code(app, &code)?;
    }
    with_store(app, |conn| {
        save_link(conn, url, copy, on).map_err(Fault::said)
    })?;
    tell(app, |now| *now = Now::default());
    Ok(())
}

/// Turns one feature's sync on or off on this computer. What is online stays.
#[tauri::command]
pub async fn cloud_sync_set_space(app: AppHandle, space: String, on: bool) -> Result<(), String> {
    let id = self::space(&space)?.id;
    crate::background_work::store(app.clone(), move |app| {
        with_store(app, |conn| {
            read_link(conn).map_err(Fault::said)?.ok_or(Fault::Off)?;
            turn_space(conn, id, on).map_err(Fault::said)
        })
        .map_err(Fault::message)?;
        tell(app, |now| {
            now.errors.remove(id);
        });
        Ok(())
    })
    .await?;
    if on {
        wait(&[id]);
        plan(&app, Duration::ZERO);
    }
    Ok(())
}

#[derive(Debug, Clone, Serialize)]
pub struct CloudCode {
    code: String,
    /// What the phone scans. Phones with an older Hari know only this mark.
    link: String,
}

#[tauri::command]
pub async fn cloud_sync_code(app: AppHandle) -> Result<CloudCode, String> {
    crate::background_work::store(app, |app| {
        let link = with_store(app, |conn| read_link(conn).map_err(Fault::said))
            .and_then(|link| link.ok_or(Fault::Off))
            .map_err(Fault::message)?;
        let code = saved_code(app)?.ok_or("The recovery code is missing on this computer.")?;
        let code = write_code(&code);
        Ok(CloudCode {
            link: format!("harilearn1 {} {code}", link.url),
            code,
        })
    })
    .await
}

/// Syncs one feature now, or all of them.
#[tauri::command]
pub async fn cloud_sync_run(app: AppHandle, space: Option<String>) -> Result<(), String> {
    match space {
        Some(id) => wait(&[self::space(&id)?.id]),
        None => wait_all(),
    }
    sync(app).await
}

/// Turns sync off here. With `erase` the online copy goes first, for every
/// device; without it, the recovery code stays so turning it on is one step.
#[tauri::command]
pub async fn cloud_sync_disconnect(app: AppHandle, erase: bool) -> Result<(), String> {
    let _turn = TURN.lock().await;
    PLAN.fetch_add(1, Ordering::SeqCst);
    crate::background_work::store(app, move |app| {
        let work = || -> Result<(), Fault> {
            let Some(link) = with_store(app, |conn| read_link(conn).map_err(Fault::said))? else {
                return Ok(());
            };
            if erase {
                let code = saved_code(app)?.ok_or_else(|| {
                    Fault::Said("The recovery code is missing on this computer.".into())
                })?;
                let keys = Keys::new(&code);
                let site = Site {
                    url: &link.url,
                    token: &keys.token,
                };
                match site.post("/learn/erase", &json!({})) {
                    Ok(_) | Err(Fault::Missing) => {}
                    Err(fault) => return Err(fault),
                }
            }
            with_store(app, |conn| drop_link(conn).map_err(Fault::said))?;
            if erase {
                forget_code(app)?;
            }
            Ok(())
        };
        let done = work().map_err(Fault::message);
        tell(app, |now| *now = Now::default());
        done
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::learn::{self, LearnPut};

    const SPACE: &Space = &learn::SPACE;

    fn row(id: &str, json: &str, updated_at: i64) -> SyncRecord {
        SyncRecord {
            kind: "card".into(),
            id: id.into(),
            json: json.into(),
            updated_at,
            deleted: false,
        }
    }

    fn conn() -> Connection {
        let mut conn = Connection::open_in_memory().unwrap();
        learn::ensure_table(&conn).unwrap();
        ensure_tables(&conn).unwrap();
        save_link(
            &mut conn,
            "https://a.convex.site",
            "copy",
            &["learn".into()],
        )
        .unwrap();
        conn
    }

    fn put(conn: &mut Connection, id: &str, json: &str, now: i64) {
        let put = LearnPut {
            kind: "card".into(),
            id: id.into(),
            json: json.into(),
        };
        learn::put_records(conn, &[put], now).unwrap();
    }

    fn cards(conn: &Connection) -> Vec<(String, String)> {
        learn::list_records(conn)
            .unwrap()
            .into_iter()
            .map(|record| (record.id, record.json))
            .collect()
    }

    fn sent(conn: &Connection) -> Option<Sent> {
        let page = SPACE.table.changes_since(conn, -1, SEND_BYTES).unwrap();
        Some(Sent {
            rev: page.rev,
            more: page.more,
        })
    }

    fn place(conn: &Connection) -> Place {
        read_place(conn, "learn").unwrap().unwrap()
    }

    #[test]
    fn every_feature_has_its_own_name_and_table() {
        let ids: BTreeSet<_> = SPACES.iter().map(|space| space.id).collect();
        let tables: BTreeSet<_> = SPACES.iter().map(|space| space.table.name).collect();
        assert_eq!((ids.len(), tables.len()), (SPACES.len(), SPACES.len()));
        assert!(space("nothing").is_err());
    }

    #[test]
    fn learns_own_connection_becomes_the_shared_one() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE learn_cloud (
               id INTEGER PRIMARY KEY CHECK (id = 1), url TEXT NOT NULL, copy TEXT NOT NULL,
               pulled INTEGER NOT NULL, pushed INTEGER NOT NULL, synced_at INTEGER);
             INSERT INTO learn_cloud VALUES (1, 'https://a.convex.site', 'copy', 7, 5, 99);",
        )
        .unwrap();
        ensure_tables(&conn).unwrap();
        assert_eq!(
            read_link(&conn).unwrap(),
            Some(Link {
                url: "https://a.convex.site".into(),
                copy: "copy".into()
            })
        );
        assert_eq!(
            place(&conn),
            Place {
                on: true,
                pulled: 7,
                pushed: 5,
                synced_at: Some(99)
            }
        );
        assert_eq!(read_place(&conn, "resources").unwrap(), None);
        // Turned off later, it stays off at the next start.
        drop_link(&conn).unwrap();
        ensure_tables(&conn).unwrap();
        assert_eq!(read_link(&conn).unwrap(), None);
    }

    #[test]
    fn a_feature_turned_on_again_goes_on_where_it_was() {
        let conn = conn();
        conn.execute("UPDATE cloud_spaces SET pulled = 7, pushed = 5", [])
            .unwrap();
        turn_space(&conn, "learn", false).unwrap();
        assert!(!place(&conn).on);
        turn_space(&conn, "learn", true).unwrap();
        let place = place(&conn);
        assert_eq!((place.on, place.pulled, place.pushed), (true, 7, 5));
    }

    #[test]
    fn what_arrives_does_not_go_back() {
        let mut conn = conn();
        put(&mut conn, "mine", "{}", 10);
        let sent = sent(&conn);
        let theirs = [row("theirs", r#"{"n":1}"#, 20)];
        let taken = take_reply(&mut conn, SPACE, "copy", &theirs, 7, sent).unwrap();
        assert!(taken.changed && !taken.pending);
        let place = place(&conn);
        assert_eq!(place.pulled, 7);
        assert!(SPACE
            .table
            .changes_since(&conn, place.pushed, SEND_BYTES)
            .unwrap()
            .records
            .is_empty());
    }

    #[test]
    fn an_edit_made_meanwhile_still_goes() {
        let mut conn = conn();
        put(&mut conn, "mine", "{}", 10);
        let sent = sent(&conn);
        put(&mut conn, "mine", r#"{"n":2}"#, 30);
        // The online copy is older than the edit, so the edit stays.
        let older = [row("mine", r#"{"n":1}"#, 20)];
        let taken = take_reply(&mut conn, SPACE, "copy", &older, 7, sent).unwrap();
        assert!(!taken.changed && taken.pending);
        assert_eq!(
            cards(&conn),
            [("mine".to_string(), r#"{"n":2}"#.to_string())]
        );
        assert_eq!(
            SPACE
                .table
                .changes_since(&conn, place(&conn).pushed, SEND_BYTES)
                .unwrap()
                .records
                .len(),
            1
        );
    }

    #[test]
    fn the_online_copy_decides_a_tie_and_a_deletion_arrives() {
        let mut conn = conn();
        put(&mut conn, "tie", r#"{"n":1}"#, 10);
        put(&mut conn, "gone", "{}", 10);
        let sent = sent(&conn);
        let gone = SyncRecord {
            deleted: true,
            ..row("gone", "{}", 20)
        };
        let incoming = [row("tie", r#"{"n":2}"#, 10), gone];
        take_reply(&mut conn, SPACE, "copy", &incoming, 7, sent).unwrap();
        assert_eq!(
            cards(&conn),
            [("tie".to_string(), r#"{"n":2}"#.to_string())]
        );
    }

    #[test]
    fn a_reply_after_turning_off_changes_nothing() {
        let mut conn = conn();
        let incoming = [row("a", "{}", 1)];
        turn_space(&conn, "learn", false).unwrap();
        let reply = take_reply(&mut conn, SPACE, "copy", &incoming, 7, None);
        assert!(matches!(reply, Err(Fault::Off)));
        turn_space(&conn, "learn", true).unwrap();
        let reply = take_reply(&mut conn, SPACE, "other", &incoming, 7, None);
        assert!(matches!(reply, Err(Fault::Off)));
        assert!(cards(&conn).is_empty());
    }

    #[test]
    fn sends_in_requests_the_server_accepts() {
        let locked = |size: usize| Locked {
            key: String::new(),
            data: "x".repeat(size),
            updated_at: 1,
        };
        assert_eq!(batches(Vec::new()).len(), 1);
        let many = batches((0..1_200).map(|_| locked(1)).collect());
        assert_eq!(
            many.iter().map(Vec::len).collect::<Vec<_>>(),
            [500, 500, 200]
        );
        let large = batches((0..12).map(|_| locked(DATA_MAX)).collect());
        assert!(large.iter().all(|batch| batch.len() <= 5));
        assert_eq!(large.iter().map(Vec::len).sum::<usize>(), 12);
    }
}
