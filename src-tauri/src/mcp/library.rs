//! Fork (L-473): the MCP page works on servers, not on config rows. This file
//! holds what that page needs on top of `mcp.rs`: copy a server to another
//! provider, the per-project switch, a masked view of one server's config, a
//! probe that lists a server's tools, and named presets.
#[cfg(test)]
mod tests;

use std::collections::{HashMap, HashSet};
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, State};

use super::{discover, on_demand, read_json, McpConnection};
use crate::fs::expand_home;

/// Providers a server can be copied to (the user-scope config of each).
const COPY_TARGETS: [&str; 4] = ["claude", "codex", "opencode", "antigravity-cli"];
const PROBE_TIMEOUT: Duration = Duration::from_secs(15);

fn provider_label(provider: &str) -> &str {
    match provider {
        "claude" => "Claude Code",
        "codex" => "Codex",
        "opencode" => "OpenCode",
        "antigravity-cli" => "Antigravity",
        other => other,
    }
}

fn home_dir() -> Result<PathBuf, String> {
    crate::dirs_home()
        .map(PathBuf::from)
        .ok_or_else(|| "Home directory not found".to_owned())
}

fn monocode_file(home: &Path, name: &str) -> PathBuf {
    home.join(".monocode").join(name)
}

/// The page sends a provider, config file and name back to the backend. Only a
/// combination discovery itself found is accepted, so these commands never read
/// (or start a server from) a file outside the known MCP configs.
pub(crate) fn ensure_known_entry(
    rows: &[McpConnection],
    provider: &str,
    config_path: &str,
    name: &str,
) -> Result<(), String> {
    if rows
        .iter()
        .any(|row| row.provider == provider && row.name == name && row.config_path == config_path)
    {
        Ok(())
    } else {
        Err("This MCP entry has changed or disappeared; refresh and try again".into())
    }
}

fn discover_rows(home: &Path, project: &Path, claude_accounts: &[PathBuf]) -> Vec<McpConnection> {
    let codex_home = std::env::var_os("CODEX_HOME").map(PathBuf::from);
    let opencode_config = std::env::var_os("OPENCODE_CONFIG").map(PathBuf::from);
    discover(
        home,
        project,
        codex_home.as_deref(),
        &super::claude_desktop_config(home),
        opencode_config.as_deref(),
        claude_accounts,
    )
}

fn atomic_write(path: &Path, text: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let temp = path.with_extension(format!("{}.tmp", uuid::Uuid::new_v4()));
    std::fs::write(&temp, text).map_err(|error| error.to_string())?;
    std::fs::rename(&temp, path).map_err(|error| {
        let _ = std::fs::remove_file(&temp);
        error.to_string()
    })
}

// ---------------------------------------------------------------- reading

/// One server's entry as the provider stores it (JSON or TOML as JSON).
/// `project` picks the right project block for Claude's local scope.
pub(super) fn source_entry(
    provider: &str,
    path: &Path,
    name: &str,
    project: Option<&Path>,
) -> Result<Value, String> {
    let missing = || "This MCP entry has changed or disappeared; refresh and try again".to_owned();
    if provider == "codex" {
        let raw = std::fs::read_to_string(path).map_err(|error| error.to_string())?;
        let document: toml::Value = toml::from_str(&raw).map_err(|error| error.to_string())?;
        let entry = document
            .get("mcp_servers")
            .and_then(|servers| servers.get(name))
            .ok_or_else(missing)?;
        return serde_json::to_value(entry).map_err(|error| error.to_string());
    }
    let config = read_json(path).ok_or("MCP config is not readable")?;
    let found = match provider {
        "opencode" => {
            let mcp = config.get("mcp");
            let nested = mcp
                .and_then(|mcp| mcp.get("servers"))
                .and_then(Value::as_object)
                .is_some_and(|servers| servers.values().all(Value::is_object));
            if nested {
                mcp.and_then(|mcp| mcp.get("servers"))
                    .and_then(|s| s.get(name))
            } else {
                mcp.and_then(|mcp| mcp.get(name))
            }
        }
        _ => {
            let top = config.get("mcpServers").and_then(|s| s.get(name));
            if top.is_some() || provider != "claude" {
                top
            } else {
                let projects = config.get("projects").and_then(Value::as_object);
                let preferred = project.and_then(|project| {
                    projects?
                        .get(&super::controls::claude_project_key(&config, project))
                        .and_then(|entry| entry.get("mcpServers"))
                        .and_then(|servers| servers.get(name))
                });
                preferred.or_else(|| {
                    projects?
                        .values()
                        .find_map(|entry| entry.get("mcpServers")?.get(name))
                })
            }
        }
    };
    found
        .filter(|value| value.is_object())
        .cloned()
        .ok_or_else(missing)
}

fn string_list(value: Option<&Value>) -> Vec<Value> {
    value
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .filter(|item| item.is_string())
                .cloned()
                .collect()
        })
        .unwrap_or_default()
}

/// A provider-neutral spelling of one server:
/// stdio `{ command, args?, env? }` or remote `{ type, url, headers?,
/// bearerTokenEnvVar? }`. Flags that only mean something inside one provider
/// (`enabled`, `disabled`, timeouts) are left behind.
pub(super) fn to_neutral(entry: &Value) -> Result<Value, String> {
    let object = entry
        .as_object()
        .ok_or("Server configuration must be an object")?;
    let mut out = Map::new();
    let url = object
        .get("url")
        .or_else(|| object.get("serverUrl"))
        .and_then(Value::as_str)
        .filter(|url| !url.is_empty());
    if let Some(url) = url {
        let kind = match object.get("type").and_then(Value::as_str) {
            Some("sse") => "sse",
            _ => "http",
        };
        out.insert("type".into(), kind.into());
        out.insert("url".into(), url.into());
        let headers = object.get("headers").or_else(|| object.get("http_headers"));
        if let Some(headers) =
            headers.filter(|headers| headers.as_object().is_some_and(|h| !h.is_empty()))
        {
            out.insert("headers".into(), headers.clone());
        }
        let bearer = object
            .get("bearerTokenEnvVar")
            .or_else(|| object.get("bearer_token_env_var"))
            .and_then(Value::as_str);
        if let Some(bearer) = bearer {
            out.insert("bearerTokenEnvVar".into(), bearer.into());
        }
        return Ok(Value::Object(out));
    }
    let command = object
        .get("command")
        .ok_or("Server needs either a command or a URL")?;
    let (program, mut args) = match command {
        Value::String(program) => (program.clone(), string_list(object.get("args"))),
        Value::Array(parts) => {
            let mut parts: Vec<Value> = parts
                .iter()
                .filter(|part| part.is_string())
                .cloned()
                .collect();
            if parts.is_empty() {
                return Err("Server command cannot be empty".into());
            }
            let program = parts.remove(0).as_str().unwrap_or_default().to_owned();
            parts.extend(string_list(object.get("args")));
            (program, parts)
        }
        _ => return Err("Server command must be text".into()),
    };
    if program.is_empty() {
        return Err("Server command cannot be empty".into());
    }
    out.insert("command".into(), program.into());
    if !args.is_empty() {
        out.insert("args".into(), Value::Array(std::mem::take(&mut args)));
    }
    let env = object.get("env").or_else(|| object.get("environment"));
    if let Some(env) = env.filter(|env| env.as_object().is_some_and(|e| !e.is_empty())) {
        out.insert("env".into(), env.clone());
    }
    Ok(Value::Object(out))
}

/// The neutral server in the shape `server_from_json` and the writers of one
/// target provider accept.
pub(super) fn to_target(target: &str, neutral: &Value) -> Result<Value, String> {
    let mut server = neutral
        .as_object()
        .ok_or("Server configuration must be an object")?
        .clone();
    let remote = server.contains_key("url");
    match target {
        "claude" => {
            if !remote {
                server.insert("type".into(), "stdio".into());
            }
            server.remove("bearerTokenEnvVar");
        }
        "codex" => {
            // Codex's CLI takes http servers only, and a bearer env var but no headers.
            if remote {
                if server.get("type").and_then(Value::as_str) == Some("sse") {
                    return Err("Codex supports HTTP servers only, not SSE".into());
                }
                server.remove("type");
            }
            if server.contains_key("headers") {
                return Err(
                    "Codex cannot copy a server with custom headers; edit its config file instead"
                        .into(),
                );
            }
        }
        "opencode" | "antigravity-cli" => {
            server.remove("bearerTokenEnvVar");
            if !remote {
                server.remove("type");
            }
        }
        _ => return Err("Unsupported MCP provider".into()),
    }
    Ok(Value::Object(server))
}

// ------------------------------------------------------------------- copy

/// Copies one server into another provider's user-scope config. Never writes
/// a project file (I3) and never replaces an existing entry (AC-4).
#[allow(clippy::too_many_arguments)]
pub(super) fn copy_server(
    home: &Path,
    project: &Path,
    cwd: &str,
    claude_accounts: &[PathBuf],
    from_provider: &str,
    from_config_path: &str,
    name: &str,
    to_provider: &str,
    binary_path: Option<&str>,
) -> Result<(), String> {
    if !COPY_TARGETS.contains(&to_provider) {
        return Err("Copy supports Claude Code, Codex, OpenCode and Antigravity".into());
    }
    if from_provider == to_provider {
        return Err("The server is already in this provider".into());
    }
    if !project.is_dir() {
        return Err("Project directory does not exist".into());
    }
    let rows = discover_rows(home, project, claude_accounts);
    let source = rows
        .iter()
        .find(|row| {
            row.provider == from_provider && row.name == name && row.config_path == from_config_path
        })
        .ok_or("This MCP entry has changed or disappeared; refresh and try again")?;
    if rows
        .iter()
        .any(|row| row.provider == to_provider && row.name == name)
    {
        return Err(format!(
            "A server named {name} already exists in {}",
            provider_label(to_provider)
        ));
    }
    let entry = source_entry(
        &source.provider,
        Path::new(&source.config_path),
        name,
        Some(project),
    )?;
    let neutral = to_neutral(&entry)?;
    let target = to_target(to_provider, &neutral)?;
    let (name, server) = super::server_from_json(to_provider, name, &target.to_string())?;
    super::add_server(
        &home.to_string_lossy(),
        project,
        cwd,
        to_provider,
        "user",
        &name,
        server,
        binary_path,
    )
}

#[tauri::command]
pub async fn mcp_copy_to(
    app: AppHandle,
    host: State<'_, crate::harness::HarnessHost>,
    cwd: String,
    from_provider: String,
    from_config_path: String,
    name: String,
    to_provider: String,
) -> Result<(), String> {
    let accounts = super::claude_account_configs(&app);
    let binary_path = host.runtime_binary_path(&to_provider);
    tauri::async_runtime::spawn_blocking(move || {
        let home = home_dir()?;
        let project = expand_home(&cwd);
        copy_server(
            &home,
            &project,
            &cwd,
            &accounts,
            &from_provider,
            &from_config_path,
            &name,
            &to_provider,
            binary_path.as_deref(),
        )
    })
    .await
    .map_err(|error| error.to_string())?
}

// ---------------------------------------------------------- project switch

fn set_project_enabled(
    home: &Path,
    project: &Path,
    provider: &str,
    name: &str,
    enabled: bool,
) -> Result<(), String> {
    match provider {
        "claude" => on_demand::set_on(home, project, name, enabled),
        "codex" => on_demand::set_listed(home, project, "codex", name, !enabled),
        _ => Err("This provider's switch lives in its own config file".into()),
    }
}

/// The per-project switch for providers MonoCode controls at launch. A
/// server's name is enough: it applies to every config row with that name.
#[tauri::command]
pub async fn mcp_set_project_enabled(
    cwd: String,
    provider: String,
    name: String,
    enabled: bool,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        if name.trim().is_empty() || name.chars().any(char::is_control) {
            return Err("Invalid MCP server name".to_owned());
        }
        set_project_enabled(&home_dir()?, &expand_home(&cwd), &provider, &name, enabled)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// Servers a provider must not load in this project. Only Codex is passed a
/// list at launch; Claude's list is read through `claude.ts`, the others have
/// none.
#[tauri::command]
pub async fn mcp_project_off_list(cwd: String, provider: String) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if provider != "codex" {
            return Ok(Vec::new());
        }
        Ok(on_demand::off_list(
            &home_dir()?,
            &expand_home(&cwd),
            &provider,
        ))
    })
    .await
    .map_err(|error| error.to_string())?
}

// --------------------------------------------------------- masked config

const MASK: &str = "••••••";

fn is_secret_key(key: &str) -> bool {
    let key = key.to_ascii_lowercase();
    [
        "token",
        "secret",
        "key",
        "password",
        "passwd",
        "auth",
        "credential",
        "cookie",
        "bearer",
    ]
    .iter()
    .any(|word| key.contains(word))
}

fn mask_url(url: &str, reveal: bool) -> String {
    if reveal {
        return url.to_owned();
    }
    let Ok(mut parsed) = url::Url::parse(url) else {
        return url.to_owned();
    };
    let pairs: Vec<(String, String)> = parsed
        .query_pairs()
        .map(|(key, value)| {
            let value = if is_secret_key(&key) {
                MASK.to_owned()
            } else {
                value.into_owned()
            };
            (key.into_owned(), value)
        })
        .collect();
    if pairs.is_empty() && parsed.password().is_none() {
        return url.to_owned();
    }
    if parsed.password().is_some() {
        let _ = parsed.set_password(Some(MASK));
    }
    if !pairs.is_empty() {
        parsed.query_pairs_mut().clear().extend_pairs(pairs);
    }
    parsed.to_string()
}

fn mask_value(value: &mut Value, reveal: bool, secret_parent: bool) {
    match value {
        Value::Object(map) => {
            for (key, child) in map.iter_mut() {
                let blanket = matches!(
                    key.as_str(),
                    "env" | "environment" | "headers" | "http_headers" | "env_http_headers"
                );
                match child {
                    Value::String(text) if key == "url" || key == "serverUrl" => {
                        *text = mask_url(text, reveal);
                    }
                    Value::String(text) if !reveal && (secret_parent || is_secret_key(key)) => {
                        *text = MASK.to_owned();
                    }
                    other => mask_value(other, reveal, secret_parent || blanket),
                }
            }
        }
        Value::Array(items) => {
            for item in items {
                mask_value(item, reveal, secret_parent);
            }
        }
        _ => {}
    }
}

/// `--token=abc` style launch arguments carry secrets too.
fn mask_args(value: &mut Value, reveal: bool) {
    if reveal {
        return;
    }
    let Some(args) = value.get_mut("args").and_then(Value::as_array_mut) else {
        return;
    };
    let mut after_flag = false;
    for arg in args {
        let Some(text) = arg.as_str() else {
            continue;
        };
        if after_flag {
            *arg = MASK.into();
            after_flag = false;
        } else if let Some((flag, _)) = text
            .split_once('=')
            .filter(|(flag, _)| flag.starts_with('-') && is_secret_key(flag))
        {
            *arg = format!("{flag}={MASK}").into();
        } else if text.starts_with('-') && is_secret_key(text) {
            after_flag = true;
        }
    }
}

fn config_text(provider: &str, path: &Path, name: &str, reveal: bool) -> Result<String, String> {
    let mut entry = source_entry(provider, path, name, None)?;
    mask_value(&mut entry, reveal, false);
    mask_args(&mut entry, reveal);
    if provider == "codex" {
        let table: toml::Value =
            serde_json::from_value(entry).map_err(|error| error.to_string())?;
        return toml::to_string_pretty(&table).map_err(|error| error.to_string());
    }
    serde_json::to_string_pretty(&entry).map_err(|error| error.to_string())
}

/// One server's config as the provider stores it (TOML for Codex, JSON
/// otherwise). Secret values are masked unless `reveal` is set; the page asks
/// for a revealed copy only on the eye button and drops it after 10 s (I4).
#[tauri::command]
pub async fn mcp_server_config(
    app: AppHandle,
    cwd: String,
    provider: String,
    config_path: String,
    name: String,
    reveal: Option<bool>,
) -> Result<String, String> {
    let accounts = super::claude_account_configs(&app);
    tauri::async_runtime::spawn_blocking(move || {
        let rows = discover_rows(&home_dir()?, &expand_home(&cwd), &accounts);
        ensure_known_entry(&rows, &provider, &config_path, &name)?;
        config_text(
            &provider,
            Path::new(&config_path),
            &name,
            reveal.unwrap_or(false),
        )
    })
    .await
    .map_err(|error| error.to_string())?
}

// ------------------------------------------------------------------ probe

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct ProbeTool {
    pub name: String,
    pub description: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct McpProbe {
    pub tools: Vec<ProbeTool>,
    /// Length of the tools JSON the server returned: what the model is sent.
    pub tools_chars: usize,
    pub millis: u64,
}

fn config_hash(neutral: &Value) -> String {
    let mut hasher = Sha256::new();
    hasher.update(neutral.to_string().as_bytes());
    hasher
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

fn probe_cache_path(home: &Path) -> PathBuf {
    monocode_file(home, "mcp-probe-cache.json")
}

fn read_probe_cache(home: &Path) -> Map<String, Value> {
    std::fs::read_to_string(probe_cache_path(home))
        .ok()
        .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
        .and_then(|value| value.as_object().cloned())
        .unwrap_or_default()
}

fn write_probe_cache(home: &Path, hash: &str, probe: &McpProbe) -> Result<(), String> {
    let mut cache = read_probe_cache(home);
    cache.insert(
        hash.to_owned(),
        serde_json::to_value(probe).map_err(|e| e.to_string())?,
    );
    // Keep the file small: old configs fall off first.
    while cache.len() > 200 {
        let Some(key) = cache.keys().next().cloned() else {
            break;
        };
        cache.remove(&key);
    }
    atomic_write(
        &probe_cache_path(home),
        &serde_json::to_string_pretty(&Value::Object(cache)).map_err(|e| e.to_string())?,
    )
}

fn in_flight() -> &'static Mutex<HashMap<String, Arc<AtomicBool>>> {
    static PROBES: OnceLock<Mutex<HashMap<String, Arc<AtomicBool>>>> = OnceLock::new();
    PROBES.get_or_init(|| Mutex::new(HashMap::new()))
}

struct InFlight(String);
impl Drop for InFlight {
    fn drop(&mut self) {
        if let Ok(mut map) = in_flight().lock() {
            map.remove(&self.0);
        }
    }
}

fn error_text(error: &Value) -> String {
    error
        .get("message")
        .and_then(Value::as_str)
        .unwrap_or("The server returned an error")
        .to_owned()
}

fn await_response(
    rx: &Receiver<Value>,
    id: i64,
    deadline: Instant,
    cancel: &AtomicBool,
) -> Result<Value, String> {
    loop {
        if cancel.load(Ordering::Relaxed) {
            return Err("Cancelled".into());
        }
        let now = Instant::now();
        if now >= deadline {
            return Err("Timed out after 15 s".into());
        }
        match rx.recv_timeout((deadline - now).min(Duration::from_millis(200))) {
            Ok(message) => {
                if message.get("id").and_then(Value::as_i64) == Some(id) {
                    if let Some(error) = message.get("error") {
                        return Err(error_text(error));
                    }
                    if let Some(result) = message.get("result") {
                        return Ok(result.clone());
                    }
                }
            }
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => {
                return Err("The server closed before it answered".into());
            }
        }
    }
}

fn initialize_request() -> Value {
    json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{
        "protocolVersion":"2024-11-05","capabilities":{},
        "clientInfo":{"name":"monocode","version":"0"}}})
}

/// The MCP handshake over newline-delimited JSON: `initialize`, then every
/// page of `tools/list`.
fn run_stdio_session(
    send: &mut dyn FnMut(&Value) -> Result<(), String>,
    rx: &Receiver<Value>,
    deadline: Instant,
    cancel: &AtomicBool,
) -> Result<Vec<Value>, String> {
    send(&initialize_request())?;
    await_response(rx, 1, deadline, cancel)?;
    send(&json!({"jsonrpc":"2.0","method":"notifications/initialized"}))?;
    let mut tools = Vec::new();
    let mut cursor: Option<String> = None;
    for page in 0..10_i64 {
        let id = 2 + page;
        let params = cursor
            .as_ref()
            .map_or(json!({}), |cursor| json!({"cursor": cursor}));
        send(&json!({"jsonrpc":"2.0","id":id,"method":"tools/list","params":params}))?;
        let result = await_response(rx, id, deadline, cancel)?;
        tools.extend(
            result
                .get("tools")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default(),
        );
        cursor = result
            .get("nextCursor")
            .and_then(Value::as_str)
            .map(str::to_owned);
        if cursor.is_none() {
            break;
        }
    }
    Ok(tools)
}

fn resolve_command(command: &str, project: &Path) -> Result<PathBuf, String> {
    let path = Path::new(command);
    if path.is_absolute() || path.components().count() > 1 {
        return Ok(if path.is_absolute() {
            path.to_path_buf()
        } else {
            project.join(path)
        });
    }
    let suffixes: &[&str] = if cfg!(windows) {
        if path.extension().is_some() {
            &["", ".exe", ".cmd", ".bat"]
        } else {
            &[".exe", ".cmd", ".bat", ".com"]
        }
    } else {
        &[""]
    };
    let search = std::env::var_os("PATH").unwrap_or_default();
    for directory in std::env::split_paths(&search) {
        for suffix in suffixes {
            let candidate = directory.join(format!("{command}{suffix}"));
            if candidate.is_file() {
                return Ok(candidate);
            }
        }
    }
    Err(format!("{command} was not found on PATH"))
}

/// An argv-array command. A Windows `.cmd` shim needs `cmd.exe`, so its
/// arguments may not carry shell metacharacters.
fn build_command(path: &Path, args: &[String]) -> Result<Command, String> {
    #[cfg(windows)]
    {
        let shim = path
            .extension()
            .and_then(|extension| extension.to_str())
            .is_some_and(|extension| {
                extension.eq_ignore_ascii_case("cmd") || extension.eq_ignore_ascii_case("bat")
            });
        if shim {
            use std::os::windows::process::CommandExt;
            let unsafe_char =
                |c: char| matches!(c, '"' | '%' | '^' | '&' | '|' | '<' | '>' | '\n' | '\r');
            let path_text = path.to_string_lossy();
            if path_text.chars().any(unsafe_char)
                || args.iter().any(|arg| arg.chars().any(unsafe_char))
            {
                return Err("This server's launch command has characters that cannot be passed safely through a .cmd launcher".into());
            }
            let quote = |text: &str| {
                if text.is_empty() || text.contains([' ', '\t']) {
                    format!("\"{text}\"")
                } else {
                    text.to_owned()
                }
            };
            let mut line = format!("\"{path_text}\"");
            for arg in args {
                line.push(' ');
                line.push_str(&quote(arg));
            }
            let mut command = Command::new("cmd.exe");
            command
                .args(["/D", "/S", "/C"])
                .raw_arg(format!("\"{line}\""));
            return Ok(command);
        }
    }
    let mut command = Command::new(path);
    command.args(args);
    Ok(command)
}

fn stdio_probe(neutral: &Value, project: &Path, cancel: &AtomicBool) -> Result<Vec<Value>, String> {
    let program = neutral
        .get("command")
        .and_then(Value::as_str)
        .ok_or("Server has no command")?;
    let args: Vec<String> = string_list(neutral.get("args"))
        .into_iter()
        .filter_map(|arg| arg.as_str().map(str::to_owned))
        .collect();
    let resolved = resolve_command(program, project)?;
    let mut command = build_command(&resolved, &args)?;
    if let Some(env) = neutral.get("env").and_then(Value::as_object) {
        for (key, value) in env {
            if let Some(value) = value.as_str() {
                command.env(key, value);
            }
        }
    }
    command
        .current_dir(project)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000);
    }
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        command.process_group(0);
    }
    let mut child = command
        .spawn()
        .map_err(|error| format!("Could not start {program}: {error}"))?;
    let pid = child.id();
    let mut stdin = child
        .stdin
        .take()
        .ok_or("Could not open the server's input")?;
    let stdout = child
        .stdout
        .take()
        .ok_or("Could not read the server's output")?;
    let (tx, rx) = channel::<Value>();
    std::thread::spawn(move || {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if let Ok(message) = serde_json::from_str::<Value>(line.trim()) {
                if tx.send(message).is_err() {
                    break;
                }
            }
        }
    });
    let deadline = Instant::now() + PROBE_TIMEOUT;
    let result = run_stdio_session(
        &mut |message| {
            writeln!(stdin, "{message}")
                .and_then(|()| stdin.flush())
                .map_err(|error| format!("The server stopped listening: {error}"))
        },
        &rx,
        deadline,
        cancel,
    );
    drop(stdin);
    crate::harness::terminate(pid);
    let _ = child.wait();
    result
}

/// The result of one JSON-RPC POST: a JSON body, or the last `data:` event of
/// an event stream, whichever carries the response with this id.
fn parse_http_body(body: &str, id: i64) -> Option<Value> {
    let trimmed = body.trim();
    if let Ok(value) = serde_json::from_str::<Value>(trimmed) {
        return Some(value);
    }
    trimmed
        .lines()
        .filter_map(|line| line.strip_prefix("data:"))
        .filter_map(|data| serde_json::from_str::<Value>(data.trim()).ok())
        .find(|message| message.get("id").and_then(Value::as_i64) == Some(id))
}

fn http_probe(neutral: &Value, cancel: &AtomicBool) -> Result<Vec<Value>, String> {
    let url = neutral
        .get("url")
        .and_then(Value::as_str)
        .ok_or("Server has no URL")?;
    let parsed = url::Url::parse(url).map_err(|_| "Invalid server URL")?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err("MCP URL must use HTTP or HTTPS".into());
    }
    let agent = ureq::AgentBuilder::new().timeout(PROBE_TIMEOUT).build();
    let headers: Vec<(String, String)> = neutral
        .get("headers")
        .and_then(Value::as_object)
        .map(|headers| {
            headers
                .iter()
                .filter_map(|(key, value)| Some((key.clone(), value.as_str()?.to_owned())))
                .collect()
        })
        .unwrap_or_default();
    let mut session: Option<String> = None;
    let post = |body: &Value,
                session: &Option<String>|
     -> Result<(Option<String>, String), String> {
        if cancel.load(Ordering::Relaxed) {
            return Err("Cancelled".into());
        }
        let mut request = agent
            .post(url)
            .set("Content-Type", "application/json")
            .set("Accept", "application/json, text/event-stream");
        for (key, value) in &headers {
            request = request.set(key, value);
        }
        if let Some(session) = session {
            request = request.set("Mcp-Session-Id", session);
        }
        match request.send_string(&body.to_string()) {
            Ok(response) => {
                let session = response.header("mcp-session-id").map(str::to_owned);
                let text = response.into_string().map_err(|error| error.to_string())?;
                Ok((session, text))
            }
            Err(ureq::Error::Status(401 | 403, _)) => Err("Needs sign in".into()),
            Err(ureq::Error::Status(code, _)) => Err(format!("The server answered HTTP {code}")),
            Err(error) => Err(error.to_string()),
        }
    };
    let (new_session, text) = post(&initialize_request(), &session)?;
    session = new_session;
    let initialized = parse_http_body(&text, 1).ok_or("The server did not answer initialize")?;
    if let Some(error) = initialized.get("error") {
        return Err(error_text(error));
    }
    post(
        &json!({"jsonrpc":"2.0","method":"notifications/initialized"}),
        &session,
    )?;
    let mut tools = Vec::new();
    let mut cursor: Option<String> = None;
    for page in 0..10_i64 {
        let id = 2 + page;
        let params = cursor
            .as_ref()
            .map_or(json!({}), |cursor| json!({"cursor": cursor}));
        let (_, text) = post(
            &json!({"jsonrpc":"2.0","id":id,"method":"tools/list","params":params}),
            &session,
        )?;
        let message = parse_http_body(&text, id).ok_or("The server did not answer tools/list")?;
        if let Some(error) = message.get("error") {
            return Err(error_text(error));
        }
        let result = message.get("result").cloned().unwrap_or(Value::Null);
        tools.extend(
            result
                .get("tools")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default(),
        );
        cursor = result
            .get("nextCursor")
            .and_then(Value::as_str)
            .map(str::to_owned);
        if cursor.is_none() {
            break;
        }
    }
    Ok(tools)
}

fn summarize(tools: &[Value], millis: u64) -> McpProbe {
    McpProbe {
        tools_chars: Value::Array(tools.to_vec()).to_string().chars().count(),
        tools: tools
            .iter()
            .filter_map(|tool| {
                Some(ProbeTool {
                    name: tool.get("name")?.as_str()?.to_owned(),
                    description: tool
                        .get("description")
                        .and_then(Value::as_str)
                        .unwrap_or_default()
                        .to_owned(),
                })
            })
            .collect(),
        millis,
    }
}

fn probe_entry(
    home: &Path,
    project: &Path,
    provider: &str,
    config_path: &str,
    name: &str,
) -> Result<McpProbe, String> {
    if !project.is_dir() {
        return Err("Project directory does not exist".into());
    }
    let entry = source_entry(provider, Path::new(config_path), name, Some(project))?;
    let neutral = to_neutral(&entry)?;
    let hash = config_hash(&neutral);
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let mut running = in_flight()
            .lock()
            .map_err(|_| "Probe state is unavailable")?;
        if running.contains_key(&hash) {
            return Err("This server is already being tested".into());
        }
        running.insert(hash.clone(), cancel.clone());
    }
    let _guard = InFlight(hash.clone());
    let started = Instant::now();
    let tools = if neutral.get("url").is_some() {
        http_probe(&neutral, &cancel)?
    } else {
        stdio_probe(&neutral, project, &cancel)?
    };
    let millis = u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX);
    let probe = summarize(&tools, millis);
    // The cache is a convenience; a failed write must not fail the test.
    let _ = write_probe_cache(home, &hash, &probe);
    Ok(probe)
}

/// Starts the server exactly as its config says (argv array, the project as
/// its folder), lists its tools, and stops it. Ends after 15 s, or sooner
/// through `mcp_probe_cancel`.
#[tauri::command]
pub async fn mcp_probe(
    app: AppHandle,
    cwd: String,
    provider: String,
    config_path: String,
    name: String,
) -> Result<McpProbe, String> {
    let accounts = super::claude_account_configs(&app);
    tauri::async_runtime::spawn_blocking(move || {
        let home = home_dir()?;
        let rows = discover_rows(&home, &expand_home(&cwd), &accounts);
        ensure_known_entry(&rows, &provider, &config_path, &name)?;
        probe_entry(&home, &expand_home(&cwd), &provider, &config_path, &name)
    })
    .await
    .map_err(|error| error.to_string())?
}

/// Stops a running probe of this server (the side panel was closed).
#[tauri::command]
pub async fn mcp_probe_cancel(
    provider: String,
    config_path: String,
    name: String,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let entry = source_entry(&provider, Path::new(&config_path), &name, None)?;
        let hash = config_hash(&to_neutral(&entry)?);
        if let Some(flag) = in_flight()
            .lock()
            .map_err(|_| "Probe state is unavailable")?
            .get(&hash)
        {
            flag.store(true, Ordering::Relaxed);
        }
        Ok(())
    })
    .await
    .map_err(|error| error.to_string())?
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProbeTarget {
    pub provider: String,
    pub config_path: String,
    pub name: String,
}

/// Saved probe results for a list of servers, `null` where there is none.
/// Never starts a server: it only reads `mcp-probe-cache.json`.
#[tauri::command]
pub async fn mcp_probe_cached(targets: Vec<ProbeTarget>) -> Result<Vec<Option<McpProbe>>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let cache = read_probe_cache(&home_dir()?);
        Ok(targets
            .iter()
            .map(|target| {
                let entry = source_entry(
                    &target.provider,
                    Path::new(&target.config_path),
                    &target.name,
                    None,
                )
                .ok()?;
                let hash = config_hash(&to_neutral(&entry).ok()?);
                serde_json::from_value(cache.get(&hash)?.clone()).ok()
            })
            .collect())
    })
    .await
    .map_err(|error| error.to_string())?
}

// ---------------------------------------------------------------- presets

fn presets_path(home: &Path) -> PathBuf {
    monocode_file(home, "mcp-presets.json")
}

/// `{ "presets": [{ "name": text, "servers": [names] }] }`
fn validate_presets(presets: &Value) -> Result<(), String> {
    let list = presets
        .get("presets")
        .and_then(Value::as_array)
        .ok_or("Presets must be { presets: [...] }")?;
    if list.len() > 100 {
        return Err("Too many presets".into());
    }
    let mut names = HashSet::new();
    for preset in list {
        let name = preset
            .get("name")
            .and_then(Value::as_str)
            .map(str::trim)
            .unwrap_or_default();
        if name.is_empty() || name.chars().count() > 80 || name.chars().any(char::is_control) {
            return Err("A preset needs a name of 1 to 80 characters".into());
        }
        if !names.insert(name.to_owned()) {
            return Err(format!("There are two presets named {name}"));
        }
        let servers = preset
            .get("servers")
            .and_then(Value::as_array)
            .ok_or("A preset needs a server list")?;
        if servers.len() > 500
            || servers
                .iter()
                .any(|server| !server.as_str().is_some_and(|s| !s.is_empty()))
        {
            return Err("A preset's servers must be names".into());
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn mcp_presets_get() -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let stored = std::fs::read_to_string(presets_path(&home_dir()?))
            .ok()
            .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
            .filter(|value| validate_presets(value).is_ok());
        Ok(stored.unwrap_or_else(|| json!({"presets": []})))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn mcp_presets_set(presets: Value) -> Result<(), String> {
    validate_presets(&presets)?;
    tauri::async_runtime::spawn_blocking(move || {
        let text = serde_json::to_string_pretty(&presets).map_err(|error| error.to_string())?;
        atomic_write(&presets_path(&home_dir()?), &text)
    })
    .await
    .map_err(|error| error.to_string())?
}
