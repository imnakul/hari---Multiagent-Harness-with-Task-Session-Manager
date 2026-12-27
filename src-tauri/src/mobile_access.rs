//! A paired phone controls the workspace through its owning app window.
//! No arbitrary Tauri commands or direct session database writes are exposed.
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use monocode_mobile_link::{now, Address, Gate, Identity, PORT, VERSION};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{Arc, Mutex},
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager, State, Window};
use tokio::sync::oneshot;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Device {
    id: String,
    name: String,
    fingerprint: String,
}
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Config {
    enabled: bool,
    #[serde(default)]
    open_router: bool,
    #[serde(default)]
    remote_address: String,
    #[serde(default)]
    devices: Vec<Device>,
}
impl Default for Config {
    fn default() -> Self {
        Self {
            enabled: false,
            open_router: true,
            remote_address: String::new(),
            devices: Vec::new(),
        }
    }
}
struct Invitation {
    expires: u64,
}
struct Pending {
    window: String,
    reply: oneshot::Sender<Value>,
}
/// A phone watching a conversation through the window that owns it.
struct Watcher {
    window: String,
    peer: String,
    sink: monocode_mobile_link::WatchSink,
}
struct Inner {
    watches: HashMap<String, Watcher>,
    config: Config,
    identity: Option<Identity>,
    endpoint: Option<quinn::Endpoint>,
    invitations: HashMap<String, Invitation>,
    catalogs: HashMap<String, Value>,
    pending: HashMap<String, Pending>,
    router_address: Option<Address>,
    router_status: String,
    router_started: bool,
}
#[derive(Clone)]
pub struct MobileHost {
    inner: Arc<Mutex<Inner>>,
    gate: Gate,
    path: PathBuf,
}
pub fn init(app: &AppHandle) -> Result<(), String> {
    let path = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("mobile-access.json");
    let config: Config = if path.exists() {
        serde_json::from_slice(&std::fs::read(&path).map_err(|e| e.to_string())?)
            .map_err(|e| e.to_string())?
    } else {
        Config::default()
    };
    let enabled = config.enabled;
    let gate = Gate::default();
    for device in &config.devices {
        gate.allow(device.fingerprint.clone(), None);
    }
    let host = MobileHost {
        inner: Arc::new(Mutex::new(Inner {
            config,
            identity: None,
            endpoint: None,
            invitations: HashMap::new(),
            catalogs: HashMap::new(),
            pending: HashMap::new(),
            watches: HashMap::new(),
            router_address: None,
            router_status: "Off".into(),
            router_started: false,
        })),
        gate,
        path,
    };
    app.manage(host.clone());
    if enabled {
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            if let Err(error) = start(&app, &host).await {
                host.inner.lock().unwrap().router_status = error;
            }
        });
    }
    Ok(())
}
fn save(host: &MobileHost, config: &Config) -> Result<(), String> {
    let parent = host.path.parent().ok_or("Invalid mobile settings path")?;
    std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    let temporary = parent.join(format!(".mobile-access-{}.json", uuid::Uuid::new_v4()));
    std::fs::write(
        &temporary,
        serde_json::to_vec(config).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    std::fs::rename(&temporary, &host.path).map_err(|e| e.to_string())
}
fn identity(host: &MobileHost) -> Result<Identity, String> {
    let mut inner = host
        .inner
        .lock()
        .map_err(|_| "Mobile service unavailable")?;
    if let Some(identity) = &inner.identity {
        return Ok(identity.clone());
    }
    let account = format!("desktop:{}", host.path.display());
    let entry = keyring::Entry::new("com.monocode.mobile", &account).map_err(|e| e.to_string())?;
    let identity = match entry.get_password() {
        Ok(value) => {
            serde_json::from_str(&value).map_err(|_| "Saved desktop mobile identity is invalid")?
        }
        Err(keyring::Error::NoEntry) => {
            if !inner.config.devices.is_empty() {
                return Err("Desktop mobile identity is missing. Remove paired devices before creating a new identity.".into());
            }
            let identity = Identity::generate()?;
            entry
                .set_password(&serde_json::to_string(&identity).map_err(|e| e.to_string())?)
                .map_err(|e| e.to_string())?;
            identity
        }
        Err(error) => return Err(format!("Cannot read desktop mobile identity: {error}")),
    };
    inner.identity = Some(identity.clone());
    Ok(identity)
}
fn addresses(inner: &Inner) -> Vec<Address> {
    let mut result: Vec<Address> = if_addrs::get_if_addrs()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|interface| {
            let ip = interface.ip();
            if ip.is_loopback()
                || ip.is_unspecified()
                || matches!(ip, std::net::IpAddr::V6(v) if v.is_unicast_link_local())
            {
                None
            } else {
                Some(Address {
                    host: ip.to_string(),
                    port: PORT,
                })
            }
        })
        .collect();
    if let Some(address) = &inner.router_address {
        result.insert(0, address.clone());
    }
    if let Ok(address) = Address::parse(&inner.config.remote_address) {
        result.insert(0, address);
    }
    result.dedup();
    result.truncate(16);
    result
}
fn name() -> String {
    hostname::get()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned()
}
#[tauri::command]
pub fn mobile_status(host: State<'_, MobileHost>) -> Result<Value, String> {
    let inner = host
        .inner
        .lock()
        .map_err(|_| "Mobile service unavailable")?;
    Ok(
        json!({"enabled":inner.config.enabled,"listening":inner.endpoint.is_some(),"name":name(),"fingerprint":inner.identity.as_ref().and_then(|v| v.fingerprint().ok()),"addresses":addresses(&inner),"devices":inner.config.devices,"openRouter":inner.config.open_router,"remoteAddress":inner.config.remote_address,"routerStatus":inner.router_status}),
    )
}
async fn start(app: &AppHandle, host: &MobileHost) -> Result<(), String> {
    let identity = identity(host)?;
    let mut inner = host
        .inner
        .lock()
        .map_err(|_| "Mobile service unavailable")?;
    if inner.endpoint.is_some() {
        return Ok(());
    }
    let endpoint = monocode_mobile_link::server_endpoint(
        &identity,
        host.gate.clone(),
        format!("[::]:{PORT}").parse().unwrap(),
    )?;
    inner.endpoint = Some(endpoint.clone());
    drop(inner);
    let service = host.clone();
    let watching = host.clone();
    let app = app.clone();
    let watch_app = app.clone();
    tauri::async_runtime::spawn(monocode_mobile_link::serve(
        endpoint,
        host.gate.clone(),
        move |peer, request| {
            let host = service.clone();
            let app = app.clone();
            async move { handle(&app, &host, &peer, request).await }
        },
        move |peer, request, sink| {
            let host = watching.clone();
            let app = watch_app.clone();
            async move { watch(&app, &host, &peer, request, sink) }
        },
    ));
    crate::mobile_router::restart(host);
    Ok(())
}
#[tauri::command]
pub async fn mobile_configure(
    app: AppHandle,
    host: State<'_, MobileHost>,
    enabled: bool,
    open_router: bool,
    remote_address: String,
) -> Result<(), String> {
    if !remote_address.trim().is_empty() {
        Address::parse(&remote_address)?;
    }
    {
        let mut inner = host
            .inner
            .lock()
            .map_err(|_| "Mobile service unavailable")?;
        let config = Config {
            enabled,
            open_router,
            remote_address: remote_address.trim().into(),
            devices: inner.config.devices.clone(),
        };
        save(&host, &config)?;
        inner.config = config;
        if !enabled {
            if let Some(endpoint) = inner.endpoint.take() {
                endpoint.close(1_u32.into(), b"Mobile access disabled");
            }
            for key in inner.invitations.keys() {
                host.gate.remove(key);
            }
            inner.invitations.clear();
            inner.pending.clear();
            inner.watches.clear();
        }
    }
    if enabled {
        start(&app, &host).await?;
    }
    crate::mobile_router::restart(&host);
    Ok(())
}
#[tauri::command]
pub fn mobile_invite(host: State<'_, MobileHost>) -> Result<Value, String> {
    let identity = identity(&host)?;
    let mut inner = host
        .inner
        .lock()
        .map_err(|_| "Mobile service unavailable")?;
    if !inner.config.enabled || inner.endpoint.is_none() {
        return Err("Enable mobile access first".into());
    }
    // One visible invitation at a time; closing or replacing it revokes its key.
    for key in inner.invitations.keys() {
        host.gate.remove(key);
    }
    inner.invitations.clear();
    let join = Identity::generate()?;
    let key = join.fingerprint()?;
    let expires = now() + 15 * 60;
    host.gate.allow(key.clone(), Some(expires));
    inner.invitations.insert(key, Invitation { expires });
    let invitation = json!({"version":VERSION,"name":name(),"fingerprint":identity.fingerprint()?,"addresses":addresses(&inner),"identity":join,"expires":expires});
    let code = URL_SAFE_NO_PAD.encode(serde_json::to_vec(&invitation).map_err(|e| e.to_string())?);
    Ok(json!({"url":format!("monocode://pair?i={code}"),"expires":expires}))
}
#[tauri::command]
pub fn mobile_cancel_invite(host: State<'_, MobileHost>) {
    let mut inner = host.inner.lock().unwrap();
    for key in inner.invitations.keys() {
        host.gate.remove(key);
    }
    inner.invitations.clear();
}
/// Fork (Hari, L-279): the paired phones as (link fingerprint, name), for
/// sending to every phone. Empty while mobile access is off.
pub(crate) fn paired_phones(app: &AppHandle) -> Vec<(String, String)> {
    let Some(host) = app.try_state::<MobileHost>() else {
        return Vec::new();
    };
    let Ok(inner) = host.inner.lock() else {
        return Vec::new();
    };
    if !inner.config.enabled {
        return Vec::new();
    }
    inner
        .config
        .devices
        .iter()
        .map(|device| (device.fingerprint.clone(), device.name.clone()))
        .collect()
}
#[tauri::command]
pub fn mobile_revoke(host: State<'_, MobileHost>, device_id: String) -> Result<(), String> {
    let mut inner = host
        .inner
        .lock()
        .map_err(|_| "Mobile service unavailable")?;
    let mut config = inner.config.clone();
    if let Some(device) = config.devices.iter().find(|v| v.id == device_id) {
        host.gate.remove(&device.fingerprint);
        let peer = device.fingerprint.clone();
        inner.watches.retain(|_, watch| watch.peer != peer);
        crate::mobile_events::forget(&peer);
    }
    config.devices.retain(|device| device.id != device_id);
    save(&host, &config)?;
    inner.config = config;
    Ok(())
}
#[tauri::command]
pub fn mobile_publish(
    window: Window,
    host: State<'_, MobileHost>,
    catalog: Value,
) -> Result<(), String> {
    if !crate::window::is_workspace_window(window.label()) {
        return Err("Only workspace windows can publish mobile data".into());
    }
    if !catalog["projects"].is_array()
        || !catalog["monos"].is_array()
        || !catalog["sessions"].is_array()
    {
        return Err("Invalid mobile catalog".into());
    }
    host.inner
        .lock()
        .map_err(|_| "Mobile service unavailable")?
        .catalogs
        .insert(window.label().into(), catalog);
    Ok(())
}
#[tauri::command]
pub fn mobile_reply(window: Window, host: State<'_, MobileHost>, id: String, response: Value) {
    let mut inner = host.inner.lock().unwrap();
    if inner
        .pending
        .get(&id)
        .is_some_and(|pending| pending.window == window.label())
    {
        if let Some(pending) = inner.pending.remove(&id) {
            let _ = pending.reply.send(response);
        }
    }
}
/// Fork (L-494): runs a phone method for the computer itself (a scheduled
/// prompt): routed to the window that owns the project or session as a phone
/// request would be, or to the main window when no window has published a
/// catalog (phone access off). `command_id` makes a repeat a no-op there.
pub(crate) async fn dispatch_local(
    app: &AppHandle,
    method: &str,
    mut params: Value,
    command_id: &str,
) -> Result<Value, String> {
    let host = app
        .try_state::<MobileHost>()
        .ok_or("MonoCode isn't ready to send yet")?;
    let (id, receiver) = {
        let mut inner = host
            .inner
            .lock()
            .map_err(|_| "MonoCode isn't ready to send yet")?;
        let entity = if method == "session.start" {
            params["projectId"].as_str()
        } else {
            params["conversationId"].as_str()
        }
        .ok_or("Missing workspace item")?
        .to_owned();
        let owner = pick_owner(&inner.catalogs, method, &entity).or_else(|| {
            let mut labels = app
                .windows()
                .into_keys()
                .filter(|label| crate::window::is_workspace_window(label))
                .collect::<Vec<_>>();
            labels.sort();
            labels
                .iter()
                .find(|label| *label == "main")
                .or_else(|| labels.first())
                .cloned()
        });
        let owner = owner.ok_or("No MonoCode window is open")?;
        if method == "session.start" {
            params["sessionId"] = json!(session_id(command_id));
        }
        let id = uuid::Uuid::new_v4().to_string();
        let (send, receive) = oneshot::channel();
        inner.pending.insert(
            id.clone(),
            Pending {
                window: owner.clone(),
                reply: send,
            },
        );
        if app
            .emit_to(
                owner.as_str(),
                "monocode-mobile-request",
                json!({"id":id,"commandId":command_id,"method":method,"params":params}),
            )
            .is_err()
        {
            inner.pending.remove(&id);
            return Err("MonoCode's window is unavailable".into());
        }
        (id, receive)
    };
    let response = tokio::time::timeout(Duration::from_secs(60), receiver).await;
    host.inner
        .lock()
        .map_err(|_| "Mobile service unavailable")?
        .pending
        .remove(&id);
    let response = response
        .map_err(|_| "MonoCode's window did not answer")?
        .map_err(|_| "MonoCode's window closed")?;
    if response["ok"] == true {
        Ok(response["result"].clone())
    } else {
        Err(response["error"]
            .as_str()
            .unwrap_or("MonoCode could not send it")
            .into())
    }
}
/// The owning window's next update for a watch. "busy" means the phone has not
/// taken the last ones yet: keep the baseline and send again later.
#[tauri::command]
pub fn mobile_push(
    window: Window,
    host: State<'_, MobileHost>,
    id: String,
    update: Value,
) -> Result<(), String> {
    let mut inner = host
        .inner
        .lock()
        .map_err(|_| "Mobile service unavailable")?;
    let watch = inner
        .watches
        .get(&id)
        .filter(|watch| watch.window == window.label())
        .ok_or("gone")?;
    match watch.sink.try_send(update) {
        Ok(()) => Ok(()),
        Err(tokio::sync::mpsc::error::TrySendError::Full(_)) => Err("busy".into()),
        Err(tokio::sync::mpsc::error::TrySendError::Closed(_)) => {
            inner.watches.remove(&id);
            Err("gone".into())
        }
    }
}
/// A phone starts watching a conversation. The owning window sends its state,
/// then every change, through `mobile_push` until the phone or window goes.
fn watch(
    app: &AppHandle,
    host: &MobileHost,
    peer: &str,
    request: Value,
    sink: monocode_mobile_link::WatchSink,
) -> Result<(), String> {
    if request["version"] != VERSION {
        return Err("Update MonoCode on both devices".into());
    }
    // Fork (Hari, L-277): the phone's always-open event stream.
    if request["method"] == "events.watch" {
        let inner = host
            .inner
            .lock()
            .map_err(|_| "Mobile service unavailable")?;
        if !inner.config.enabled {
            return Err("Mobile access disabled".into());
        }
        if !inner
            .config
            .devices
            .iter()
            .any(|device| device.fingerprint == peer)
        {
            return Err("Device revoked or not paired".into());
        }
        drop(inner);
        return crate::mobile_events::watch(peer, &request["params"], sink);
    }
    if request["method"] != "conversation.watch" {
        return Err("Unsupported mobile operation".into());
    }
    let conversation = request["params"]["conversationId"]
        .as_str()
        .filter(|id| !id.is_empty() && id.len() <= 256)
        .ok_or("Missing workspace item")?
        .to_string();
    let mut inner = host
        .inner
        .lock()
        .map_err(|_| "Mobile service unavailable")?;
    if !inner.config.enabled {
        return Err("Mobile access disabled".into());
    }
    if !inner
        .config
        .devices
        .iter()
        .any(|device| device.fingerprint == peer)
    {
        return Err("Device revoked or not paired".into());
    }
    inner.watches.retain(|_, watch| !watch.sink.is_closed());
    if inner
        .watches
        .values()
        .filter(|watch| watch.peer == peer)
        .count()
        >= 4
    {
        return Err("Desktop is busy; try again".into());
    }
    merged_catalog(app, &mut inner);
    let window = pick_owner(&inner.catalogs, "conversation.watch", &conversation)
        .ok_or("This workspace item is no longer available")?;
    let id = uuid::Uuid::new_v4().to_string();
    app.emit_to(
        window.as_str(),
        "monocode-mobile-watch",
        json!({
            "id": id,
            "conversationId": conversation,
            "action": "start",
            // Where the phone wants the watch to open: its latest turns, or on
            // from the first turn it already has.
            "tail": request["params"]["tail"].as_u64(),
            "from": request["params"]["from"].as_str().filter(|from| from.len() <= 256),
            // Opt in: older phones continue receiving complete changed turns.
            "incremental": request["params"]["incremental"] == true,
        }),
    )
    .map_err(|_| "Desktop window is unavailable")?;
    inner.watches.insert(
        id.clone(),
        Watcher {
            window: window.clone(),
            peer: peer.into(),
            sink: sink.clone(),
        },
    );
    drop(inner);
    // End the watch with the phone or the window, whichever goes first.
    let host = host.clone();
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::select! {
                _ = sink.closed() => break,
                _ = tokio::time::sleep(Duration::from_secs(5)) => {
                    let watching = host.inner.lock().is_ok_and(|inner| inner.watches.contains_key(&id));
                    if !watching || app.get_window(&window).is_none() {
                        break;
                    }
                }
            }
        }
        if let Ok(mut inner) = host.inner.lock() {
            inner.watches.remove(&id);
        }
        let _ = app.emit_to(
            window.as_str(),
            "monocode-mobile-watch",
            json!({"id":id,"action":"stop"}),
        );
    });
    Ok(())
}
fn merged_catalog(app: &AppHandle, inner: &mut Inner) -> Value {
    inner
        .catalogs
        .retain(|window, _| app.get_window(window).is_some());
    let mut result = json!({"projects":[],"monos":[],"sessions":[]});
    for field in ["projects", "monos", "sessions"] {
        let mut items = HashMap::new();
        for catalog in inner.catalogs.values() {
            for item in catalog[field].as_array().into_iter().flatten() {
                if let Some(id) = item["id"].as_str() {
                    let rank = |value: &Value| {
                        (
                            value["busy"] == true,
                            value["live"] == true,
                            value["updatedAt"].as_u64(),
                        )
                    };
                    if items
                        .get(id)
                        .is_none_or(|previous| rank(item) > rank(previous))
                    {
                        items.insert(id.to_owned(), item.clone());
                    }
                }
            }
        }
        let mut items: Vec<_> = items.into_values().collect();
        items.sort_by(|a, b| {
            if field == "sessions" {
                return b["updatedAt"].as_u64().cmp(&a["updatedAt"].as_u64());
            }
            a["name"]
                .as_str()
                .unwrap_or("")
                .cmp(b["name"].as_str().unwrap_or(""))
        });
        result[field] = json!(items);
    }
    result
}
/// How many of a project's sessions the workspace poll carries; the sessions
/// sheet pages through the rest with `sessions.list`.
const RECENT_SESSIONS: usize = 20;
const SESSION_PAGE_MAX: usize = 100;

/// The workspace poll's sessions: each project's most recent, every busy one,
/// and every Mono's. `sessions` is newest first, as `merged_catalog` sorts it.
fn recent_sessions(sessions: &Value) -> Vec<Value> {
    let mut per_project: HashMap<&str, usize> = HashMap::new();
    sessions
        .as_array()
        .into_iter()
        .flatten()
        .filter(|session| {
            let count = per_project
                .entry(session["projectId"].as_str().unwrap_or(""))
                .or_default();
            *count += 1;
            *count <= RECENT_SESSIONS || session["busy"] == true || session["monoId"].is_string()
        })
        .cloned()
        .collect()
}

/// One page of a project's sessions, newest first, optionally matching a query
/// against title, model and branch.
fn session_page(sessions: &Value, params: &Value) -> Value {
    let project = params["projectId"].as_str().unwrap_or("");
    let query = params["query"].as_str().unwrap_or("").trim().to_lowercase();
    let offset = params["offset"].as_u64().unwrap_or(0) as usize;
    let limit = (params["limit"].as_u64().unwrap_or(30) as usize).clamp(1, SESSION_PAGE_MAX);
    // The Sessions screen's filters: active since a time, and providers left out.
    let since = params["since"].as_f64().unwrap_or(0.0);
    let hidden: Vec<&str> = params["hiddenHarnesses"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .collect();
    let matches: Vec<&Value> = sessions
        .as_array()
        .into_iter()
        .flatten()
        .filter(|session| session["projectId"] == project)
        .filter(|session| since <= 0.0 || session["updatedAt"].as_f64().unwrap_or(0.0) >= since)
        .filter(|session| {
            !session["harness"]
                .as_str()
                .is_some_and(|harness| hidden.contains(&harness))
        })
        .filter(|session| {
            query.is_empty()
                || ["title", "model", "branch"].iter().any(|field| {
                    session[*field]
                        .as_str()
                        .is_some_and(|value| value.to_lowercase().contains(&query))
                })
        })
        .collect();
    let page: Vec<&Value> = matches.iter().skip(offset).take(limit).copied().collect();
    json!({
        "sessions": page,
        "hasMore": offset + page.len() < matches.len(),
    })
}

fn pick_owner(catalogs: &HashMap<String, Value>, method: &str, entity: &str) -> Option<String> {
    catalogs
        .iter()
        .filter_map(|(window, catalog)| {
            let (field, id) = if method == "session.start" || method == "project.changes" {
                ("projects", entity)
            } else if let Some(mono) = entity.strip_prefix("mono:") {
                ("monos", mono)
            } else {
                ("sessions", entity)
            };
            catalog[field]
                .as_array()?
                .iter()
                .find(|item| item["id"] == id)
                .map(|item| {
                    let rank = if item["busy"] == true {
                        3
                    } else if item["live"] == true {
                        2
                    } else {
                        1
                    };
                    (window, rank)
                })
        })
        .max_by(|a, b| a.1.cmp(&b.1).then_with(|| b.0.cmp(a.0)))
        .map(|(window, _)| window.clone())
}
/// Fork (L-507): a phone request the window didn't answer in time. Asks the
/// window for an immediate answer to tell a stuck request from a page that
/// stopped running, reloads a stopped page (within crash recovery's limit),
/// logs which to `mobile-bridge.log`, and says so to the phone.
async fn stalled(app: &AppHandle, host: &MobileHost, method: &str, window: &str) -> String {
    let alive = ping(app, host, window).await;
    let reloaded = !alive && crate::webview_recovery::reload_stalled(app, window);
    let outcome = if alive {
        "the page answers, so the request is stuck in it"
    } else if reloaded {
        "the page didn't answer either; reloaded it"
    } else {
        "the page didn't answer either; not reloaded (reloaded too often lately)"
    };
    let line = format!("{method} to window {window}: no answer in 25 s; {outcome}");
    eprintln!("monocode: mobile bridge: {line}");
    crate::webview_recovery::append_log(app, BRIDGE_LOG, &line);
    if alive {
        "MonoCode on your computer is still busy with this. Try again in a moment; if it keeps happening, restart MonoCode.".into()
    } else if reloaded {
        "MonoCode on your computer stopped responding, so it was reloaded. Try again in a few seconds.".into()
    } else {
        "MonoCode on your computer isn't responding. Restart it on the computer, then try again."
            .into()
    }
}
const BRIDGE_LOG: &str = "mobile-bridge.log";
/// Asks `window` for an immediate answer; true when its script replied.
async fn ping(app: &AppHandle, host: &MobileHost, window: &str) -> bool {
    let id = uuid::Uuid::new_v4().to_string();
    let (send, receive) = oneshot::channel();
    match host.inner.lock() {
        Ok(mut inner) => inner.pending.insert(
            id.clone(),
            Pending {
                window: window.to_owned(),
                reply: send,
            },
        ),
        Err(_) => return false,
    };
    let sent = app
        .emit_to(
            window,
            "monocode-mobile-request",
            json!({"id":id,"commandId":id,"method":PING,"params":{}}),
        )
        .is_ok();
    let answered = sent
        && matches!(
            tokio::time::timeout(Duration::from_secs(5), receive).await,
            Ok(Ok(_))
        );
    if let Ok(mut inner) = host.inner.lock() {
        inner.pending.remove(&id);
    }
    answered
}
/// Answered by the page at once, before any other work (useMobileWorkspace).
const PING: &str = "bridge.ping";
fn session_id(command_id: &str) -> String {
    let digest = Sha256::digest(format!("monocode-mobile/session:{command_id}"));
    let mut bytes = [0; 16];
    bytes.copy_from_slice(&digest[..16]);
    // UUID version 8 reserves the custom data format used here.
    bytes[6] = (bytes[6] & 0x0f) | 0x80;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    uuid::Uuid::from_bytes(bytes).to_string()
}
fn enroll(
    host: &MobileHost,
    inner: &mut Inner,
    peer: &str,
    params: &Value,
) -> Result<Value, String> {
    let invitation = inner
        .invitations
        .get(peer)
        .ok_or("Invitation already used or revoked")?;
    if invitation.expires <= now() {
        return Err("Invitation expired".into());
    }
    let certificate = params["certificate"]
        .as_str()
        .ok_or("Missing device identity")?;
    let proof = params["proof"].as_str().ok_or("Missing device proof")?;
    let fingerprint = monocode_mobile_link::verify_proof(certificate, peer, proof)?;
    let name = params["name"]
        .as_str()
        .unwrap_or("Phone")
        .trim()
        .chars()
        .take(80)
        .collect::<String>();
    let id = uuid::Uuid::new_v4().to_string();
    let mut config = inner.config.clone();
    config
        .devices
        .retain(|device| device.fingerprint != fingerprint);
    config.devices.push(Device {
        id: id.clone(),
        name,
        fingerprint: fingerprint.clone(),
    });
    save(host, &config)?;
    inner.config = config;
    inner.invitations.remove(peer);
    host.gate.remove(peer);
    host.gate.allow(fingerprint, None);
    Ok(
        json!({"deviceId":id,"name":crate::mobile_access::name(),"fingerprint":inner.identity.as_ref().unwrap().fingerprint()?,"addresses":addresses(inner)}),
    )
}
async fn handle(
    app: &AppHandle,
    host: &MobileHost,
    peer: &str,
    request: Value,
) -> Result<Value, String> {
    if request["version"] != VERSION {
        return Err("Update MonoCode on both devices".into());
    }
    let method = request["method"].as_str().ok_or("Invalid mobile method")?;
    let mut params = request["params"].clone();
    if !params.is_object() {
        return Err("Invalid mobile parameters".into());
    }
    // Fork (Hari, L-236): the phone's tasks, notes and link cards come back out
    // of the lock and are answered by the desktop service itself.
    let receiver = 'locked: {
        let mut inner = host
            .inner
            .lock()
            .map_err(|_| "Mobile service unavailable")?;
        if !inner.config.enabled {
            return Err("Mobile access disabled".into());
        }
        if method == "device.enroll" {
            return enroll(host, &mut inner, peer, &params);
        }
        let device = inner
            .config
            .devices
            .iter()
            .find(|device| device.fingerprint == peer)
            .ok_or("Device revoked or not paired")?
            .clone();
        if method == "device.leave" {
            let mut config = inner.config.clone();
            config.devices.retain(|v| v.id != device.id);
            save(host, &config)?;
            inner.config = config;
            host.gate.remove(peer);
            inner.watches.retain(|_, watch| watch.peer != peer);
            crate::mobile_events::forget(peer);
            return Ok(Value::Null);
        }
        if method == "workspace.list" {
            let mut catalog = merged_catalog(app, &mut inner);
            catalog["sessions"] = json!(recent_sessions(&catalog["sessions"]));
            catalog["addresses"] = json!(addresses(&inner));
            // Fork (Hari, L-236): the phone shows Tasks and Notes, and link
            // cards as the desktop window's settings say.
            catalog["phoneTools"] = json!(true);
            // Fork (Hari, L-354): the phone bookmarks replies and quotes.
            catalog["bookmarks"] = json!(true);
            // Fork (Hari, L-356): the Share history limit can be set from the phone.
            catalog["shareLimit"] = json!(true);
            // Fork (Hari, L-494): scheduled prompts.
            catalog["schedules"] = json!(true);
            // Fork (Hari, L-565): Learn syncs with the phone and answers for it.
            catalog["learn"] = json!(true);
            // Fork (Hari, L-579): Resources syncs with the phone and sends it files.
            catalog["resources"] = json!(true);
            if let Some(links) = inner
                .catalogs
                .values()
                .map(|catalog| &catalog["linkPreviews"])
                .find(|links| links.is_object())
            {
                catalog["linkPreviews"] = links.clone();
            }
            return Ok(catalog);
        }
        if method == "sessions.list" {
            let catalog = merged_catalog(app, &mut inner);
            return Ok(session_page(&catalog["sessions"], &params));
        }
        // Fork (Hari, L-279): Share's file pieces, read and written off the lock.
        if crate::mobile_share::handles(method) {
            break 'locked Err(std::mem::take(&mut params));
        }
        // Fork (Hari, L-494): scheduled prompts, answered off the lock.
        if crate::scheduled_prompts::handles(method) {
            break 'locked Err(std::mem::take(&mut params));
        }
        // Fork (Hari, L-565): Learn's records, traded off the lock.
        if crate::learn::handles(method) {
            break 'locked Err(std::mem::take(&mut params));
        }
        // Fork (Hari, L-579): Resources' records and files, read off the lock.
        if crate::resource_phone::handles(method) {
            break 'locked Err(std::mem::take(&mut params));
        }
        // Fork (Hari, L-280): the Computer screen, run off the lock.
        if crate::mobile_pc::handles(method) {
            break 'locked Err(std::mem::take(&mut params));
        }
        if crate::mobile_tools::handles(method) {
            break 'locked Err(std::mem::take(&mut params));
        }
        // Fork (Hari, L-354): bookmarks, in the session panel's store.
        if crate::mobile_bookmarks::handles(method) {
            break 'locked Err(std::mem::take(&mut params));
        }
        // Fork (Hari, L-275): the bell's history, answered from the copy the
        // windows publish.
        if crate::mobile_notifications::handles(method) {
            return crate::mobile_notifications::handle(app, method, &params);
        }
        // Fork (Hari, L-277): acks and the phone's outbox. Run off the lock
        // (L-310): a shared text looks up the phone's name, which takes this
        // lock again, and the service stopped answering for good.
        if crate::mobile_events::handles(method) {
            break 'locked Err(std::mem::take(&mut params));
        }
        // Fork (Hari, L-325): the phone's notifications, kept off the lock.
        if crate::mobile_phone_notifications::handles(method) {
            break 'locked Err(std::mem::take(&mut params));
        }
        // Fork (Hari, L-398): the phone's screen time, kept off the lock.
        if crate::mobile_phone_usage::handles(method) {
            break 'locked Err(std::mem::take(&mut params));
        }
        if ![
            "conversation.read",
            "conversation.older",
            // Fork (Hari, L-268): a sent image, sized for the phone.
            "conversation.attachment",
            // Fork (Hari, L-452): the read-only Session overview.
            "session.overview",
            // Fork (Hari, L-469): files a no-project chat's delete takes with it.
            "session.chatFiles",
            "models.list",
            "accounts.usage",
            // Fork (Hari, L-296): Settings → Usage on the phone.
            "usage.all",
            "session.configure",
            "project.changes",
            "project.worktrees",
            "project.files",
            "project.file",
            "project.search",
            "project.fileHighlight",
            "project.git",
            "project.gitAction",
            // Fork (Hari, L-428): a project's logo, drawn small for its icon.
            "project.logo",
            "session.start",
            "conversation.send",
            "session.answerQuestion",
            "session.keepQuestionOpen",
            "session.resumeUsage",
            "session.resumeUsageAtReset",
            "session.cancel",
            // Fork (Hari, L-304): Claude's native terminal, from the phone.
            "session.terminal",
            "session.terminalKey",
            "session.terminalReturn",
            // Fork (Hari, L-490): stop a background task from the phone.
            "session.stopBackground",
            // Fork (Hari, L-239): Approve and Deny on the Live Update.
            "session.approve",
            // Fork (Hari, L-238): the queue strip above the phone's composer.
            "session.queueDelete",
            "session.queueEdit",
            "session.queueSteer",
            "session.queueResume",
            "session.rename",
            "session.delete",
            "session.archive",
            // Fork (Hari, L-565): feedback, discussion and new questions in Learn.
            "learn.job",
        ]
        .contains(&method)
        {
            return Err("Unsupported mobile operation".into());
        }
        if inner.pending.len() >= 16 {
            return Err("Desktop is busy; try again".into());
        }
        let catalog = merged_catalog(app, &mut inner);
        // The model sheet asks about a conversation when it has one, else a
        // project, and goes to the window that owns whichever it named.
        let route = match method {
            "models.list" if params["conversationId"].is_string() => "conversation.read",
            "conversation.attachment" | "session.overview" | "session.chatFiles" => {
                "conversation.read"
            }
            "models.list"
            | "accounts.usage"
            | "usage.all"
            | "project.worktrees"
            | "project.files"
            | "project.file"
            | "project.search"
            | "project.fileHighlight"
            | "project.git"
            | "project.gitAction"
            | "project.logo" => "project.changes",
            _ => method,
        };
        let owner = if method == "learn.job" {
            // Learn belongs to no project: the window already on this job, else any.
            crate::learn::job_window(&params["keys"])
                .filter(|window| inner.catalogs.contains_key(window))
                .or_else(|| inner.catalogs.keys().min().cloned())
                .ok_or("Open Hari on your computer first")?
        } else {
            let entity = if route == "session.start" || route == "project.changes" {
                params["projectId"].as_str()
            } else {
                params["conversationId"].as_str()
            }
            .ok_or("Missing workspace item")?;
            pick_owner(&inner.catalogs, route, entity)
                .ok_or("This workspace item is no longer available")?
        };
        drop(catalog);
        let id = uuid::Uuid::new_v4().to_string();
        let command_id = request["id"]
            .as_str()
            .filter(|id| !id.is_empty() && id.len() <= 128)
            .ok_or("Missing command ID")?;
        let command_id = format!("{}:{command_id}", device.id);
        if method == "session.start" {
            params["sessionId"] = json!(session_id(&command_id));
        }
        let (send, receive) = oneshot::channel();
        inner.pending.insert(
            id.clone(),
            Pending {
                window: owner.clone(),
                reply: send,
            },
        );
        if app
            .emit_to(
                owner.as_str(),
                "monocode-mobile-request",
                json!({"id":id,"commandId":command_id,"method":method,"params":params}),
            )
            .is_err()
        {
            inner.pending.remove(&id);
            return Err("Desktop window is unavailable".into());
        }
        Ok((id, receive, owner))
    };
    let receiver = match receiver {
        Ok(receiver) => receiver,
        Err(params) if crate::mobile_share::handles(method) => {
            return crate::mobile_share::handle(app, peer, method, params).await
        }
        Err(params) if crate::mobile_pc::handles(method) => {
            return crate::mobile_pc::handle(app, peer, method, params).await
        }
        Err(params) if crate::mobile_events::handles(method) => {
            return crate::mobile_events::handle(app, peer, method, &params)
        }
        Err(params) if crate::mobile_phone_notifications::handles(method) => {
            return crate::mobile_phone_notifications::handle(app, peer, &params)
        }
        Err(params) if crate::mobile_phone_usage::handles(method) => {
            return crate::mobile_phone_usage::handle(app, method, &params)
        }
        Err(params) if crate::learn::handles(method) => {
            return crate::learn::handle(app, params).await
        }
        Err(params) if crate::resource_phone::handles(method) => {
            return crate::resource_phone::handle(app, method, params).await
        }
        Err(params) if crate::scheduled_prompts::handles(method) => {
            return crate::scheduled_prompts::handle(app, method, params).await
        }
        Err(params) if crate::mobile_bookmarks::handles(method) => {
            return crate::mobile_bookmarks::handle(app, method, params).await
        }
        Err(params) => return crate::mobile_tools::handle(app, method, params).await,
    };
    let (request_id, receiver, owner) = receiver;
    let response = tokio::time::timeout(Duration::from_secs(25), receiver).await;
    host.inner.lock().unwrap().pending.remove(&request_id);
    let response = match response {
        Ok(answer) => answer.map_err(|_| "Desktop window closed")?,
        Err(_) => return Err(stalled(app, host, method, &owner).await),
    };
    if !host.gate.admits(peer) {
        return Err("Device revoked".into());
    }
    if response["ok"] == true {
        Ok(response["result"].clone())
    } else {
        Err(response["error"]
            .as_str()
            .unwrap_or("Desktop request failed")
            .into())
    }
}

pub(super) fn router_config(host: &MobileHost) -> bool {
    let inner = host.inner.lock().unwrap();
    inner.config.enabled && inner.config.open_router && inner.endpoint.is_some()
}
pub(super) fn router_result(host: &MobileHost, address: Option<Address>, status: String) {
    let mut inner = host.inner.lock().unwrap();
    inner.router_address = address;
    inner.router_status = status;
}
pub(super) fn router_claim(host: &MobileHost) -> bool {
    let mut inner = host.inner.lock().unwrap();
    if inner.router_started {
        false
    } else {
        inner.router_started = true;
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn commands_prefer_the_live_busy_owner_and_choose_stably_between_idle_windows() {
        let catalogs = HashMap::from([
            (
                "main".into(),
                json!({"sessions":[{"id":"s","live":false}],"projects":[{"id":"p"}]}),
            ),
            (
                "workspace-1".into(),
                json!({"sessions":[{"id":"s","live":true,"busy":true}],"projects":[{"id":"p"}]}),
            ),
        ]);
        assert_eq!(
            pick_owner(&catalogs, "conversation.send", "s").as_deref(),
            Some("workspace-1")
        );
        assert_eq!(
            pick_owner(&catalogs, "session.start", "p").as_deref(),
            Some("main")
        );
        assert!(pick_owner(&catalogs, "conversation.read", "missing").is_none());
    }
    #[test]
    fn the_poll_carries_recent_sessions_and_pages_serve_the_rest() {
        let sessions: Vec<Value> = (0..30)
            .map(|i| json!({"id":format!("s{i}"),"projectId":"p","title":format!("Task {i}"),"busy":i == 25}))
            .chain([json!({"id":"m","projectId":"p","monoId":"mono"})])
            .collect();
        let sessions = json!(sessions);
        let recent = recent_sessions(&sessions);
        assert_eq!(recent.len(), RECENT_SESSIONS + 2);
        assert!(recent.iter().any(|s| s["id"] == "s25"));

        let page = session_page(&sessions, &json!({"projectId":"p","offset":28,"limit":10}));
        assert_eq!(page["sessions"].as_array().unwrap().len(), 3);
        assert_eq!(page["hasMore"], false);
        let page = session_page(&sessions, &json!({"projectId":"p","limit":2}));
        assert_eq!(page["hasMore"], true);
        let found = session_page(&sessions, &json!({"projectId":"p","query":"task 2"}));
        assert_eq!(found["sessions"].as_array().unwrap().len(), 11);
        let filtered: Vec<Value> = [
            json!({"id":"a","projectId":"p","harness":"claude","updatedAt":200}),
            json!({"id":"b","projectId":"p","harness":"codex","updatedAt":300}),
            json!({"id":"c","projectId":"p","harness":"claude","updatedAt":100}),
        ]
        .into();
        let filtered = json!(filtered);
        let ids = |params: Value| -> Vec<String> {
            session_page(&filtered, &params)["sessions"]
                .as_array()
                .unwrap()
                .iter()
                .map(|s| s["id"].as_str().unwrap().to_string())
                .collect()
        };
        assert_eq!(ids(json!({"projectId":"p","since":150})), ["a", "b"]);
        assert_eq!(
            ids(json!({"projectId":"p","hiddenHarnesses":["codex"]})),
            ["a", "c"]
        );
        assert!(
            session_page(&sessions, &json!({"projectId":"q"}))["sessions"]
                .as_array()
                .unwrap()
                .is_empty()
        );
    }
    #[test]
    fn session_commands_have_stable_device_scoped_ids_across_restarts() {
        let id = session_id("device-a:request-a");
        assert_eq!(id, session_id("device-a:request-a"));
        assert_ne!(id, session_id("device-b:request-a"));
        assert!(uuid::Uuid::parse_str(&id).is_ok());
    }
    fn fixture() -> (MobileHost, Identity, Identity) {
        let join = Identity::generate().unwrap();
        let phone = Identity::generate().unwrap();
        let key = join.fingerprint().unwrap();
        let gate = Gate::default();
        gate.allow(key.clone(), Some(now() + 900));
        let path = std::env::temp_dir()
            .join(format!("monocode-mobile-test-{}", uuid::Uuid::new_v4()))
            .join("settings.json");
        let mut invitations = HashMap::new();
        invitations.insert(
            key,
            Invitation {
                expires: now() + 900,
            },
        );
        let host = MobileHost {
            gate,
            path,
            inner: Arc::new(Mutex::new(Inner {
                config: Config {
                    enabled: true,
                    ..Config::default()
                },
                identity: Some(Identity::generate().unwrap()),
                endpoint: None,
                invitations,
                catalogs: HashMap::new(),
                pending: HashMap::new(),
                watches: HashMap::new(),
                router_address: None,
                router_status: "Off".into(),
                router_started: false,
            })),
        };
        (host, join, phone)
    }
    #[test]
    fn invitation_is_consumed_once_and_only_public_device_metadata_is_persisted() {
        let (host, join, phone) = fixture();
        let key = join.fingerprint().unwrap();
        let params = json!({"certificate":phone.certificate,"proof":phone.proof(&key).unwrap(),"name":"iPhone"});
        let mut inner = host.inner.lock().unwrap();
        let result = enroll(&host, &mut inner, &key, &params).unwrap();
        assert!(result["deviceId"].is_string());
        assert!(!host.gate.admits(&key));
        assert!(host.gate.admits(&phone.fingerprint().unwrap()));
        assert!(enroll(&host, &mut inner, &key, &params).is_err());
        let saved = std::fs::read_to_string(&host.path).unwrap();
        assert!(!saved.contains("privateKey") && !saved.contains(&phone.private_key));
        assert_eq!(inner.config.devices.len(), 1);
        std::fs::remove_dir_all(host.path.parent().unwrap()).unwrap();
    }
    #[test]
    fn invalid_proof_or_expiration_does_not_consume_an_invitation_or_enroll_a_device() {
        let (host, join, phone) = fixture();
        let key = join.fingerprint().unwrap();
        let mut inner = host.inner.lock().unwrap();
        let params = json!({"certificate":phone.certificate,"proof":phone.proof("different-invitation").unwrap()});
        assert!(enroll(&host, &mut inner, &key, &params).is_err());
        assert!(inner.config.devices.is_empty() && inner.invitations.contains_key(&key));
        inner.invitations.get_mut(&key).unwrap().expires = now() - 1;
        let params = json!({"certificate":phone.certificate,"proof":phone.proof(&key).unwrap()});
        assert!(enroll(&host, &mut inner, &key, &params).is_err());
        assert!(inner.config.devices.is_empty() && !host.path.exists());
    }
}
