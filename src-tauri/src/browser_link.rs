//! Fork (L-547): the "Save to Hari" Chrome extension talks to Resources here.
//!
//! A loopback-only endpoint, the same shape as `aside_link.rs`: this side
//! checks the caller and moves bytes; the attached workspace window saves the
//! item through the Resources code and answers by command. The extension pairs
//! once with a short code shown in Settings and keeps the token it gets back.
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::{mpsc, Arc, Mutex},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager, State, Window};

const PORT: u16 = 4519;
/// Page details and selected text; the file travels after them.
const MAX_META: usize = 16 * 1024 * 1024;
const MAX_FILE: u64 = 512 * 1024 * 1024;
const MAX_UPDATE: u64 = 64 * 1024;
const MAX_IN_FLIGHT: usize = 6;
const REPLY_LIMIT: Duration = Duration::from_secs(120);
const CODE_LIFETIME: Duration = Duration::from_secs(10 * 60);
const CODE_TRIES: u32 = 5;
const MAX_TOKENS: usize = 16;
const META_HEADER: &str = "X-Hari-Meta-Length";

#[derive(Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct Paired {
    token: String,
    name: String,
    at: u64,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Config {
    enabled: bool,
    #[serde(default)]
    tokens: Vec<Paired>,
}

struct Code {
    code: String,
    until: Instant,
    misses: u32,
}

struct Inner {
    config: Config,
    window: Option<String>,
    pending: HashMap<String, mpsc::Sender<Value>>,
    server: Option<Arc<tiny_http::Server>>,
    code: Option<Code>,
    status: String,
}

#[derive(Clone)]
pub struct BrowserLink {
    inner: Arc<Mutex<Inner>>,
    path: PathBuf,
    incoming: PathBuf,
    extension: PathBuf,
}

impl BrowserLink {
    fn lock(&self) -> std::sync::MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(|e| e.into_inner())
    }
}

fn now_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn new_token() -> String {
    format!(
        "hbx_{}{}",
        uuid::Uuid::new_v4().simple(),
        uuid::Uuid::new_v4().simple()
    )
}

fn new_code() -> String {
    let bytes = uuid::Uuid::new_v4().into_bytes();
    let n = u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]) % 1_000_000;
    format!("{n:06}")
}

pub fn init(app: &AppHandle) -> Result<(), String> {
    let data = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let path = data.join("browser-link.json");
    let config: Config = std::fs::read(&path)
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or(Config {
            enabled: true,
            tokens: Vec::new(),
        });
    let incoming = data.join("browser-link").join("incoming");
    // Files left by a save that never finished.
    let _ = std::fs::remove_dir_all(&incoming);
    let link = BrowserLink {
        inner: Arc::new(Mutex::new(Inner {
            config: config.clone(),
            window: None,
            pending: HashMap::new(),
            server: None,
            code: None,
            status: "Off".into(),
        })),
        path,
        incoming,
        extension: data.join("browser-extension"),
    };
    app.manage(link.clone());
    if config.enabled {
        if let Err(error) = start(app, &link) {
            link.lock().status = error;
        }
    }
    Ok(())
}

fn save(link: &BrowserLink, config: &Config) -> Result<(), String> {
    let bytes = serde_json::to_vec(config).map_err(|e| e.to_string())?;
    let parent = link.path.parent().ok_or("Invalid settings path")?;
    std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let temporary = parent.join(format!(".browser-link-{}.tmp", uuid::Uuid::new_v4()));
    std::fs::write(&temporary, bytes).map_err(|e| e.to_string())?;
    std::fs::rename(&temporary, &link.path).map_err(|e| {
        let _ = std::fs::remove_file(&temporary);
        e.to_string()
    })
}

fn start(app: &AppHandle, link: &BrowserLink) -> Result<(), String> {
    stop(link);
    let server = Arc::new(
        tiny_http::Server::http(("127.0.0.1", PORT))
            .map_err(|e| format!("Port {PORT} is not available: {e}"))?,
    );
    {
        let mut inner = link.lock();
        inner.server = Some(server.clone());
        inner.status = format!("Listening on 127.0.0.1:{PORT}");
    }
    let app = app.clone();
    let link = link.clone();
    std::thread::Builder::new()
        .name("browser-link".into())
        .spawn(move || {
            for request in server.incoming_requests() {
                let app = app.clone();
                let link = link.clone();
                let _ = std::thread::Builder::new()
                    .name("browser-link-request".into())
                    .spawn(move || handle(&app, &link, request));
            }
        })
        .map_err(|e| e.to_string())?;
    Ok(())
}

fn stop(link: &BrowserLink) {
    let mut inner = link.lock();
    if let Some(server) = inner.server.take() {
        server.unblock();
    }
    inner.pending.clear();
    inner.status = "Off".into();
}

fn same_secret(given: &[u8], expected: &[u8]) -> bool {
    given.len() == expected.len()
        && given
            .iter()
            .zip(expected)
            .fold(0u8, |acc, (a, b)| acc | (a ^ b))
            == 0
}

fn header<'a>(request: &'a tiny_http::Request, name: &'static str) -> Option<&'a str> {
    request
        .headers()
        .iter()
        .find(|h| h.field.equiv(name))
        .map(|h| h.value.as_str())
}

/// Only an extension may call: a web page's fetch carries its own origin.
fn from_extension(origin: Option<&str>) -> bool {
    origin.is_some_and(|o| {
        o.strip_prefix("chrome-extension://")
            .is_some_and(|id| !id.is_empty() && id.chars().all(|c| c.is_ascii_alphanumeric()))
    })
}

fn bearer(request: &tiny_http::Request) -> Option<String> {
    header(request, "Authorization")
        .and_then(|v| v.strip_prefix("Bearer "))
        .map(|v| v.trim().to_string())
}

fn token_known(tokens: &[Paired], given: Option<&str>) -> bool {
    given.is_some_and(|given| {
        tokens
            .iter()
            .any(|p| same_secret(given.as_bytes(), p.token.as_bytes()))
    })
}

/// Checks a pairing code and uses it up; too many misses void it.
fn take_code(code: &mut Option<Code>, given: &str, now: Instant) -> bool {
    let Some(current) = code.as_mut() else {
        return false;
    };
    if now >= current.until {
        *code = None;
        return false;
    }
    if same_secret(given.trim().as_bytes(), current.code.as_bytes()) {
        *code = None;
        return true;
    }
    current.misses += 1;
    if current.misses >= CODE_TRIES {
        *code = None;
    }
    false
}

fn json_response(status: u16, body: &Value) -> tiny_http::Response<std::io::Cursor<Vec<u8>>> {
    tiny_http::Response::from_data(body.to_string().into_bytes())
        .with_status_code(status)
        .with_header(
            tiny_http::Header::from_bytes(&b"Content-Type"[..], &b"application/json"[..])
                .expect("static header"),
        )
}

fn error_body(message: &str) -> Value {
    json!({ "error": message })
}

#[derive(Debug, PartialEq)]
enum Route {
    Ping,
    Pair,
    Save,
    Update,
    Other,
}

fn route(method: &tiny_http::Method, url: &str) -> Route {
    let path = url.split('?').next().unwrap_or("").trim_end_matches('/');
    match (method, path) {
        (tiny_http::Method::Get, "/ping") => Route::Ping,
        (tiny_http::Method::Post, "/pair") => Route::Pair,
        (tiny_http::Method::Post, "/save") => Route::Save,
        (tiny_http::Method::Post, "/update") => Route::Update,
        _ => Route::Other,
    }
}

fn read_json(request: &mut tiny_http::Request, max: u64) -> Option<Value> {
    let mut raw = Vec::new();
    request
        .as_reader()
        .take(max + 1)
        .read_to_end(&mut raw)
        .ok()?;
    if raw.len() as u64 > max {
        return None;
    }
    match serde_json::from_slice(&raw) {
        Ok(value @ Value::Object(_)) => Some(value),
        _ => None,
    }
}

/// Echoes the extension's origin, so Chrome's cross-origin check passes even
/// when it doesn't skip it for an extension with host access.
fn cors_header(name: &str, value: &str) -> tiny_http::Header {
    tiny_http::Header::from_bytes(name.as_bytes(), value.as_bytes()).expect("ascii header")
}

fn handle(app: &AppHandle, link: &BrowserLink, mut request: tiny_http::Request) {
    let origin = header(&request, "Origin").unwrap_or("").to_string();
    if !from_extension(Some(&origin)) {
        let _ = request.respond(json_response(
            403,
            &error_body("Only the Hari extension can call this"),
        ));
        return;
    }
    let respond = |request: tiny_http::Request, status: u16, body: Value| {
        let response = json_response(status, &body)
            .with_header(cors_header("Access-Control-Allow-Origin", &origin));
        let _ = request.respond(response);
    };
    if *request.method() == tiny_http::Method::Options {
        let response = tiny_http::Response::empty(204)
            .with_header(cors_header("Access-Control-Allow-Origin", &origin))
            .with_header(cors_header("Access-Control-Allow-Methods", "GET, POST"))
            .with_header(cors_header(
                "Access-Control-Allow-Headers",
                "Authorization, Content-Type, X-Hari-Meta-Length",
            ))
            .with_header(cors_header("Access-Control-Max-Age", "600"));
        let _ = request.respond(response);
        return;
    }
    let token = bearer(&request);
    let known = token_known(&link.lock().config.tokens, token.as_deref());
    match route(request.method(), request.url()) {
        Route::Other => respond(request, 404, error_body("Not found")),
        Route::Ping => respond(request, 200, json!({ "app": "Hari", "paired": known })),
        Route::Pair => {
            let Some(body) = read_json(&mut request, MAX_UPDATE) else {
                return respond(request, 400, error_body("Expected a JSON object"));
            };
            let given = body["code"].as_str().unwrap_or("");
            let name: String = body["name"]
                .as_str()
                .unwrap_or("Chrome")
                .chars()
                .take(60)
                .collect();
            let mut inner = link.lock();
            if !take_code(&mut inner.code, given, Instant::now()) {
                drop(inner);
                return respond(
                    request,
                    401,
                    error_body("That code didn't work. Get a new one in Hari: Settings → Resources → Chrome extension."),
                );
            }
            let token = new_token();
            inner.config.tokens.push(Paired {
                token: token.clone(),
                name,
                at: now_secs(),
            });
            let overflow = inner.config.tokens.len().saturating_sub(MAX_TOKENS);
            inner.config.tokens.drain(..overflow);
            let config = inner.config.clone();
            drop(inner);
            if let Err(error) = save(link, &config) {
                return respond(request, 500, error_body(&error));
            }
            let _ = app.emit("monocode-browser-link-changed", ());
            respond(request, 200, json!({ "token": token }))
        }
        Route::Save | Route::Update if !known => respond(
            request,
            401,
            error_body("Not paired. Pair again from the extension."),
        ),
        Route::Update => {
            let Some(body) = read_json(&mut request, MAX_UPDATE) else {
                return respond(request, 400, error_body("Expected a JSON object"));
            };
            match ask_window(
                app,
                link,
                "monocode-browser-update",
                json!({ "update": body }),
            ) {
                Ok(reply) => respond(request, 200, reply),
                Err((status, message)) => respond(request, status, error_body(&message)),
            }
        }
        Route::Save => {
            let meta_len = header(&request, META_HEADER)
                .and_then(|v| v.trim().parse::<usize>().ok())
                .filter(|n| *n > 0 && *n <= MAX_META);
            let Some(meta_len) = meta_len else {
                return respond(request, 400, error_body("Missing page details"));
            };
            let mut reader = request.as_reader();
            let mut meta = vec![0u8; meta_len];
            if reader.read_exact(&mut meta).is_err() {
                return respond(request, 400, error_body("Could not read the page details"));
            }
            let meta: Value = match serde_json::from_slice(&meta) {
                Ok(value @ Value::Object(_)) => value,
                _ => return respond(request, 400, error_body("The page details are not JSON")),
            };
            let file = match receive_file(&link.incoming, &mut reader, &meta) {
                Ok(file) => file,
                Err((status, message)) => return respond(request, status, error_body(&message)),
            };
            let payload = json!({
                "save": meta,
                "file": file.as_ref().map(|p| p.to_string_lossy().to_string()),
            });
            let result = ask_window(app, link, "monocode-browser-save", payload);
            if let Some(file) = file {
                let _ = std::fs::remove_file(file);
            }
            match result {
                Ok(reply) => respond(request, 200, reply),
                Err((status, message)) => respond(request, status, error_body(&message)),
            }
        }
    }
}

/// A file name the item folder can take; the extension's own name is a hint.
fn incoming_name(meta: &Value) -> String {
    let raw = meta["fileName"].as_str().unwrap_or("file");
    let clean = crate::resource_library::safe_file_name(raw);
    if clean.trim().is_empty() {
        "file".into()
    } else {
        clean
    }
}

/// Writes the bytes after the details to a temp file; none means no file.
fn receive_file(
    dir: &Path,
    reader: &mut dyn Read,
    meta: &Value,
) -> Result<Option<PathBuf>, (u16, String)> {
    let mut first = [0u8; 1];
    let read = reader
        .read(&mut first)
        .map_err(|_| (400, "Could not read the file".to_string()))?;
    if read == 0 {
        return Ok(None);
    }
    let folder = dir.join(uuid::Uuid::new_v4().simple().to_string());
    std::fs::create_dir_all(&folder).map_err(|e| (500, e.to_string()))?;
    let path = folder.join(incoming_name(meta));
    let result = (|| -> Result<(), (u16, String)> {
        let mut out = std::fs::File::create(&path).map_err(|e| (500, e.to_string()))?;
        out.write_all(&first).map_err(|e| (500, e.to_string()))?;
        let copied = std::io::copy(&mut reader.take(MAX_FILE), &mut out)
            .map_err(|_| (400, "The file stopped arriving".to_string()))?;
        if copied + 1 > MAX_FILE {
            return Err((
                413,
                "Files over 512 MB stay on the web; saved the page instead".into(),
            ));
        }
        Ok(())
    })();
    if let Err(error) = result {
        let _ = std::fs::remove_dir_all(&folder);
        return Err(error);
    }
    Ok(Some(path))
}

/// Hands the work to the attached window and waits for its answer.
fn ask_window(
    app: &AppHandle,
    link: &BrowserLink,
    event: &str,
    mut payload: Value,
) -> Result<Value, (u16, String)> {
    let id = uuid::Uuid::new_v4().to_string();
    let (sink, receiver) = mpsc::channel();
    {
        let mut inner = link.lock();
        let window = inner
            .window
            .clone()
            .ok_or((503, "Open Hari to save".to_string()))?;
        if inner.pending.len() >= MAX_IN_FLIGHT {
            return Err((429, "Hari is busy; try again".into()));
        }
        inner.pending.insert(id.clone(), sink);
        payload["id"] = json!(id);
        if app.emit_to(window.as_str(), event, payload).is_err() {
            inner.pending.remove(&id);
            return Err((503, "Open Hari to save".into()));
        }
    }
    let reply = receiver.recv_timeout(REPLY_LIMIT);
    link.lock().pending.remove(&id);
    match reply {
        Ok(value) if value.get("error").is_some() => Err((
            422,
            value["error"]
                .as_str()
                .unwrap_or("Couldn't save")
                .to_string(),
        )),
        Ok(value) => Ok(value),
        Err(_) => Err((504, "Hari didn't answer in time".into())),
    }
}

fn status_value(link: &BrowserLink, inner: &Inner) -> Value {
    let code = inner.code.as_ref().and_then(|code| {
        let left = code.until.checked_duration_since(Instant::now())?;
        Some(json!({ "code": code.code, "seconds": left.as_secs() }))
    });
    json!({
        "enabled": inner.config.enabled,
        "listening": inner.server.is_some(),
        "status": inner.status,
        "port": PORT,
        "paired": inner.config.tokens.iter().map(|p| json!({ "name": p.name, "at": p.at })).collect::<Vec<_>>(),
        "code": code,
        "folder": link.extension.to_string_lossy(),
    })
}

#[tauri::command]
pub fn browser_link_status(link: State<'_, BrowserLink>) -> Value {
    let inner = link.lock();
    status_value(&link, &inner)
}

#[tauri::command]
pub fn browser_link_configure(
    app: AppHandle,
    link: State<'_, BrowserLink>,
    enabled: bool,
) -> Result<Value, String> {
    let config = {
        let mut inner = link.lock();
        inner.config.enabled = enabled;
        inner.config.clone()
    };
    save(&link, &config)?;
    if enabled {
        if let Err(error) = start(&app, &link) {
            link.lock().status = error;
        }
    } else {
        stop(&link);
        link.lock().code = None;
    }
    let inner = link.lock();
    Ok(status_value(&link, &inner))
}

/// A fresh pairing code; turns the link on when it was off.
#[tauri::command]
pub fn browser_link_pair_code(
    app: AppHandle,
    link: State<'_, BrowserLink>,
) -> Result<Value, String> {
    let off = {
        let inner = link.lock();
        !inner.config.enabled || inner.server.is_none()
    };
    if off {
        browser_link_configure(app, link.clone(), true)?;
    }
    let mut inner = link.lock();
    inner.code = Some(Code {
        code: new_code(),
        until: Instant::now() + CODE_LIFETIME,
        misses: 0,
    });
    Ok(status_value(&link, &inner))
}

#[tauri::command]
pub fn browser_link_unpair(link: State<'_, BrowserLink>) -> Result<Value, String> {
    let config = {
        let mut inner = link.lock();
        inner.config.tokens.clear();
        inner.config.clone()
    };
    save(&link, &config)?;
    let inner = link.lock();
    Ok(status_value(&link, &inner))
}

#[tauri::command]
pub fn browser_link_attach(window: Window, link: State<'_, BrowserLink>) -> Result<(), String> {
    if !crate::window::is_workspace_window(window.label()) {
        return Err("Only workspace windows can save from the extension".into());
    }
    link.lock().window = Some(window.label().into());
    Ok(())
}

#[tauri::command]
pub fn browser_link_detach(window: Window, link: State<'_, BrowserLink>) {
    let mut inner = link.lock();
    if inner.window.as_deref() == Some(window.label()) {
        inner.window = None;
    }
}

#[tauri::command]
pub fn browser_link_reply(link: State<'_, BrowserLink>, id: String, body: Value) {
    let sink = link.lock().pending.remove(&id);
    if let Some(sink) = sink {
        let _ = sink.send(body);
    }
}

/// The extension's files, built into the app so the folder always matches it.
const EXTENSION_FILES: &[(&str, &[u8])] = &[
    (
        "manifest.json",
        include_bytes!("../../browser-extension/manifest.json"),
    ),
    (
        "background.js",
        include_bytes!("../../browser-extension/background.js"),
    ),
    ("page.js", include_bytes!("../../browser-extension/page.js")),
    (
        "toast.js",
        include_bytes!("../../browser-extension/toast.js"),
    ),
    (
        "popup.html",
        include_bytes!("../../browser-extension/popup.html"),
    ),
    (
        "popup.css",
        include_bytes!("../../browser-extension/popup.css"),
    ),
    (
        "popup.js",
        include_bytes!("../../browser-extension/popup.js"),
    ),
    (
        "icons/icon-32.png",
        include_bytes!("../../browser-extension/icons/icon-32.png"),
    ),
    (
        "icons/icon-128.png",
        include_bytes!("../../browser-extension/icons/icon-128.png"),
    ),
];

fn write_extension(folder: &Path) -> Result<(), String> {
    for (name, bytes) in EXTENSION_FILES {
        let target = folder.join(name);
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        if std::fs::read(&target).ok().as_deref() != Some(*bytes) {
            std::fs::write(&target, bytes).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

/// Writes (or refreshes) the unpacked extension and returns its folder.
#[tauri::command]
pub fn browser_link_install_extension(link: State<'_, BrowserLink>) -> Result<String, String> {
    write_extension(&link.extension)?;
    Ok(link.extension.to_string_lossy().to_string())
}

#[cfg(windows)]
fn chrome_paths() -> Vec<PathBuf> {
    let mut paths = Vec::new();
    for var in ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"] {
        if let Some(base) = std::env::var_os(var) {
            paths.push(
                PathBuf::from(base)
                    .join("Google")
                    .join("Chrome")
                    .join("Application")
                    .join("chrome.exe"),
            );
        }
    }
    paths
}

/// Opens Chrome's extensions page; Chrome refuses it as a plain link.
#[tauri::command]
pub fn browser_link_open_extensions_page() -> Result<(), String> {
    const PAGE: &str = "chrome://extensions/";
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const DETACHED_PROCESS: u32 = 0x0000_0008;
        let chrome = chrome_paths().into_iter().find(|p| p.is_file()).ok_or(
            "Chrome isn't installed in the usual place. Open chrome://extensions yourself.",
        )?;
        std::process::Command::new(chrome)
            .arg(PAGE)
            .creation_flags(DETACHED_PROCESS)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Couldn't open Chrome: {e}"))
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .args(["-a", "Google Chrome", PAGE])
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Couldn't open Chrome: {e}"))
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("google-chrome")
            .arg(PAGE)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Couldn't open Chrome: {e}"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_extensions_may_call() {
        assert!(from_extension(Some("chrome-extension://abcdefghijklmnop")));
        assert!(!from_extension(Some("https://example.com")));
        assert!(!from_extension(Some("chrome-extension://")));
        assert!(!from_extension(Some("chrome-extension://abc/../x")));
        assert!(!from_extension(None));
    }

    #[test]
    fn codes_are_used_once_and_void_after_misses() {
        let now = Instant::now();
        let fresh = || {
            Some(Code {
                code: "123456".into(),
                until: now + CODE_LIFETIME,
                misses: 0,
            })
        };
        let mut code = fresh();
        assert!(take_code(&mut code, " 123456 ", now));
        assert!(code.is_none());
        assert!(!take_code(&mut code, "123456", now));

        let mut code = fresh();
        for _ in 0..CODE_TRIES {
            assert!(!take_code(&mut code, "000000", now));
        }
        assert!(code.is_none());

        let mut code = fresh();
        assert!(!take_code(&mut code, "123456", now + CODE_LIFETIME));
        assert!(code.is_none());
    }

    #[test]
    fn codes_have_six_digits() {
        for _ in 0..50 {
            let code = new_code();
            assert_eq!(code.len(), 6);
            assert!(code.chars().all(|c| c.is_ascii_digit()));
        }
    }

    #[test]
    fn tokens_compare_whole() {
        let tokens = vec![Paired {
            token: "hbx_abc".into(),
            ..Default::default()
        }];
        assert!(token_known(&tokens, Some("hbx_abc")));
        assert!(!token_known(&tokens, Some("hbx_ab")));
        assert!(!token_known(&tokens, None));
    }

    #[test]
    fn routes_match_the_extension_paths_only() {
        use tiny_http::Method;
        assert_eq!(route(&Method::Get, "/ping"), Route::Ping);
        assert_eq!(route(&Method::Post, "/pair"), Route::Pair);
        assert_eq!(route(&Method::Post, "/save/"), Route::Save);
        assert_eq!(route(&Method::Post, "/update?x=1"), Route::Update);
        assert_eq!(route(&Method::Get, "/save"), Route::Other);
    }

    #[test]
    fn files_arrive_in_their_own_folder_and_none_is_none() {
        let dir = std::env::temp_dir().join(format!("browser-link-{}", uuid::Uuid::new_v4()));
        let meta = json!({ "fileName": "../shot?.png" });
        let mut empty: &[u8] = &[];
        assert!(receive_file(&dir, &mut empty, &meta).unwrap().is_none());
        let mut bytes: &[u8] = b"PNGDATA";
        let path = receive_file(&dir, &mut bytes, &meta).unwrap().unwrap();
        assert!(path.starts_with(&dir));
        assert_eq!(std::fs::read(&path).unwrap(), b"PNGDATA");
        assert!(!path.file_name().unwrap().to_string_lossy().contains('/'));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn the_extension_is_written_and_kept_current() {
        let dir = std::env::temp_dir().join(format!("browser-ext-{}", uuid::Uuid::new_v4()));
        write_extension(&dir).unwrap();
        assert!(dir.join("manifest.json").is_file());
        assert!(dir.join("icons").join("icon-128.png").is_file());
        std::fs::write(dir.join("page.js"), "old").unwrap();
        write_extension(&dir).unwrap();
        assert_ne!(std::fs::read(dir.join("page.js")).unwrap(), b"old");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
