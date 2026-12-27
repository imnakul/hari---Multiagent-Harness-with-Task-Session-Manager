//! Fork (L-529 to L-532): the Resources library. Plain files in a folder the
//! owner chooses, so it can be read anywhere and synced with git:
//!
//! ```text
//! <root>/README.md
//! <root>/.gitignore            items/*/local/ and .trash/ stay on this computer
//! <root>/items/<id>/item.json   metadata and comments (schema owned by the app)
//! <root>/items/<id>/notes.md    Markdown notes
//! <root>/items/<id>/<media>     images, videos, files
//! <root>/items/<id>/local/<big> media over 25 MB, never committed
//! ```
//!
//! The webview owns the item schema; this side only checks the id, keeps
//! files inside the item's folder, and runs git.

use base64::Engine as _;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

/// Media bigger than this is kept out of git (GitHub refuses 100 MB files).
pub const LOCAL_ONLY_BYTES: u64 = 25 * 1024 * 1024;
pub(crate) const ITEMS: &str = "items";
const TRASH: &str = ".trash";
pub(crate) const LOCAL: &str = "local";
const ITEM_FILE: &str = "item.json";
const NOTES_FILE: &str = "notes.md";

/// Held while an item is written, deleted or compared with the online copy
/// (L-578), so one never lands in the middle of another.
pub(crate) static WRITES: Mutex<()> = Mutex::new(());

const GITIGNORE: &str =
    "# Hari Resources: files that stay out of git\nitems/*/local/\n.trash/\n*.tmp\n";
const README: &str = "# Resources\n\nA library kept by Hari: one folder per item in `items/`, with `item.json`\n(title, link, type, tags, comments), `notes.md` and media files.\nMedia over 25 MB is in `items/<id>/local/` and is not committed to git.\n";

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResourceRoot {
    pub root: String,
    pub items: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResourceRecord {
    pub item: Value,
    pub notes: String,
    /// The item's folder, for showing media.
    pub dir: String,
}

#[derive(Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MediaEntry {
    /// Path inside the item's folder, forward slashes (`shot.png`, `local/clip.mp4`).
    pub file: String,
    pub bytes: u64,
    pub local_only: bool,
}

/// `[a-z0-9-]`, 6 to 64 characters: safe as a folder name everywhere.
pub fn valid_id(id: &str) -> bool {
    (6..=64).contains(&id.len())
        && id
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

/// A file name safe on Windows and in git: no folders, no reserved
/// characters, no leading dots, at most 120 characters, keeping the extension.
pub fn safe_file_name(name: &str) -> String {
    let base = name.rsplit(['/', '\\']).next().unwrap_or("");
    let cleaned: String = base
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '|' | '?' | '*' => '-',
            c if c.is_control() => '-',
            c => c,
        })
        .collect();
    let trimmed = cleaned
        .trim()
        .trim_start_matches('.')
        .trim_end_matches(['.', ' ']);
    let name = if trimmed.is_empty() { "file" } else { trimmed };
    if name.chars().count() <= 120 {
        return name.to_string();
    }
    let (stem, ext) = match name.rfind('.') {
        Some(dot) if name.len() - dot <= 10 => (&name[..dot], &name[dot..]),
        _ => (name, ""),
    };
    let keep: String = stem.chars().take(120 - ext.chars().count()).collect();
    format!("{keep}{ext}")
}

/// `name`, or `name-2.ext`, `name-3.ext`… when taken in `dir`.
pub fn unique_name(dir: &Path, name: &str) -> String {
    if !dir.join(name).exists() {
        return name.to_string();
    }
    let (stem, ext) = match name.rfind('.') {
        Some(dot) if dot > 0 => (&name[..dot], &name[dot..]),
        _ => (name, ""),
    };
    (2..10_000)
        .map(|n| format!("{stem}-{n}{ext}"))
        .find(|candidate| !dir.join(candidate).exists())
        .unwrap_or_else(|| format!("{stem}-{}{ext}", uuid::Uuid::new_v4()))
}

fn default_root() -> Result<PathBuf, String> {
    let home = crate::dirs_home().ok_or("No home folder")?;
    Ok(PathBuf::from(home).join(".monocode").join("resources"))
}

fn root_path(root: &str) -> Result<PathBuf, String> {
    let trimmed = root.trim();
    if trimmed.is_empty() {
        return default_root();
    }
    let expanded = if let Some(rest) = trimmed.strip_prefix("~/") {
        PathBuf::from(crate::dirs_home().ok_or("No home folder")?).join(rest)
    } else {
        PathBuf::from(trimmed)
    };
    if !expanded.is_absolute() {
        return Err("The Resources folder must be a full path.".into());
    }
    Ok(expanded)
}

pub(crate) fn item_dir(root: &str, id: &str) -> Result<PathBuf, String> {
    if !valid_id(id) {
        return Err("Not a resource id".into());
    }
    Ok(root_path(root)?.join(ITEMS).join(id))
}

pub(crate) fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let tmp = path.with_extension(format!(
        "{}.tmp",
        path.extension().and_then(|e| e.to_str()).unwrap_or("")
    ));
    fs::write(&tmp, bytes).map_err(|e| e.to_string())?;
    fs::rename(&tmp, path).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        e.to_string()
    })
}

/// Creates the folder, README and .gitignore if missing (never overwrites
/// them), and lets the webview stream media from the items folder.
pub fn ensure_root(root: &Path) -> Result<PathBuf, String> {
    let items = root.join(ITEMS);
    fs::create_dir_all(&items).map_err(|e| e.to_string())?;
    let ignore = root.join(".gitignore");
    if !ignore.exists() {
        fs::write(&ignore, GITIGNORE).map_err(|e| e.to_string())?;
    }
    let readme = root.join("README.md");
    if !readme.exists() {
        fs::write(&readme, README).map_err(|e| e.to_string())?;
    }
    Ok(items)
}

#[tauri::command]
pub fn resources_init(app: AppHandle, root: Option<String>) -> Result<ResourceRoot, String> {
    let root = root_path(root.as_deref().unwrap_or(""))?;
    let items = ensure_root(&root)?;
    if let Err(error) = crate::resource_cloud::use_root(&app, &root) {
        eprintln!("monocode: Resources online sync: {error}");
    }
    app.asset_protocol_scope()
        .allow_directory(&items, true)
        .map_err(|e| e.to_string())?;
    Ok(ResourceRoot {
        root: crate::fs::path_to_js(&root),
        items: crate::fs::path_to_js(&items),
    })
}

/// Every item whose `item.json` parses and whose id matches its folder.
pub fn list_items(root: &Path) -> Vec<ResourceRecord> {
    let Ok(entries) = fs::read_dir(root.join(ITEMS)) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for entry in entries.flatten() {
        let dir = entry.path();
        let Some(id) = dir.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if !valid_id(id) || !dir.is_dir() {
            continue;
        }
        let Ok(text) = fs::read_to_string(dir.join(ITEM_FILE)) else {
            continue;
        };
        let Ok(item) = serde_json::from_str::<Value>(&text) else {
            continue;
        };
        if item.get("id").and_then(Value::as_str) != Some(id) {
            continue;
        }
        let notes = fs::read_to_string(dir.join(NOTES_FILE)).unwrap_or_default();
        out.push(ResourceRecord {
            item,
            notes,
            dir: crate::fs::path_to_js(&dir),
        });
    }
    out
}

#[tauri::command]
pub async fn resources_list(root: String) -> Result<Vec<ResourceRecord>, String> {
    let root = root_path(&root)?;
    tauri::async_runtime::spawn_blocking(move || list_items(&root))
        .await
        .map_err(|e| e.to_string())
}

pub fn write_item(root: &Path, item: &Value, notes: &str) -> Result<PathBuf, String> {
    let id = item
        .get("id")
        .and_then(Value::as_str)
        .filter(|id| valid_id(id))
        .ok_or("Not a resource id")?;
    let dir = root.join(ITEMS).join(id);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let json = serde_json::to_string_pretty(item).map_err(|e| e.to_string())?;
    write_atomic(&dir.join(ITEM_FILE), format!("{json}\n").as_bytes())?;
    let notes_path = dir.join(NOTES_FILE);
    if notes.trim().is_empty() {
        let _ = fs::remove_file(notes_path);
    } else {
        write_atomic(&notes_path, notes.as_bytes())?;
    }
    Ok(dir)
}

#[tauri::command]
pub async fn resources_write(
    app: AppHandle,
    root: String,
    item: Value,
    notes: String,
) -> Result<String, String> {
    let root = root_path(&root)?;
    let dir = tauri::async_runtime::spawn_blocking(move || {
        let _writes = WRITES.lock().map_err(|e| e.to_string())?;
        ensure_root(&root)?;
        write_item(&root, &item, &notes)
    })
    .await
    .map_err(|e| e.to_string())??;
    crate::resource_cloud::changed(&app);
    Ok(crate::fs::path_to_js(&dir))
}

/// Moves the item's folder to `.trash/<id>-<time>` (kept out of git).
pub fn trash_item(root: &Path, id: &str) -> Result<(), String> {
    if !valid_id(id) {
        return Err("Not a resource id".into());
    }
    let dir = root.join(ITEMS).join(id);
    if !dir.exists() {
        return Ok(());
    }
    crate::resource_video::stop(id);
    let trash = root.join(TRASH);
    fs::create_dir_all(&trash).map_err(|e| e.to_string())?;
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    fs::rename(&dir, trash.join(format!("{id}-{stamp}"))).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn resources_delete(app: AppHandle, root: String, id: String) -> Result<(), String> {
    let root = root_path(&root)?;
    crate::background_work::store(app.clone(), move |app| {
        let _writes = WRITES.lock().map_err(|e| e.to_string())?;
        trash_item(&root, &id)?;
        crate::resource_cloud::deleted(app, &id)
    })
    .await?;
    crate::resource_cloud::changed(&app);
    Ok(())
}

/// Where a file of `bytes` goes inside the item folder: big ones in `local/`.
pub fn media_target(dir: &Path, name: &str, bytes: u64) -> (PathBuf, String, bool) {
    let local = bytes > LOCAL_ONLY_BYTES;
    let folder = if local {
        dir.join(LOCAL)
    } else {
        dir.to_path_buf()
    };
    let name = unique_name(&folder, &safe_file_name(name));
    let file = if local {
        format!("{LOCAL}/{name}")
    } else {
        name.clone()
    };
    (folder.join(&name), file, local)
}

/// Copies a file from anywhere into the item (drag and drop, clipboard files).
#[tauri::command]
pub async fn resources_import_file(
    root: String,
    id: String,
    source: String,
) -> Result<MediaEntry, String> {
    let dir = item_dir(&root, &id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let source = PathBuf::from(source);
        let meta = fs::metadata(&source).map_err(|e| e.to_string())?;
        if !meta.is_file() {
            return Err("Only files can be added.".to_string());
        }
        let name = source
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("file")
            .to_string();
        let (target, file, local_only) = media_target(&dir, &name, meta.len());
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        fs::copy(&source, &target).map_err(|e| e.to_string())?;
        Ok(MediaEntry {
            file,
            bytes: meta.len(),
            local_only,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Writes bytes the webview holds (a pasted image, a link's preview image).
/// `data` is base64, with or without a `data:` prefix.
#[tauri::command]
pub fn resources_write_file(
    root: String,
    id: String,
    name: String,
    data: String,
) -> Result<MediaEntry, String> {
    let dir = item_dir(&root, &id)?;
    let payload = data.split_once(";base64,").map(|(_, b)| b).unwrap_or(&data);
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(payload.trim())
        .map_err(|_| "Not base64 data".to_string())?;
    let (target, file, local_only) = media_target(&dir, &name, bytes.len() as u64);
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    write_atomic(&target, &bytes)?;
    Ok(MediaEntry {
        file,
        bytes: bytes.len() as u64,
        local_only,
    })
}

/// Downloads a picture from the web into the item (Browser → Save image).
#[tauri::command]
pub async fn resources_download_image(
    root: String,
    id: String,
    url: String,
    name: Option<String>,
) -> Result<MediaEntry, String> {
    let dir = item_dir(&root, &id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let (bytes, extension) =
            crate::link_preview::fetch_public_image(&url, LOCAL_ONLY_BYTES as usize)?;
        let stem = name
            .as_deref()
            .map(|n| {
                n.rsplit_once('.')
                    .map(|(stem, _)| stem)
                    .unwrap_or(n)
                    .to_string()
            })
            .filter(|n| !n.trim().is_empty())
            .unwrap_or_else(|| "image".into());
        let (target, file, local_only) =
            media_target(&dir, &format!("{stem}.{extension}"), bytes.len() as u64);
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        write_atomic(&target, &bytes)?;
        Ok(MediaEntry {
            file,
            bytes: bytes.len() as u64,
            local_only,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn resources_remove_file(root: String, id: String, file: String) -> Result<(), String> {
    let dir = item_dir(&root, &id)?;
    let relative = file.replace('\\', "/");
    if relative
        .split('/')
        .any(|part| part.is_empty() || part == "." || part == "..")
        || relative.split('/').count() > 2
    {
        return Err("Not a file of this resource".into());
    }
    match fs::remove_file(dir.join(relative)) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

/// Plain text on the native clipboard, for the capture shortcut.
#[tauri::command]
pub fn clipboard_text() -> Result<String, String> {
    arboard::Clipboard::new()
        .and_then(|mut clipboard| clipboard.get_text())
        .map_err(|e| e.to_string())
}

// ---------------------------------------------------------------- git sync

#[derive(Debug, Serialize, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GitStatus {
    pub installed: bool,
    pub repo: bool,
    pub branch: Option<String>,
    pub remote: Option<String>,
    /// Commits not pushed yet.
    pub ahead: u32,
    /// Files changed since the last commit.
    pub changed: u32,
    pub last_commit: Option<String>,
}

fn git(root: &Path, args: &[&str]) -> Result<String, String> {
    let mut command = Command::new("git");
    crate::hide_window_console(&mut command);
    let output = command
        .arg("-C")
        .arg(root)
        .args(args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("PATH", crate::harness::cached_gui_search_path())
        .output()
        .map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                "Git is not installed.".to_string()
            } else {
                e.to_string()
            }
        })?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let out = String::from_utf8_lossy(&output.stdout).trim().to_string();
        return Err(if err.is_empty() { out } else { err });
    }
    Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
}

/// `## main...origin/main [ahead 2]` → ("main", 2).
pub fn parse_branch_line(line: &str) -> (Option<String>, u32) {
    let rest = line.trim_start_matches("## ").trim();
    let branch = rest
        .split("...")
        .next()
        .map(|b| {
            b.trim_start_matches("No commits yet on ")
                .trim()
                .to_string()
        })
        .filter(|b| !b.is_empty() && b != "HEAD (no branch)");
    let ahead = rest
        .split("ahead ")
        .nth(1)
        .and_then(|tail| tail.split([',', ']']).next())
        .and_then(|n| n.trim().parse().ok())
        .unwrap_or(0);
    (branch, ahead)
}

fn status_of(root: &Path) -> GitStatus {
    let mut status = GitStatus::default();
    match git(root, &["--version"]) {
        Ok(_) => status.installed = true,
        Err(_) => return status,
    }
    if !root.join(".git").exists() {
        return status;
    }
    status.repo = true;
    if let Ok(text) = git(root, &["status", "--porcelain", "--branch"]) {
        let mut lines = text.lines();
        if let Some(first) = lines.next() {
            let (branch, ahead) = parse_branch_line(first);
            status.branch = branch;
            status.ahead = ahead;
        }
        status.changed = lines.filter(|l| !l.trim().is_empty()).count() as u32;
    }
    status.remote = git(root, &["remote", "get-url", "origin"])
        .ok()
        .filter(|r| !r.is_empty());
    status.last_commit = git(root, &["log", "-1", "--format=%cI"])
        .ok()
        .filter(|r| !r.is_empty());
    status
}

#[tauri::command]
pub async fn resources_git_status(root: String) -> Result<GitStatus, String> {
    let root = root_path(&root)?;
    tauri::async_runtime::spawn_blocking(move || status_of(&root))
        .await
        .map_err(|e| e.to_string())
}

fn ensure_repo(root: &Path) -> Result<(), String> {
    ensure_root(root)?;
    if !root.join(".git").exists() {
        git(root, &["init", "-b", "main"]).or_else(|_| git(root, &["init"]))?;
    }
    // A commit needs a name; keep the owner's global one when there is one.
    if git(root, &["config", "user.email"]).is_err() {
        git(root, &["config", "user.email", "resources@hari.local"])?;
        git(root, &["config", "user.name", "Hari Resources"])?;
    }
    Ok(())
}

/// Sets `origin` (adding or replacing it); an empty url removes it.
#[tauri::command]
pub async fn resources_git_set_remote(root: String, url: String) -> Result<GitStatus, String> {
    let root = root_path(&root)?;
    tauri::async_runtime::spawn_blocking(move || {
        ensure_repo(&root)?;
        let url = url.trim();
        let has = git(&root, &["remote", "get-url", "origin"]).is_ok();
        match (url.is_empty(), has) {
            (true, true) => {
                git(&root, &["remote", "remove", "origin"])?;
            }
            (true, false) => {}
            (false, true) => {
                git(&root, &["remote", "set-url", "origin", url])?;
            }
            (false, false) => {
                git(&root, &["remote", "add", "origin", url])?;
            }
        }
        Ok(status_of(&root))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Commits everything changed; false when there was nothing to commit.
#[tauri::command]
pub async fn resources_git_commit(root: String, message: String) -> Result<bool, String> {
    let root = root_path(&root)?;
    tauri::async_runtime::spawn_blocking(move || {
        ensure_repo(&root)?;
        git(&root, &["add", "-A"])?;
        if git(&root, &["diff", "--cached", "--quiet"]).is_ok() {
            return Ok(false);
        }
        let message = if message.trim().is_empty() {
            "Update resources"
        } else {
            message.trim()
        };
        git(&root, &["commit", "-q", "-m", message])?;
        Ok(true)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Pushes the current branch to `origin`, setting upstream the first time.
#[tauri::command]
pub async fn resources_git_push(root: String) -> Result<GitStatus, String> {
    let root = root_path(&root)?;
    tauri::async_runtime::spawn_blocking(move || {
        let status = status_of(&root);
        if !status.repo {
            return Err("Resources is not a git repository yet.".to_string());
        }
        if status.remote.is_none() {
            return Err("Add a GitHub repository in Settings → Resources first.".to_string());
        }
        let branch = status.branch.unwrap_or_else(|| "main".into());
        git(&root, &["push", "-u", "origin", &branch]).map_err(|e| {
            if e.contains("Authentication") || e.contains("could not read Username") {
                "Git couldn't sign in. Sign in once with `git push` in a terminal, then try again."
                    .to_string()
            } else {
                e
            }
        })?;
        Ok(status_of(&root))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// `owner/name` of a GitHub remote, or None for another host.
pub fn github_repo(remote: &str) -> Option<String> {
    let rest = remote
        .trim()
        .strip_prefix("https://github.com/")
        .or_else(|| remote.trim().strip_prefix("git@github.com:"))
        .or_else(|| remote.trim().strip_prefix("ssh://git@github.com/"))?;
    let path = rest.trim_end_matches('/').trim_end_matches(".git");
    let mut parts = path.split('/');
    let (owner, name) = (parts.next()?, parts.next()?);
    if owner.is_empty() || name.is_empty() || parts.next().is_some() {
        return None;
    }
    Some(format!("{owner}/{name}"))
}

/// True when GitHub shows the repo without signing in, i.e. it is public.
/// None when unknown (another host, offline, rate limited).
#[tauri::command]
pub async fn resources_remote_is_public(remote: String) -> Result<Option<bool>, String> {
    let Some(repo) = github_repo(&remote) else {
        return Ok(None);
    };
    tauri::async_runtime::spawn_blocking(move || {
        let response = ureq::get(&format!("https://api.github.com/repos/{repo}"))
            .set("User-Agent", "Hari-Resources")
            .timeout(std::time::Duration::from_secs(8))
            .call();
        match response {
            Ok(r) if r.status() == 200 => Some(true),
            Err(ureq::Error::Status(404, _)) => Some(false),
            _ => None,
        }
    })
    .await
    .map_err(|e| e.to_string())
}

#[derive(Debug, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct RepoDetails {
    pub description: Option<String>,
    pub stars: Option<u64>,
    pub language: Option<String>,
}

/// A GitHub repository's description, stars and language (no sign-in; the
/// public API allows 60 lookups an hour, enough for saving links).
#[tauri::command]
pub async fn resources_github_repo(repo: String) -> Result<RepoDetails, String> {
    let valid = repo.split('/').count() == 2
        && repo
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | '/'));
    if !valid {
        return Err("Not a GitHub repository".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let body = ureq::get(&format!("https://api.github.com/repos/{repo}"))
            .set("User-Agent", "Hari-Resources")
            .set("Accept", "application/vnd.github+json")
            .timeout(std::time::Duration::from_secs(8))
            .call()
            .map_err(|e| e.to_string())?
            .into_string()
            .map_err(|e| e.to_string())?;
        let value: Value = serde_json::from_str(&body).map_err(|e| e.to_string())?;
        Ok(RepoDetails {
            description: value
                .get("description")
                .and_then(Value::as_str)
                .map(str::to_string),
            stars: value.get("stargazers_count").and_then(Value::as_u64),
            language: value
                .get("language")
                .and_then(Value::as_str)
                .map(str::to_string),
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

// ---------------------------------------------------- capture shortcut

/// Copy, then Ctrl+Alt+L: the global chord that saves the clipboard (L-530).
/// Ctrl+Alt+H belongs to the Share bar (L-320), so the library takes Ctrl+Alt+L.
/// The global-shortcut plugin is built for Windows and macOS only.
#[cfg(any(target_os = "macos", target_os = "windows"))]
pub mod capture {
    use std::sync::Mutex;
    use tauri::{AppHandle, Emitter, Manager};
    use tauri_plugin_global_shortcut::{GlobalShortcutExt, Modifiers, Shortcut};

    pub const CAPTURE_EVENT: &str = "resources://capture";
    const DEFAULT_CAPTURE_SHORTCUT: &str = "Ctrl+Alt+L";

    #[derive(Default)]
    pub struct CaptureState {
        shortcut: Mutex<Option<Shortcut>>,
    }

    /// Whether `shortcut` is the capture chord (checked by the shared handler).
    pub fn owns(app: &AppHandle, shortcut: &Shortcut) -> bool {
        app.try_state::<CaptureState>()
            .and_then(|state| {
                state
                    .shortcut
                    .lock()
                    .ok()
                    .map(|current| current.as_ref() == Some(shortcut))
            })
            .unwrap_or(false)
    }

    /// Tells the workspace windows to save what the clipboard holds.
    pub fn capture(app: &AppHandle) {
        let _ = app.emit(CAPTURE_EVENT, ());
    }

    fn parse_capture_shortcut(text: &str) -> Result<Shortcut, String> {
        let shortcut: Shortcut = text
            .parse()
            .map_err(|_| format!("Not a shortcut: {text}"))?;
        if !shortcut
            .mods
            .intersects(Modifiers::SUPER | Modifiers::CONTROL | Modifiers::ALT)
        {
            return Err("Use Ctrl, Win or Alt with another key.".into());
        }
        Ok(shortcut)
    }

    /// The owner's setting, reported by workspace windows on boot. Idempotent;
    /// a chord another app holds is refused and the old one stays.
    #[tauri::command]
    pub fn resources_capture_set_enabled(
        app: AppHandle,
        enabled: bool,
        shortcut: Option<String>,
    ) -> Result<(), String> {
        let next = parse_capture_shortcut(shortcut.as_deref().unwrap_or(DEFAULT_CAPTURE_SHORTCUT))?;
        if app.try_state::<CaptureState>().is_none() {
            app.manage(CaptureState::default());
        }
        let state = app.state::<CaptureState>();
        let shortcuts = app.global_shortcut();
        let mut current = state.shortcut.lock().map_err(|e| e.to_string())?;
        if enabled {
            if *current == Some(next) {
                return Ok(());
            }
            shortcuts
                .register(next)
                .map_err(|_| "Shortcut taken: another app or Hari already uses it.".to_string())?;
            if let Some(previous) = current.take() {
                let _ = shortcuts.unregister(previous);
            }
            *current = Some(next);
        } else if let Some(previous) = current.take() {
            shortcuts.unregister(previous).map_err(|e| e.to_string())?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_root(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("hari-resources-{name}-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn ids_are_folder_safe() {
        assert!(valid_id("abc123-def"));
        assert!(!valid_id("short"));
        assert!(!valid_id("../escape"));
        assert!(!valid_id("UPPER-case1"));
        assert!(!valid_id(&"a".repeat(65)));
    }

    #[test]
    fn file_names_are_cleaned() {
        assert_eq!(safe_file_name("C:\\x\\shot:1?.png"), "shot-1-.png");
        assert_eq!(safe_file_name("../../etc/passwd"), "passwd");
        assert_eq!(safe_file_name("..."), "file");
        let long = format!("{}.mp4", "a".repeat(200));
        let cleaned = safe_file_name(&long);
        assert_eq!(cleaned.chars().count(), 120);
        assert!(cleaned.ends_with(".mp4"));
    }

    #[test]
    fn names_do_not_collide() {
        let dir = temp_root("unique");
        fs::write(dir.join("a.png"), b"x").unwrap();
        fs::write(dir.join("a-2.png"), b"x").unwrap();
        assert_eq!(unique_name(&dir, "a.png"), "a-3.png");
        assert_eq!(unique_name(&dir, "b.png"), "b.png");
    }

    #[test]
    fn big_media_stays_local() {
        let dir = temp_root("media");
        let (_, file, local) = media_target(&dir, "clip.mp4", LOCAL_ONLY_BYTES + 1);
        assert_eq!((file.as_str(), local), ("local/clip.mp4", true));
        let (_, file, local) = media_target(&dir, "shot.png", 10);
        assert_eq!((file.as_str(), local), ("shot.png", false));
    }

    #[test]
    fn items_round_trip_and_trash() {
        let root = temp_root("items");
        ensure_root(&root).unwrap();
        assert!(fs::read_to_string(root.join(".gitignore"))
            .unwrap()
            .contains("items/*/local/"));
        let item = serde_json::json!({ "id": "item-0001", "title": "Hello" });
        write_item(&root, &item, "Some notes").unwrap();
        // A folder whose json names another id is skipped.
        fs::create_dir_all(root.join(ITEMS).join("item-0002")).unwrap();
        fs::write(
            root.join(ITEMS).join("item-0002").join(ITEM_FILE),
            r#"{"id":"other-id"}"#,
        )
        .unwrap();
        let items = list_items(&root);
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].notes, "Some notes");
        write_item(&root, &item, "  ").unwrap();
        assert!(!root.join(ITEMS).join("item-0001").join(NOTES_FILE).exists());
        trash_item(&root, "item-0001").unwrap();
        assert!(list_items(&root).is_empty());
        assert_eq!(fs::read_dir(root.join(TRASH)).unwrap().count(), 1);
        assert!(write_item(&root, &serde_json::json!({ "id": "../x" }), "").is_err());
    }

    #[test]
    fn branch_lines_parse() {
        assert_eq!(
            parse_branch_line("## main...origin/main [ahead 2]"),
            (Some("main".into()), 2)
        );
        assert_eq!(parse_branch_line("## main"), (Some("main".into()), 0));
        assert_eq!(
            parse_branch_line("## No commits yet on main"),
            (Some("main".into()), 0)
        );
        assert_eq!(
            parse_branch_line("## main...origin/main [ahead 3, behind 1]"),
            (Some("main".into()), 3)
        );
    }

    #[test]
    fn github_remotes_parse() {
        assert_eq!(
            github_repo("https://github.com/imnakul/res.git").as_deref(),
            Some("imnakul/res")
        );
        assert_eq!(
            github_repo("git@github.com:imnakul/res.git").as_deref(),
            Some("imnakul/res")
        );
        assert_eq!(github_repo("https://gitlab.com/a/b"), None);
        assert_eq!(github_repo("https://github.com/a/b/c"), None);
    }
}
