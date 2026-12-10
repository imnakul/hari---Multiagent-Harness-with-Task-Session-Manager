//! Fork (L-494): scheduled prompts. A prompt set to run later, in a new chat
//! or an existing session, made on the desktop or the phone (Hari). They live
//! here, in the session store, and the phone keeps a copy.
//!
//! A run goes through the same path as a phone request
//! (`mobile_access::dispatch_local`), so the window that owns the project or
//! session starts the chat or sends the message. Each schedule is claimed in
//! the database before it runs (`waiting` → `running`), so the desktop's own
//! timer and the phone's wake-and-run can't both send it. It runs once: a
//! failure is recorded with its reason and never retried.
use std::collections::BTreeMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use tauri::{AppHandle, Emitter, Manager};

use crate::session_store::{now_millis, validate_id, SessionStore};

pub(crate) const CHANGED: &str = "monocode:scheduled-prompts-changed";
const FINISHED: &str = "monocode:scheduled-prompt-finished";
const METHODS: [&str; 4] = [
    "schedules.list",
    "schedules.save",
    "schedules.delete",
    "schedules.run",
];
/// How late the desktop's own timer still sends (a short sleep, a slow start).
const GRACE_MS: i64 = 15 * 60_000;
/// How late a run the phone asks for still sends: it woke the computer for it.
const PHONE_GRACE_MS: i64 = 6 * 60 * 60_000;
/// The phone's clock may run a little ahead of the computer's.
const EARLY_MS: i64 = 2 * 60_000;
/// Finished schedules stay listed this long, so both sides can show the result.
const KEEP_FINISHED_MS: i64 = 7 * 24 * 60 * 60_000;
const WAITING_MAX: i64 = 200;
const TEXT_MAX: usize = 100_000;
const NAME_MAX: usize = 300;
const LATE_ERROR: &str = "The computer was off or asleep at the set time";

/// Set once a window listens for runs; nothing is claimed before, so a
/// schedule due during startup waits for the window instead of failing.
static READY: AtomicBool = AtomicBool::new(false);

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Status {
    Waiting,
    Running,
    Sent,
    Failed,
}

impl Status {
    fn as_str(self) -> &'static str {
        match self {
            Status::Waiting => "waiting",
            Status::Running => "running",
            Status::Sent => "sent",
            Status::Failed => "failed",
        }
    }
}

/// What either side can set. Status and results belong to the computer.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScheduleInput {
    id: String,
    run_at: i64,
    project_id: String,
    #[serde(default)]
    project_name: String,
    #[serde(default)]
    session_id: Option<String>,
    #[serde(default)]
    session_title: Option<String>,
    #[serde(default)]
    harness: Option<String>,
    #[serde(default)]
    model: Option<String>,
    #[serde(default)]
    provider_account_id: Option<String>,
    #[serde(default)]
    model_settings: Option<BTreeMap<String, String>>,
    #[serde(default)]
    runtime_mode: Option<String>,
    text: String,
    #[serde(default)]
    created_on: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ScheduledPrompt {
    id: String,
    run_at: i64,
    project_id: String,
    project_name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    session_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    session_title: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    harness: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    model: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    provider_account_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    model_settings: Option<BTreeMap<String, String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    runtime_mode: Option<String>,
    text: String,
    created_on: String,
    status: Status,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    result_session_id: Option<String>,
    created_at: i64,
    updated_at: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    finished_at: Option<i64>,
}

pub(crate) fn ensure_table(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS scheduled_prompts (
           id TEXT PRIMARY KEY,
           run_at INTEGER NOT NULL,
           status TEXT NOT NULL,
           body TEXT NOT NULL
         );
         CREATE INDEX IF NOT EXISTS scheduled_prompts_waiting
         ON scheduled_prompts (run_at) WHERE status = 'waiting';",
    )
}

fn clean(value: &str, max: usize) -> String {
    value.trim().chars().take(max).collect()
}

fn optional(value: Option<String>, max: usize) -> Option<String> {
    value
        .map(|value| clean(&value, max))
        .filter(|value| !value.is_empty())
}

fn validate(input: ScheduleInput, now: i64) -> Result<ScheduledPrompt, String> {
    validate_id(&input.id, "schedule")?;
    if input.id.len() > 128 {
        return Err("Invalid schedule id".into());
    }
    if input.run_at <= 0 || input.run_at > now + 366 * 24 * 60 * 60_000 {
        return Err("Choose a time within the next year".into());
    }
    let project_id = clean(&input.project_id, 256);
    if project_id.is_empty() {
        return Err("Choose a project".into());
    }
    let session_id = optional(input.session_id, 128);
    if let Some(id) = &session_id {
        validate_id(id, "session")?;
    }
    let text = input.text.trim().to_string();
    if text.is_empty() || text.chars().count() > TEXT_MAX {
        return Err("Enter a prompt under 100,000 characters".into());
    }
    let model_settings = input.model_settings.map(|settings| {
        settings
            .into_iter()
            .filter(|(key, value)| key.len() <= 64 && value.len() <= 64)
            .take(32)
            .collect::<BTreeMap<_, _>>()
    });
    let created_on = match input.created_on.as_deref() {
        Some("phone") => "phone",
        _ => "desktop",
    };
    Ok(ScheduledPrompt {
        id: input.id,
        run_at: input.run_at,
        project_id,
        project_name: clean(&input.project_name, NAME_MAX),
        session_title: session_id
            .as_ref()
            .and(optional(input.session_title, NAME_MAX)),
        session_id,
        harness: optional(input.harness, 64),
        model: optional(input.model, 256),
        provider_account_id: optional(input.provider_account_id, 128),
        model_settings,
        runtime_mode: optional(input.runtime_mode, 32),
        text,
        created_on: created_on.into(),
        status: Status::Waiting,
        error: None,
        result_session_id: None,
        created_at: now,
        updated_at: now,
        finished_at: None,
    })
}

fn get(conn: &Connection, id: &str) -> Result<Option<ScheduledPrompt>, String> {
    conn.query_row(
        "SELECT body FROM scheduled_prompts WHERE id = ?1",
        [id],
        |row| row.get::<_, String>(0),
    )
    .optional()
    .map_err(|error| error.to_string())?
    .map(|body| serde_json::from_str(&body).map_err(|error| error.to_string()))
    .transpose()
}

fn put(conn: &Connection, prompt: &ScheduledPrompt) -> Result<(), String> {
    let body = serde_json::to_string(prompt).map_err(|error| error.to_string())?;
    conn.execute(
        "INSERT INTO scheduled_prompts (id, run_at, status, body) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(id) DO UPDATE SET run_at = excluded.run_at,
           status = excluded.status, body = excluded.body",
        params![prompt.id, prompt.run_at, prompt.status.as_str(), body],
    )
    .map_err(|error| error.to_string())?;
    Ok(())
}

fn list(conn: &Connection) -> Result<Vec<ScheduledPrompt>, String> {
    let mut statement = conn
        .prepare("SELECT body FROM scheduled_prompts ORDER BY run_at, id")
        .map_err(|error| error.to_string())?;
    let rows = statement
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|error| error.to_string())?;
    let mut prompts = Vec::new();
    for body in rows {
        let body = body.map_err(|error| error.to_string())?;
        // A row this version can't read is skipped rather than hiding the rest.
        if let Ok(prompt) = serde_json::from_str(&body) {
            prompts.push(prompt);
        }
    }
    Ok(prompts)
}

/// Adds a schedule or changes one still waiting.
fn save(conn: &mut Connection, input: ScheduleInput, now: i64) -> Result<ScheduledPrompt, String> {
    let mut prompt = validate(input, now)?;
    let tx = conn.transaction().map_err(|error| error.to_string())?;
    match get(&tx, &prompt.id)? {
        Some(existing) if existing.status != Status::Waiting => {
            return Err("This schedule has already run".into());
        }
        Some(existing) => {
            prompt.created_at = existing.created_at;
            prompt.created_on = existing.created_on;
        }
        None => {
            let waiting: i64 = tx
                .query_row(
                    "SELECT COUNT(*) FROM scheduled_prompts WHERE status = 'waiting'",
                    [],
                    |row| row.get(0),
                )
                .map_err(|error| error.to_string())?;
            if waiting >= WAITING_MAX {
                return Err("Too many waiting schedules; delete some first".into());
            }
        }
    }
    if prompt.run_at <= now {
        return Err("Choose a time in the future".into());
    }
    put(&tx, &prompt)?;
    tx.commit().map_err(|error| error.to_string())?;
    Ok(prompt)
}

fn delete(conn: &Connection, id: &str) -> Result<(), String> {
    validate_id(id, "schedule")?;
    if get(conn, id)?.is_some_and(|prompt| prompt.status == Status::Running) {
        return Err("This schedule is being sent now".into());
    }
    conn.execute("DELETE FROM scheduled_prompts WHERE id = ?1", [id])
        .map_err(|error| error.to_string())?;
    Ok(())
}

/// Claims every due schedule once. Those within the grace window come back to
/// run; later ones are failed with the reason. Old finished ones are removed.
/// Also says whether any row changed without running (failed late, removed).
fn take_due(conn: &mut Connection, now: i64) -> Result<(Vec<ScheduledPrompt>, bool), String> {
    let tx = conn.transaction().map_err(|error| error.to_string())?;
    let due = {
        let mut statement = tx
            .prepare(
                "SELECT body FROM scheduled_prompts
                 WHERE status = 'waiting' AND run_at <= ?1 ORDER BY run_at, id",
            )
            .map_err(|error| error.to_string())?;
        let rows = statement
            .query_map([now], |row| row.get::<_, String>(0))
            .map_err(|error| error.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|error| error.to_string())?;
        rows.into_iter()
            .filter_map(|body| serde_json::from_str::<ScheduledPrompt>(&body).ok())
            .collect::<Vec<_>>()
    };
    let mut run = Vec::new();
    let mut changed = false;
    for mut prompt in due {
        prompt.updated_at = now;
        if now - prompt.run_at > GRACE_MS {
            prompt.status = Status::Failed;
            prompt.error = Some(LATE_ERROR.into());
            prompt.finished_at = Some(now);
            changed = true;
        } else {
            prompt.status = Status::Running;
            run.push(prompt.clone());
        }
        put(&tx, &prompt)?;
    }
    let removed = tx
        .execute(
            "DELETE FROM scheduled_prompts WHERE status IN ('sent', 'failed') AND run_at < ?1",
            [now - KEEP_FINISHED_MS],
        )
        .map_err(|error| error.to_string())?;
    tx.commit().map_err(|error| error.to_string())?;
    Ok((run, changed || removed > 0))
}

enum Claim {
    /// Claimed now: this caller sends it.
    Run(ScheduledPrompt),
    /// Already running or finished elsewhere, or not due yet.
    Current(ScheduledPrompt),
}

/// The phone asks to run one schedule now. A schedule the computer hasn't
/// heard of yet (made on the phone while it was off) comes along and is added.
fn claim(
    conn: &mut Connection,
    id: &str,
    carried: Option<ScheduleInput>,
    now: i64,
) -> Result<Claim, String> {
    validate_id(id, "schedule")?;
    let tx = conn.transaction().map_err(|error| error.to_string())?;
    let prompt = match get(&tx, id)? {
        Some(prompt) => prompt,
        None => {
            let input = carried.ok_or("This schedule was deleted")?;
            let prompt = validate(input, now)?;
            if prompt.id != id {
                return Err("Invalid schedule".into());
            }
            prompt
        }
    };
    if prompt.status != Status::Waiting {
        return Ok(Claim::Current(prompt));
    }
    if prompt.run_at > now + EARLY_MS {
        return Ok(Claim::Current(prompt));
    }
    let mut prompt = prompt;
    prompt.updated_at = now;
    let claimed = now - prompt.run_at <= PHONE_GRACE_MS;
    if claimed {
        prompt.status = Status::Running;
    } else {
        prompt.status = Status::Failed;
        prompt.error = Some(LATE_ERROR.into());
        prompt.finished_at = Some(now);
    }
    put(&tx, &prompt)?;
    tx.commit().map_err(|error| error.to_string())?;
    Ok(if claimed {
        Claim::Run(prompt)
    } else {
        Claim::Current(prompt)
    })
}

fn finish(
    conn: &Connection,
    id: &str,
    outcome: &Result<Option<String>, String>,
    now: i64,
) -> Result<Option<ScheduledPrompt>, String> {
    let Some(mut prompt) = get(conn, id)? else {
        return Ok(None);
    };
    prompt.updated_at = now;
    prompt.finished_at = Some(now);
    match outcome {
        Ok(session_id) => {
            prompt.status = Status::Sent;
            prompt.result_session_id = session_id.clone().or(prompt.session_id.clone());
            prompt.error = None;
        }
        Err(error) => {
            prompt.status = Status::Failed;
            prompt.error = Some(clean(error, 500));
        }
    }
    put(conn, &prompt)?;
    Ok(Some(prompt))
}

/// A schedule left running when MonoCode stopped may or may not have been
/// sent; mark it failed rather than risk sending it twice.
fn recover(conn: &Connection, now: i64) -> Result<(), String> {
    let stuck = list(conn)?
        .into_iter()
        .filter(|prompt| prompt.status == Status::Running);
    for prompt in stuck {
        finish(
            conn,
            &prompt.id,
            &Err("MonoCode closed while sending; check the session".into()),
            now,
        )?;
    }
    Ok(())
}

fn with_store<T>(
    app: &AppHandle,
    work: impl FnOnce(&mut Connection) -> Result<T, String>,
) -> Result<T, String> {
    let store = app.state::<SessionStore>();
    let mut conn = store.lock_conn()?;
    work(&mut conn)
}

/// The phone method's parameters for one run, keeping only what is set, so an
/// absent account means "the project's account", as on the phone.
fn run_params(prompt: &ScheduledPrompt) -> Value {
    let mut params = Map::new();
    params.insert("text".into(), json!(prompt.text));
    match &prompt.session_id {
        Some(session) => {
            params.insert("conversationId".into(), json!(session));
            params.insert("whenIdle".into(), json!(true));
        }
        None => {
            params.insert("projectId".into(), json!(prompt.project_id));
            if let (Some(harness), Some(model)) = (&prompt.harness, &prompt.model) {
                params.insert("harness".into(), json!(harness));
                params.insert("model".into(), json!(model));
            }
            if let Some(account) = &prompt.provider_account_id {
                params.insert("providerAccountId".into(), json!(account));
            }
            if let Some(settings) = &prompt.model_settings {
                params.insert("modelSettings".into(), json!(settings));
            }
            if let Some(mode) = &prompt.runtime_mode {
                params.insert("runtimeMode".into(), json!(mode));
            }
        }
    }
    Value::Object(params)
}

async fn send(app: &AppHandle, prompt: &ScheduledPrompt) -> Result<Option<String>, String> {
    let method = if prompt.session_id.is_some() {
        "conversation.send"
    } else {
        "session.start"
    };
    let command_id = format!("schedule:{}", prompt.id);
    let result =
        crate::mobile_access::dispatch_local(app, method, run_params(prompt), &command_id).await?;
    Ok(result["sessionId"].as_str().map(str::to_owned))
}

/// Sends a claimed schedule and records the result.
async fn run(app: &AppHandle, prompt: ScheduledPrompt) -> ScheduledPrompt {
    let outcome = send(app, &prompt).await;
    let id = prompt.id.clone();
    let finished = with_store(app, |conn| finish(conn, &id, &outcome, now_millis()));
    let finished = match finished {
        Ok(Some(finished)) => finished,
        Ok(None) => prompt,
        Err(error) => {
            eprintln!("Could not record a scheduled prompt's result: {error}");
            prompt
        }
    };
    let _ = app.emit(CHANGED, ());
    let _ = app.emit(FINISHED, &finished);
    finished
}

pub(crate) fn init(app: &AppHandle) {
    if let Err(error) = with_store(app, |conn| recover(conn, now_millis())) {
        eprintln!("Could not check scheduled prompts: {error}");
    }
    let app = app.clone();
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(10));
        if !READY.load(Ordering::Acquire) {
            continue;
        }
        let due = with_store(&app, |conn| take_due(conn, now_millis()));
        let (due, changed) = match due {
            Ok(value) => value,
            Err(error) => {
                eprintln!("Could not check scheduled prompts: {error}");
                continue;
            }
        };
        if due.is_empty() && !changed {
            continue;
        }
        let _ = app.emit(CHANGED, ());
        for prompt in due {
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                run(&app, prompt).await;
            });
        }
    });
}

#[tauri::command]
pub fn scheduled_prompts_ready() {
    READY.store(true, Ordering::Release);
}

#[tauri::command]
pub async fn scheduled_prompt_list(app: AppHandle) -> Result<Vec<ScheduledPrompt>, String> {
    crate::background_work::store(app, |app| with_store(app, |conn| list(conn))).await
}

#[tauri::command]
pub async fn scheduled_prompt_save(
    app: AppHandle,
    schedule: ScheduleInput,
) -> Result<ScheduledPrompt, String> {
    crate::background_work::store(app, move |app| {
        let saved = with_store(app, |conn| save(conn, schedule, now_millis()))?;
        let _ = app.emit(CHANGED, ());
        Ok(saved)
    })
    .await
}

#[tauri::command]
pub async fn scheduled_prompt_delete(app: AppHandle, id: String) -> Result<(), String> {
    crate::background_work::store(app, move |app| {
        with_store(app, |conn| delete(conn, &id))?;
        let _ = app.emit(CHANGED, ());
        Ok(())
    })
    .await
}

pub(crate) fn handles(method: &str) -> bool {
    METHODS.contains(&method)
}

fn input(value: &Value) -> Result<ScheduleInput, String> {
    serde_json::from_value(value.clone()).map_err(|_| "Invalid schedule".to_string())
}

/// The phone's requests (Hari). `schedules.run` is the phone's alarm: it may
/// have just woken the computer, and waits for the result to show it.
pub(crate) async fn handle(app: &AppHandle, method: &str, params: Value) -> Result<Value, String> {
    match method {
        "schedules.list" => {
            let prompts = scheduled_prompt_list(app.clone()).await?;
            Ok(json!({ "schedules": prompts }))
        }
        "schedules.save" => {
            let schedule = input(&params["schedule"])?;
            let saved = scheduled_prompt_save(app.clone(), schedule).await?;
            Ok(json!({ "schedule": saved }))
        }
        "schedules.delete" => {
            let id = params["id"].as_str().ok_or("Missing schedule")?.to_owned();
            scheduled_prompt_delete(app.clone(), id).await?;
            Ok(Value::Null)
        }
        "schedules.run" => {
            let id = params["id"].as_str().ok_or("Missing schedule")?.to_owned();
            if params["woke"] == true {
                // As the plan says: a run the phone woke the computer for
                // keeps the monitor off.
                let off =
                    tauri::async_runtime::spawn_blocking(crate::mobile_pc::monitor_off_marked)
                        .await
                        .map_err(|error| error.to_string())
                        .and_then(|result| result);
                if let Err(error) = off {
                    eprintln!("Could not turn the monitor off: {error}");
                }
            }
            let carried = if params["schedule"].is_object() {
                Some(input(&params["schedule"])?)
            } else {
                None
            };
            // The window may still be starting after a wake; it is ready once
            // it listens. Wait a little for it rather than fail.
            for _ in 0..60 {
                if READY.load(Ordering::Acquire) {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(500)).await;
            }
            if !READY.load(Ordering::Acquire) {
                return Err("MonoCode is still starting; try again".into());
            }
            let claimed = crate::background_work::store(app.clone(), move |app| {
                with_store(app, |conn| claim(conn, &id, carried, now_millis()))
            })
            .await?;
            let prompt = match claimed {
                Claim::Run(prompt) => {
                    let _ = app.emit(CHANGED, ());
                    run(app, prompt).await
                }
                Claim::Current(prompt) if prompt.status == Status::Running => {
                    wait_for_result(app, prompt).await
                }
                Claim::Current(prompt) => {
                    if prompt.status == Status::Failed {
                        let _ = app.emit(CHANGED, ());
                    }
                    prompt
                }
            };
            Ok(json!({ "schedule": prompt }))
        }
        _ => Err("Unsupported mobile operation".into()),
    }
}

/// The desktop's own timer is sending it: wait briefly for its result.
async fn wait_for_result(app: &AppHandle, prompt: ScheduledPrompt) -> ScheduledPrompt {
    let mut latest = prompt;
    for _ in 0..40 {
        tokio::time::sleep(Duration::from_millis(500)).await;
        let id = latest.id.clone();
        match with_store(app, |conn| get(conn, &id)) {
            Ok(Some(current)) => {
                latest = current;
                if latest.status != Status::Running {
                    break;
                }
            }
            Ok(None) | Err(_) => break,
        }
    }
    latest
}

#[cfg(test)]
mod tests {
    use super::*;

    fn conn() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        ensure_table(&conn).unwrap();
        conn
    }

    fn input(id: &str, run_at: i64) -> ScheduleInput {
        serde_json::from_value(json!({
            "id": id,
            "runAt": run_at,
            "projectId": "project-1",
            "projectName": "Mono",
            "harness": "claude",
            "model": "opus",
            "text": "  Fix the build  ",
            "createdOn": "phone",
        }))
        .unwrap()
    }

    #[test]
    fn save_validates_and_keeps_the_first_creation() {
        let mut conn = conn();
        let saved = save(&mut conn, input("a", 2_000), 1_000).unwrap();
        assert_eq!(saved.text, "Fix the build");
        assert_eq!(saved.created_on, "phone");
        assert_eq!(saved.status, Status::Waiting);
        let edited = save(&mut conn, input("a", 3_000), 1_500).unwrap();
        assert_eq!(edited.created_at, 1_000);
        assert_eq!(edited.run_at, 3_000);
        assert!(save(&mut conn, input("b", 900), 1_000).is_err());
        assert!(save(&mut conn, input("bad id", 2_000), 1_000).is_err());
        let mut empty = input("c", 2_000);
        empty.text = "   ".into();
        assert!(save(&mut conn, empty, 1_000).is_err());
        assert_eq!(list(&conn).unwrap().len(), 1);
    }

    #[test]
    fn a_session_title_is_kept_only_with_a_session() {
        let mut conn = conn();
        let mut new_chat = input("a", 2_000);
        new_chat.session_title = Some("Old title".into());
        assert_eq!(
            save(&mut conn, new_chat, 1_000).unwrap().session_title,
            None
        );
        let mut existing = input("b", 2_000);
        existing.session_id = Some("session-1".into());
        existing.session_title = Some("Old title".into());
        let saved = save(&mut conn, existing, 1_000).unwrap();
        assert_eq!(saved.session_title.as_deref(), Some("Old title"));
    }

    #[test]
    fn due_schedules_are_claimed_once_and_late_ones_fail() {
        let mut conn = conn();
        save(&mut conn, input("soon", 2_000), 1_000).unwrap();
        save(&mut conn, input("late", 2_000), 1_000).unwrap();
        save(&mut conn, input("later", 10_000_000), 1_000).unwrap();
        // "late" is pushed past the grace window by a direct edit of its time.
        let mut late = get(&conn, "late").unwrap().unwrap();
        late.run_at = 2_000 - GRACE_MS;
        put(&conn, &late).unwrap();
        let (run, changed) = take_due(&mut conn, 2_500).unwrap();
        assert!(changed);
        assert_eq!(
            run.iter().map(|p| p.id.as_str()).collect::<Vec<_>>(),
            ["soon"]
        );
        assert!(take_due(&mut conn, 3_000).unwrap().0.is_empty());
        let late = get(&conn, "late").unwrap().unwrap();
        assert_eq!(late.status, Status::Failed);
        assert_eq!(late.error.as_deref(), Some(LATE_ERROR));
        assert_eq!(
            get(&conn, "later").unwrap().unwrap().status,
            Status::Waiting
        );
    }

    #[test]
    fn running_or_finished_schedules_cannot_change() {
        let mut conn = conn();
        save(&mut conn, input("a", 2_000), 1_000).unwrap();
        take_due(&mut conn, 2_000).unwrap();
        assert!(save(&mut conn, input("a", 9_000), 2_100).is_err());
        assert!(delete(&conn, "a").is_err());
        finish(&conn, "a", &Ok(Some("session-9".into())), 2_200).unwrap();
        let sent = get(&conn, "a").unwrap().unwrap();
        assert_eq!(sent.status, Status::Sent);
        assert_eq!(sent.result_session_id.as_deref(), Some("session-9"));
        assert!(save(&mut conn, input("a", 9_000), 2_300).is_err());
        delete(&conn, "a").unwrap();
        assert!(get(&conn, "a").unwrap().is_none());
    }

    #[test]
    fn the_phone_claims_once_and_can_bring_an_unknown_schedule() {
        let mut conn = conn();
        save(&mut conn, input("a", 2_000), 1_000).unwrap();
        assert!(matches!(
            claim(&mut conn, "a", None, 2_000 - EARLY_MS - 1).unwrap(),
            Claim::Current(_)
        ));
        assert!(matches!(
            claim(&mut conn, "a", None, 2_000).unwrap(),
            Claim::Run(_)
        ));
        assert!(
            matches!(claim(&mut conn, "a", None, 2_001).unwrap(), Claim::Current(p) if p.status == Status::Running)
        );
        assert!(take_due(&mut conn, 2_002).unwrap().0.is_empty());
        // Made on the phone while the computer was off, now an hour late.
        let hour = 60 * 60_000;
        assert!(matches!(
            claim(&mut conn, "b", Some(input("b", 5_000)), 5_000 + hour).unwrap(),
            Claim::Run(_)
        ));
        assert!(claim(&mut conn, "c", None, 5_000).is_err());
        assert!(claim(&mut conn, "d", Some(input("x", 5_000)), 5_000).is_err());
        assert!(matches!(
            claim(&mut conn, "e", Some(input("e", 5_000)), 5_000 + PHONE_GRACE_MS + 1).unwrap(),
            Claim::Current(p) if p.status == Status::Failed
        ));
    }

    #[test]
    fn recovery_fails_runs_left_unfinished() {
        let mut conn = conn();
        save(&mut conn, input("a", 2_000), 1_000).unwrap();
        take_due(&mut conn, 2_000).unwrap();
        recover(&conn, 3_000).unwrap();
        let prompt = get(&conn, "a").unwrap().unwrap();
        assert_eq!(prompt.status, Status::Failed);
        assert!(prompt.error.is_some());
    }

    #[test]
    fn old_finished_schedules_are_pruned() {
        let mut conn = conn();
        save(&mut conn, input("a", 2_000), 1_000).unwrap();
        take_due(&mut conn, 2_000).unwrap();
        finish(&conn, "a", &Err("Session busy".into()), 2_100).unwrap();
        take_due(&mut conn, 2_000 + KEEP_FINISHED_MS - 1).unwrap();
        assert!(get(&conn, "a").unwrap().is_some());
        take_due(&mut conn, 2_001 + KEEP_FINISHED_MS).unwrap();
        assert!(get(&conn, "a").unwrap().is_none());
    }

    #[test]
    fn run_params_name_only_what_is_set() {
        let mut new_chat = validate(input("a", 2_000), 1_000).unwrap();
        new_chat.provider_account_id = Some("work".into());
        let params = run_params(&new_chat);
        assert_eq!(params["projectId"], "project-1");
        assert_eq!(params["harness"], "claude");
        assert_eq!(params["providerAccountId"], "work");
        assert!(params.get("runtimeMode").is_none());
        assert!(params.get("conversationId").is_none());
        let mut existing = new_chat;
        existing.session_id = Some("session-1".into());
        let params = run_params(&existing);
        assert_eq!(params["conversationId"], "session-1");
        assert_eq!(params["whenIdle"], true);
        assert!(params.get("harness").is_none());
    }
}
