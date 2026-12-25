//! Learn's online copy (fork, L-565): the same records in the user's own Convex
//! project, so the phone and the computer stay the same without meeting.
//!
//! Everything is locked on the device with keys made from the recovery code;
//! Convex keeps only locked text, times and a hash of the access token. The
//! phone does the same in `mobile/src/features/learn/cloudCrypto.ts`, and
//! `testdata/learn_cloud.json` holds both to one format. The server is in
//! `cloud/learn`.
use std::io::Read;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{LazyLock, Mutex};
use std::time::Duration;

use base64::{engine::general_purpose::STANDARD, Engine as _};
use ring::rand::{SecureRandom, SystemRandom};
use ring::{aead, hkdf, hmac};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::learn::{self, SyncRecord};
use crate::session_store::{now_millis, SessionStore};

const STATUS_EVENT: &str = "monocode://learn-cloud";
const KEYCHAIN_SERVICE: &str = "com.monocode.learn";
const HTTP_TIMEOUT: Duration = Duration::from_secs(60);
const REPLY_MAX: u64 = 64_000_000;
/// The server refuses more than this in one record (`cloud/learn/convex/http.ts`).
const DATA_MAX: usize = 700_000;
/// One request holds at most this much text to lock, and this many records.
const SEND_BYTES: usize = 3_000_000;
const SEND_ROWS: usize = 500;
/// Answering a run of cards is one sync, not one each.
const SETTLE: Duration = Duration::from_secs(3);
const AFTER_START: Duration = Duration::from_secs(20);
const RETRY: Duration = Duration::from_secs(300);

const CODE_BYTES: usize = 20;
const ALPHABET: &[u8; 32] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";

type Code = [u8; CODE_BYTES];

/// 32 letters and digits in groups of four, without the ones that look alike.
fn write_code(code: &Code) -> String {
    let mut text = String::new();
    for chunk in code.chunks(5) {
        let bits = chunk
            .iter()
            .fold(0u64, |bits, byte| bits << 8 | u64::from(*byte));
        for place in (0..8).rev() {
            if text.len() % 5 == 4 {
                text.push('-');
            }
            text.push(ALPHABET[(bits >> (place * 5) & 31) as usize] as char);
        }
    }
    text
}

/// Reads a typed code: any case, any spacing, and O, I and L as they look.
fn read_code(text: &str) -> Option<Code> {
    let digits: Vec<u64> = text
        .chars()
        .filter(|c| !c.is_whitespace() && *c != '-')
        .map(|c| {
            let c = match c.to_ascii_uppercase() {
                'O' => '0',
                'I' | 'L' => '1',
                other => other,
            };
            ALPHABET
                .iter()
                .position(|known| *known as char == c)
                .map(|at| at as u64)
        })
        .collect::<Option<_>>()?;
    if digits.len() != CODE_BYTES * 8 / 5 {
        return None;
    }
    let mut code = [0; CODE_BYTES];
    for (group, out) in digits.chunks(8).zip(code.chunks_mut(5)) {
        let bits = group.iter().fold(0u64, |bits, digit| bits << 5 | digit);
        out.copy_from_slice(&bits.to_be_bytes()[3..]);
    }
    Some(code)
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Locked {
    key: String,
    data: String,
    updated_at: i64,
}

/// What a locked record starts with; its JSON follows on the next line.
#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Head {
    kind: String,
    id: String,
    updated_at: i64,
    deleted: bool,
}

/// The keys one recovery code makes, each for a single use.
struct Keys {
    token: String,
    row: hmac::Key,
    nonce: hmac::Key,
    seal: aead::LessSafeKey,
}

impl Keys {
    fn new(code: &Code) -> Self {
        let root = hkdf::Salt::new(hkdf::HKDF_SHA256, b"hari-learn-sync").extract(code);
        let derive = |info: &str| {
            let mut key = [0u8; 32];
            root.expand(&[info.as_bytes()], hkdf::HKDF_SHA256)
                .and_then(|okm| okm.fill(&mut key))
                .expect("32 bytes is a valid HKDF length");
            key
        };
        let seal = aead::UnboundKey::new(&aead::CHACHA20_POLY1305, &derive("v1 seal"))
            .expect("32 bytes is the key length");
        Self {
            token: hex(&derive("v1 token")),
            row: hmac::Key::new(hmac::HMAC_SHA256, &derive("v1 row")),
            nonce: hmac::Key::new(hmac::HMAC_SHA256, &derive("v1 nonce")),
            seal: aead::LessSafeKey::new(seal),
        }
    }

    fn row_key(&self, kind: &str, id: &str) -> String {
        hex(hmac::sign(&self.row, format!("{kind}\n{id}").as_bytes()).as_ref())
    }

    /// The nonce comes from the text itself, so the same record locks to the
    /// same data on every device and two texts never share one.
    fn lock(&self, record: &SyncRecord) -> Result<Locked, String> {
        let key = self.row_key(&record.kind, &record.id);
        let head = Head {
            kind: record.kind.clone(),
            id: record.id.clone(),
            updated_at: record.updated_at,
            deleted: record.deleted,
        };
        let mut text = serde_json::to_string(&head).map_err(|e| e.to_string())?;
        text.push('\n');
        text.push_str(&record.json);
        let mut sealed = text.into_bytes();
        let mut signer = hmac::Context::with_key(&self.nonce);
        signer.update(key.as_bytes());
        signer.update(b"\n");
        signer.update(&sealed);
        let mut nonce = [0u8; aead::NONCE_LEN];
        nonce.copy_from_slice(&signer.sign().as_ref()[..aead::NONCE_LEN]);
        self.seal
            .seal_in_place_append_tag(
                aead::Nonce::assume_unique_for_key(nonce),
                aead::Aad::from(bound(&key, record.updated_at)),
                &mut sealed,
            )
            .map_err(|_| "Could not lock a Learn record".to_string())?;
        let mut data = nonce.to_vec();
        data.append(&mut sealed);
        Ok(Locked {
            key,
            data: STANDARD.encode(data),
            updated_at: record.updated_at,
        })
    }

    /// None when it was changed on the way, or locked with another code.
    fn unlock(&self, locked: &Locked) -> Option<SyncRecord> {
        let mut data = STANDARD.decode(&locked.data).ok()?;
        if data.len() < aead::NONCE_LEN {
            return None;
        }
        let mut sealed = data.split_off(aead::NONCE_LEN);
        let nonce = aead::Nonce::try_assume_unique_for_key(&data).ok()?;
        let aad = aead::Aad::from(bound(&locked.key, locked.updated_at));
        let text =
            std::str::from_utf8(self.seal.open_in_place(nonce, aad, &mut sealed).ok()?).ok()?;
        let (head, json) = text.split_once('\n')?;
        let head: Head = serde_json::from_str(head).ok()?;
        let whole = head.updated_at == locked.updated_at
            && self.row_key(&head.kind, &head.id) == locked.key;
        whole.then(|| SyncRecord {
            kind: head.kind,
            id: head.id,
            json: json.to_owned(),
            updated_at: head.updated_at,
            deleted: head.deleted,
        })
    }
}

/// Ties a record's text to its place and time, so the server can't swap them.
fn bound(key: &str, updated_at: i64) -> String {
    format!("hari-learn|1|{key}|{updated_at}")
}

/// The address requests go to, from either address Convex's dashboard shows.
/// Only Convex's own hosts: the access token goes there.
fn clean_url(text: &str) -> Result<String, String> {
    let wrong = || {
        "Paste your Convex project’s address, like https://happy-otter-123.convex.site".to_string()
    };
    let text = text.trim();
    let text = if text.contains("://") {
        text.to_owned()
    } else {
        format!("https://{text}")
    };
    let url = url::Url::parse(&text).map_err(|_| wrong())?;
    let host = url.host_str().unwrap_or_default();
    let name = host
        .strip_suffix(".convex.site")
        .or_else(|| host.strip_suffix(".convex.cloud"))
        .ok_or_else(wrong)?;
    let plain = |part: &str| {
        !part.is_empty()
            && part
                .chars()
                .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
    };
    let good = url.scheme() == "https"
        && url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none()
        && name.split('.').count() <= 2
        && name.split('.').all(plain);
    good.then(|| format!("https://{name}.convex.site"))
        .ok_or_else(wrong)
}

/// This computer's place in the online copy.
#[derive(Debug, Clone, PartialEq)]
struct Link {
    url: String,
    copy: String,
    pulled: i64,
    pushed: i64,
    synced_at: Option<i64>,
}

pub(crate) fn ensure_table(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS learn_cloud (
           id INTEGER PRIMARY KEY CHECK (id = 1),
           url TEXT NOT NULL,
           copy TEXT NOT NULL,
           pulled INTEGER NOT NULL,
           pushed INTEGER NOT NULL,
           synced_at INTEGER
         );",
    )
}

fn read_link(conn: &Connection) -> rusqlite::Result<Option<Link>> {
    conn.query_row(
        "SELECT url, copy, pulled, pushed, synced_at FROM learn_cloud WHERE id = 1",
        [],
        |row| {
            Ok(Link {
                url: row.get(0)?,
                copy: row.get(1)?,
                pulled: row.get(2)?,
                pushed: row.get(3)?,
                synced_at: row.get(4)?,
            })
        },
    )
    .optional()
}

fn save_link(conn: &Connection, url: &str, copy: &str) -> rusqlite::Result<()> {
    // Nothing read and nothing sent yet; rows from before the counter are at 0.
    conn.execute(
        "INSERT OR REPLACE INTO learn_cloud (id, url, copy, pulled, pushed) VALUES (1, ?1, ?2, 0, -1)",
        params![url, copy],
    )
    .map(|_| ())
}

fn drop_link(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute("DELETE FROM learn_cloud", []).map(|_| ())
}

/// What the last request of a round sent: how far this table was read.
#[derive(Clone, Copy)]
struct Sent {
    rev: i64,
    more: bool,
}

struct Taken {
    /// Something here changed, so windows and phones have to hear about it.
    changed: bool,
    /// Something changed here while the request was away, and still has to go.
    pending: bool,
}

/// Saves a reply and moves this computer's place on, together.
fn take_reply(
    conn: &mut Connection,
    copy: &str,
    records: &[SyncRecord],
    pulled: i64,
    sent: Option<Sent>,
    now: i64,
) -> Result<Taken, Fault> {
    let tx = conn.transaction().map_err(Fault::said)?;
    // Turned off, or linked to another copy, while the request was away.
    let link = read_link(&tx)
        .map_err(Fault::said)?
        .filter(|link| link.copy == copy)
        .ok_or(Fault::Off)?;
    let before = learn::latest_rev(&tx).map_err(Fault::said)?;
    let changed = learn::adopt(&tx, records)?;
    let (pushed, pending) = match sent {
        None => (link.pushed, true),
        Some(sent) if sent.more || before > sent.rev => (sent.rev, true),
        // What just arrived is there already, so it needn't go back.
        Some(_) => (learn::latest_rev(&tx).map_err(Fault::said)?, false),
    };
    tx.execute(
        "UPDATE learn_cloud SET pulled = ?1, pushed = ?2, synced_at = ?3",
        params![pulled, pushed, now],
    )
    .map_err(Fault::said)?;
    tx.commit().map_err(Fault::said)?;
    Ok(Taken { changed, pending })
}

#[derive(Debug)]
enum Fault {
    /// Sync is off, so there is nothing to do.
    Off,
    /// There is no online copy with this code any more.
    Missing,
    /// The online copy belongs to another recovery code.
    Code,
    /// Worth trying again by itself.
    Later(String),
    Said(String),
}

impl Fault {
    fn said(error: impl std::fmt::Display) -> Self {
        Self::Said(error.to_string())
    }

    fn message(self) -> String {
        match self {
            Self::Off => "Learn sync is off.".into(),
            Self::Missing => "There’s no online copy with this recovery code.".into(),
            Self::Code => "This online copy opens with a different recovery code.".into(),
            Self::Later(message) | Self::Said(message) => message,
        }
    }
}

impl From<String> for Fault {
    fn from(message: String) -> Self {
        Self::Said(message)
    }
}

fn read_fault(status: u16, body: &str) -> Fault {
    let error = serde_json::from_str::<Value>(body)
        .ok()
        .and_then(|body| body["error"].as_str().map(str::to_owned));
    match (status, error.as_deref()) {
        (404, Some("missing")) => Fault::Missing,
        (401 | 403, Some("code")) => Fault::Code,
        (404, _) => Fault::Said(
            "This Convex project isn’t set up for Learn sync yet. See cloud/learn/README.md."
                .into(),
        ),
        (429 | 500..=599, _) => Fault::Later(format!(
            "Convex couldn’t answer just now ({status}). Hari tries again by itself."
        )),
        _ => Fault::Said(format!("Convex refused the request ({status}).")),
    }
}

fn post(url: &str, path: &str, token: &str, body: &Value) -> Result<Value, Fault> {
    let agent = ureq::AgentBuilder::new()
        .timeout(HTTP_TIMEOUT)
        .redirects(0)
        .build();
    let read = |response: ureq::Response| {
        let mut text = String::new();
        response
            .into_reader()
            .take(REPLY_MAX)
            .read_to_string(&mut text)
            .map(|_| text)
            .map_err(|_| offline())
    };
    match agent
        .post(&format!("{url}{path}"))
        .set("authorization", &format!("Bearer {token}"))
        .set("content-type", "application/json")
        .send_string(&body.to_string())
    {
        Ok(response) if response.status() == 200 => serde_json::from_str(&read(response)?)
            .map_err(|_| Fault::Said("Convex sent an answer Hari can’t read.".into())),
        Ok(response) => Err(read_fault(response.status(), "")),
        Err(ureq::Error::Status(status, response)) => {
            Err(read_fault(status, &read(response).unwrap_or_default()))
        }
        Err(ureq::Error::Transport(_)) => Err(offline()),
    }
}

fn offline() -> Fault {
    Fault::Later("Couldn’t reach Convex. Hari tries again when you’re online.".into())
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

fn with_store<T>(
    app: &AppHandle,
    work: impl FnOnce(&mut Connection) -> Result<T, Fault>,
) -> Result<T, Fault> {
    let store: State<'_, SessionStore> = app.state();
    let mut conn = store.lock_conn()?;
    work(&mut conn)
}

#[derive(Default)]
struct Now {
    syncing: bool,
    error: String,
}

static NOW: LazyLock<Mutex<Now>> = LazyLock::new(Default::default);
/// One sync, link or deletion at a time.
static TURN: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
/// The newest planned sync; an older one gives way to it.
static PLAN: AtomicU64 = AtomicU64::new(0);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LearnCloudStatus {
    on: bool,
    url: String,
    synced_at: Option<i64>,
    syncing: bool,
    error: String,
}

fn status(app: &AppHandle) -> Result<LearnCloudStatus, String> {
    let link =
        with_store(app, |conn| read_link(conn).map_err(Fault::said)).map_err(Fault::message)?;
    let now = NOW.lock().map_err(|e| e.to_string())?;
    Ok(LearnCloudStatus {
        on: link.is_some(),
        syncing: now.syncing,
        error: now.error.clone(),
        synced_at: link.as_ref().and_then(|link| link.synced_at),
        url: link.map(|link| link.url).unwrap_or_default(),
    })
}

/// Notes what is going on and tells every window. Runs on the blocking pool.
fn tell(app: &AppHandle, syncing: bool, error: String) {
    if let Ok(mut now) = NOW.lock() {
        *now = Now { syncing, error };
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

/// Trades changes until neither side has more. The database is never held
/// while a request is away.
fn sync_all(app: &AppHandle) -> Result<(), Fault> {
    let link = with_store(app, |conn| read_link(conn).map_err(Fault::said))?.ok_or(Fault::Off)?;
    let code = saved_code(app)?.ok_or_else(|| {
        Fault::Said(
            "The recovery code is missing on this computer. Turn sync off and on again with it."
                .into(),
        )
    })?;
    let keys = Keys::new(&code);
    let (mut pulled, mut pushed) = (link.pulled, link.pushed);
    loop {
        let page = with_store(app, |conn| {
            learn::changes_since(conn, pushed, SEND_BYTES).map_err(Fault::said)
        })?;
        let mut locked = Vec::with_capacity(page.records.len());
        for record in &page.records {
            let record = keys.lock(record)?;
            // Learn's own limit is lower; one odd record mustn't stop the rest.
            if record.data.len() <= DATA_MAX {
                locked.push(record);
            }
        }
        let batches = batches(locked);
        let count = batches.len();
        let mut again = false;
        for (index, batch) in batches.into_iter().enumerate() {
            let body = json!({ "copy": link.copy, "since": pulled, "records": batch });
            let reply: Reply =
                serde_json::from_value(post(&link.url, "/learn/sync", &keys.token, &body)?)
                    .map_err(|_| Fault::Said("Convex sent an answer Hari can’t read.".into()))?;
            let records: Vec<SyncRecord> = reply
                .records
                .iter()
                .filter_map(|record| {
                    let open = keys.unlock(record);
                    if open.is_none() {
                        eprintln!("monocode: Learn sync skipped a record it couldn't unlock");
                    }
                    open
                })
                .collect();
            let sent = (index + 1 == count).then_some(Sent {
                rev: page.rev,
                more: page.more,
            });
            let taken = with_store(app, |conn| {
                take_reply(conn, &link.copy, &records, reply.rev, sent, now_millis())
            })?;
            if taken.changed {
                learn::announce(app, None);
            }
            pulled = reply.rev;
            again = reply.more || taken.pending;
        }
        if !again {
            return Ok(());
        }
        pushed = with_store(app, |conn| read_link(conn).map_err(Fault::said))?
            .ok_or(Fault::Off)?
            .pushed;
    }
}

/// Syncs once, says how it went, and plans another try when that could help.
async fn sync(app: AppHandle) -> Result<(), String> {
    let _turn = TURN.lock().await;
    PLAN.fetch_add(1, Ordering::SeqCst);
    let retry = crate::background_work::store(app.clone(), |app| {
        if with_store(app, |conn| read_link(conn).map_err(Fault::said))
            .map_err(Fault::message)?
            .is_none()
        {
            return Ok(false);
        }
        tell(app, true, String::new());
        let (retry, error) = match sync_all(app) {
            Ok(()) | Err(Fault::Off) => (false, String::new()),
            Err(Fault::Missing) => {
                // Deleted from another device: everything stays here, unsynced.
                let error = with_store(app, |conn| drop_link(conn).map_err(Fault::said))
                    .map_err(Fault::message)
                    .and_then(|()| forget_code(app))
                    .err()
                    .unwrap_or_else(|| {
                        "The online copy was deleted, so sync is off. Everything is still on this computer.".into()
                    });
                (false, error)
            }
            Err(Fault::Later(message)) => (true, message),
            Err(fault) => (false, fault.message()),
        };
        tell(app, false, error);
        Ok(retry)
    })
    .await?;
    if retry {
        plan(&app, RETRY);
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
                eprintln!("monocode: Learn sync: {error}");
            }
        }
    });
}

/// Something in Learn changed on this computer, or came from a paired phone.
pub(crate) fn changed(app: &AppHandle) {
    plan(app, SETTLE);
}

pub(crate) fn init(app: &AppHandle) {
    plan(app, AFTER_START);
}

#[tauri::command]
pub async fn learn_cloud_status(app: AppHandle) -> Result<LearnCloudStatus, String> {
    crate::background_work::store(app, status).await
}

/// Links this computer: to a new online copy, or with a code to the one it opens.
#[tauri::command]
pub async fn learn_cloud_connect(
    app: AppHandle,
    url: String,
    code: Option<String>,
) -> Result<(), String> {
    let url = clean_url(&url)?;
    let code = code
        .map(|text| {
            read_code(&text).ok_or("This recovery code isn’t complete, or has a wrong character.")
        })
        .transpose()?;
    {
        let _turn = TURN.lock().await;
        crate::background_work::store(app.clone(), move |app| {
            connect(app, &url, code).map_err(Fault::message)
        })
        .await?;
    }
    sync(app).await
}

fn connect(app: &AppHandle, url: &str, given: Option<Code>) -> Result<(), Fault> {
    if with_store(app, |conn| read_link(conn).map_err(Fault::said))?.is_some() {
        return Err(Fault::Said("Learn sync is already on.".into()));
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
    let reply = post(url, "/learn/open", &keys.token, &json!({ "create": create })).map_err(|fault| match fault {
        Fault::Code if create => Fault::Said(
            "This Convex project already has an online copy. Choose “I have a recovery code” to use it.".into(),
        ),
        Fault::Missing => {
            Fault::Said("This Convex project has no online copy yet. Start a new one instead.".into())
        }
        other => other,
    })?;
    let copy = reply["copy"]
        .as_str()
        .ok_or_else(|| Fault::Said("Convex sent an answer Hari can’t read.".into()))?;
    if given.is_some() {
        save_code(app, &code)?;
    }
    with_store(app, |conn| save_link(conn, url, copy).map_err(Fault::said))
}

#[derive(Debug, Clone, Serialize)]
pub struct LearnCloudCode {
    code: String,
    /// What the phone scans.
    link: String,
}

#[tauri::command]
pub async fn learn_cloud_code(app: AppHandle) -> Result<LearnCloudCode, String> {
    crate::background_work::store(app, |app| {
        let link = with_store(app, |conn| read_link(conn).map_err(Fault::said))
            .and_then(|link| link.ok_or(Fault::Off))
            .map_err(Fault::message)?;
        let code = saved_code(app)?.ok_or("The recovery code is missing on this computer.")?;
        let code = write_code(&code);
        Ok(LearnCloudCode {
            link: format!("harilearn1 {} {code}", link.url),
            code,
        })
    })
    .await
}

#[tauri::command]
pub async fn learn_cloud_sync(app: AppHandle) -> Result<(), String> {
    sync(app).await
}

/// Turns sync off here. With `erase` the online copy goes first, for every
/// device; without it, the recovery code stays so turning it on is one step.
#[tauri::command]
pub async fn learn_cloud_disconnect(app: AppHandle, erase: bool) -> Result<(), String> {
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
                match post(
                    &link.url,
                    "/learn/erase",
                    &Keys::new(&code).token,
                    &json!({}),
                ) {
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
        tell(app, false, String::new());
        done
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::learn::LearnPut;

    fn code() -> Code {
        std::array::from_fn(|at| (at * 13 + 7) as u8)
    }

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
        let conn = Connection::open_in_memory().unwrap();
        learn::ensure_table(&conn).unwrap();
        save_link(&conn, "https://a.convex.site", "copy").unwrap();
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

    #[test]
    fn a_code_reads_back_however_it_is_typed() {
        let text = write_code(&code());
        assert_eq!(text.len(), 39);
        assert_eq!(read_code(&text), Some(code()));
        assert_eq!(
            read_code(&text.to_lowercase().replace('-', " ")),
            Some(code())
        );
        let alike = write_code(&[0; CODE_BYTES]).replace('0', "O");
        assert_eq!(read_code(&alike), Some([0; CODE_BYTES]));
        assert_eq!(read_code(&text[1..]), None);
        assert_eq!(read_code(&text.replace('-', "!")), None);
    }

    /// The phone's tests read the same file, so both lock records alike.
    #[test]
    fn locks_records_in_the_shared_format() {
        let shared: Value =
            serde_json::from_str(include_str!("../testdata/learn_cloud.json")).unwrap();
        let code = read_code(shared["code"].as_str().unwrap()).unwrap();
        let keys = Keys::new(&code);
        assert_eq!(keys.token, shared["token"].as_str().unwrap());
        for case in shared["records"].as_array().unwrap() {
            let record: SyncRecord = serde_json::from_value(case["record"].clone()).unwrap();
            let locked: Locked = serde_json::from_value(case["locked"].clone()).unwrap();
            assert_eq!(keys.lock(&record).unwrap(), locked);
            assert_eq!(keys.unlock(&locked), Some(record));
        }
    }

    #[test]
    fn a_changed_or_moved_record_does_not_open() {
        let keys = Keys::new(&code());
        let locked = keys.lock(&row("a", "{}", 5)).unwrap();
        let other = keys.lock(&row("b", "{}", 5)).unwrap();
        let bad = [
            Locked {
                updated_at: 6,
                ..locked.clone()
            },
            Locked {
                key: other.key,
                ..locked.clone()
            },
            Locked {
                data: "AAAA".into(),
                ..locked.clone()
            },
            Locked {
                data: "not base64".into(),
                ..locked.clone()
            },
        ];
        for record in bad {
            assert_eq!(keys.unlock(&record), None);
        }
        assert_eq!(Keys::new(&[1; CODE_BYTES]).unlock(&locked), None);
    }

    #[test]
    fn only_convex_addresses_are_used() {
        for good in [
            "https://happy-otter-123.convex.site",
            " https://happy-otter-123.convex.cloud/ ",
            "happy-otter-123.convex.cloud",
        ] {
            assert_eq!(
                clean_url(good).unwrap(),
                "https://happy-otter-123.convex.site"
            );
        }
        assert_eq!(
            clean_url("https://a-1.eu-west-1.convex.cloud").unwrap(),
            "https://a-1.eu-west-1.convex.site"
        );
        for bad in [
            "",
            "http://a.convex.site",
            "https://a.convex.site:8080",
            "https://user@a.convex.site",
            "https://convex.site",
            "https://a.convex.site.example.com",
            "https://example.com/a.convex.site",
        ] {
            assert!(clean_url(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn what_arrives_does_not_go_back() {
        let mut conn = conn();
        put(&mut conn, "mine", "{}", 10);
        let page = learn::changes_since(&conn, -1, SEND_BYTES).unwrap();
        let sent = Some(Sent {
            rev: page.rev,
            more: page.more,
        });
        let taken = take_reply(
            &mut conn,
            "copy",
            &[row("theirs", r#"{"n":1}"#, 20)],
            7,
            sent,
            99,
        )
        .unwrap();
        assert!(taken.changed && !taken.pending);
        let link = read_link(&conn).unwrap().unwrap();
        assert_eq!((link.pulled, link.synced_at), (7, Some(99)));
        assert!(learn::changes_since(&conn, link.pushed, SEND_BYTES)
            .unwrap()
            .records
            .is_empty());
    }

    #[test]
    fn an_edit_made_meanwhile_still_goes() {
        let mut conn = conn();
        put(&mut conn, "mine", "{}", 10);
        let page = learn::changes_since(&conn, -1, SEND_BYTES).unwrap();
        let sent = Some(Sent {
            rev: page.rev,
            more: page.more,
        });
        put(&mut conn, "mine", r#"{"n":2}"#, 30);
        // The online copy is older than the edit, so the edit stays.
        let taken = take_reply(
            &mut conn,
            "copy",
            &[row("mine", r#"{"n":1}"#, 20)],
            7,
            sent,
            99,
        )
        .unwrap();
        assert!(!taken.changed && taken.pending);
        assert_eq!(
            cards(&conn),
            [("mine".to_string(), r#"{"n":2}"#.to_string())]
        );
        let pushed = read_link(&conn).unwrap().unwrap().pushed;
        assert_eq!(
            learn::changes_since(&conn, pushed, SEND_BYTES)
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
        let gone = SyncRecord {
            deleted: true,
            ..row("gone", "{}", 20)
        };
        let incoming = [row("tie", r#"{"n":2}"#, 10), gone];
        take_reply(
            &mut conn,
            "copy",
            &incoming,
            7,
            Some(Sent {
                rev: 2,
                more: false,
            }),
            99,
        )
        .unwrap();
        assert_eq!(
            cards(&conn),
            [("tie".to_string(), r#"{"n":2}"#.to_string())]
        );
    }

    #[test]
    fn a_reply_after_turning_off_changes_nothing() {
        let mut conn = conn();
        drop_link(&conn).unwrap();
        let reply = take_reply(&mut conn, "copy", &[row("a", "{}", 1)], 7, None, 99);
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

    #[test]
    fn tells_a_deleted_copy_from_a_project_without_sync() {
        assert!(matches!(
            read_fault(404, r#"{"error":"missing"}"#),
            Fault::Missing
        ));
        assert!(matches!(
            read_fault(404, "No matching routes found"),
            Fault::Said(_)
        ));
        assert!(matches!(
            read_fault(403, r#"{"error":"code"}"#),
            Fault::Code
        ));
        assert!(matches!(read_fault(503, ""), Fault::Later(_)));
    }
}
