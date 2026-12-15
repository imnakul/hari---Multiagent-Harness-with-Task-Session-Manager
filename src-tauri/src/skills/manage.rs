//! Fork (L-474): real on/off for skills, one home folder, sync and duplicates.
//!
//! - Off moves the skill folder to `~/.monocode/disabled-skills/<source>/<scope>/<name>/`
//!   (T1) and records where it came from in `index.json`. On moves it back.
//! - `~/.agents/skills` is the home. `skills_sync` copies home skills to the
//!   folders of providers that do not read it (T2: folder copies with a hash
//!   manifest, never symlinks). It never overwrites a file edited elsewhere (I2).
//! - Keep one: the losing folder moves to `~/.monocode/skill-backups/<date>/` (I1).
//! - Plugin skills and `~/.claude/skills/synced/**` are never moved, synced,
//!   merged or edited (I6): the path guard only accepts `<root>/<name>/SKILL.md`
//!   under the known skill roots.
use std::collections::{BTreeMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Condvar, Mutex};

use serde::Serialize;
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager};

use super::{parse_frontmatter, read_prefix, scan_root, skill_md_path, utf8_prefix};
use crate::dirs_home;
use crate::fs::expand_home;

const MAX_FRONTMATTER_BYTES: usize = 16 * 1024;

/// Skill roots relative to a home or project folder, with their source label.
const ROOTS: &[(&str, &str)] = &[
    (".agents/skills", "agents"),
    (".claude/skills", "claude"),
    (".cursor/skills", "cursor"),
    (".codex/skills", "codex"),
    (".opencode/skills", "opencode"),
    (".pi/skills", "pi"),
    (".omp/skills", "omp"),
    (".fx/skills", "fx"),
    (".grok/skills", "grok"),
    (".hermes/skills", "hermes"),
    (".devin/skills", "devin"),
];

/// Roots that exist only under the home folder.
const USER_ONLY_ROOTS: &[(&str, &str)] = &[
    (".pi/agent/skills", "pi"),
    // Fork (L-520): OpenCode's real user root. `.opencode/skills` above is
    // the project-style spelling and does not exist under the home folder.
    (".config/opencode/skills", "opencode"),
    (".omp/agent/skills", "omp"),
    (".gemini/antigravity/skills", "antigravity"),
    (".config/devin/skills", "devin"),
];

/// Home-relative provider folders MonoCode copies home skills into (7.1).
/// Claude reads only `~/.claude/skills`; OpenCode reads
/// `~/.config/opencode/skills`.
///
/// Not targets, because their binaries already read `~/.agents/skills` and a
/// second copy would make them list every skill twice: Codex (both
/// `~/.codex/skills` and the per-account `CODEX_HOME`) and Antigravity, whose
/// own docs list `~/.agents/skills` as a global root for the App and the CLI
/// (`~/.gemini/antigravity/skills` is its legacy IDE folder, adopted from
/// below). Grok could not be verified, so it is not enabled either.
const SYNC_TARGETS: &[&str] = &[".claude/skills", ".config/opencode/skills"];

/// Fork (L-520): every folder sync writes into, as an absolute path. `extra`
/// carries the provider-account folders MonoCode runs Claude in, which live
/// under the app's data directory rather than the home folder.
fn sync_target_roots(home: &Path, extra: &[PathBuf]) -> Vec<PathBuf> {
    let mut roots: Vec<PathBuf> = SYNC_TARGETS
        .iter()
        .map(|relative| home.join(relative))
        .collect();
    roots.extend(extra.iter().cloned());
    roots
}

/// Provider folders whose user skills the one-time adopt copies into home.
const ADOPT_SOURCES: &[&str] = &[
    ".claude/skills",
    ".codex/skills",
    ".cursor/skills",
    ".opencode/skills",
    ".config/opencode/skills",
    ".gemini/antigravity/skills",
    ".grok/skills",
    ".hermes/skills",
];

fn home_dir() -> Result<PathBuf, String> {
    dirs_home()
        .map(PathBuf::from)
        .ok_or_else(|| "Home directory not found".to_owned())
}

fn monocode_dir(home: &Path) -> PathBuf {
    home.join(".monocode")
}

fn disabled_root(home: &Path) -> PathBuf {
    monocode_dir(home).join("disabled-skills")
}

fn index_file(home: &Path) -> PathBuf {
    disabled_root(home).join("index.json")
}

fn backups_root(home: &Path) -> PathBuf {
    monocode_dir(home).join("skill-backups")
}

fn manifest_file(home: &Path) -> PathBuf {
    monocode_dir(home).join("skills-sync.json")
}

fn steps_file(home: &Path) -> PathBuf {
    monocode_dir(home).join("skill-steps.json")
}

/// Fork (L-521): types and icons replaced the seven work steps.
fn types_file(home: &Path) -> PathBuf {
    monocode_dir(home).join("skill-types.json")
}

/// Forward slashes and, on Windows, lower case: one spelling per folder.
fn norm(path: &Path) -> String {
    let text = path.to_string_lossy().replace('\\', "/");
    let text = text.strip_prefix("//?/").unwrap_or(&text);
    let mut text = text.trim_end_matches('/').to_owned();
    while text.contains("//") {
        text = text.replace("//", "/");
    }
    if cfg!(windows) {
        text.to_lowercase()
    } else {
        text
    }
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

fn read_json_object(path: &Path) -> Map<String, Value> {
    std::fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str::<Value>(&text).ok())
        .and_then(|value| match value {
            Value::Object(map) => Some(map),
            _ => None,
        })
        .unwrap_or_default()
}

fn write_json(path: &Path, value: &Value) -> Result<(), String> {
    let text = serde_json::to_string_pretty(value).map_err(|error| error.to_string())?;
    atomic_write(path, &text)
}

// ---------------------------------------------------------------- hashing

fn sha_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    hasher
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

fn collect_files(dir: &Path, base: &Path, out: &mut Vec<(String, PathBuf)>) -> Result<(), String> {
    let reader = std::fs::read_dir(dir).map_err(|error| error.to_string())?;
    for entry in reader.flatten() {
        let path = entry.path();
        let kind = entry.file_type().map_err(|error| error.to_string())?;
        if kind.is_symlink() {
            continue;
        }
        if kind.is_dir() {
            collect_files(&path, base, out)?;
        } else if kind.is_file() {
            let relative = path
                .strip_prefix(base)
                .map_err(|error| error.to_string())?
                .to_string_lossy()
                .replace('\\', "/");
            out.push((relative, path));
        }
    }
    Ok(())
}

/// sha256 over the sorted relative paths and file bytes of one skill folder.
pub(crate) fn folder_hash(dir: &Path) -> Result<String, String> {
    let mut files = Vec::new();
    collect_files(dir, dir, &mut files)?;
    files.sort_by(|a, b| a.0.cmp(&b.0));
    let mut hasher = Sha256::new();
    for (relative, path) in files {
        hasher.update(relative.as_bytes());
        hasher.update([0u8]);
        let bytes = std::fs::read(&path).map_err(|error| error.to_string())?;
        hasher.update((bytes.len() as u64).to_le_bytes());
        hasher.update(&bytes);
    }
    Ok(hasher
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect())
}

fn copy_dir(from: &Path, to: &Path) -> Result<(), String> {
    std::fs::create_dir_all(to).map_err(|error| error.to_string())?;
    let reader = std::fs::read_dir(from).map_err(|error| error.to_string())?;
    for entry in reader.flatten() {
        let source = entry.path();
        let target = to.join(entry.file_name());
        let kind = entry.file_type().map_err(|error| error.to_string())?;
        if kind.is_symlink() {
            continue;
        }
        if kind.is_dir() {
            copy_dir(&source, &target)?;
        } else if kind.is_file() {
            std::fs::copy(&source, &target).map_err(|error| error.to_string())?;
        }
    }
    Ok(())
}

/// Moves a folder. A rename fails across drives (project on E:, home on C:), so
/// fall back to copy, verify the hashes match, then remove the original.
/// `EXDEV` on Unix, `ERROR_NOT_SAME_DEVICE` on Windows.
fn is_cross_device(error: &std::io::Error) -> bool {
    let code = error.raw_os_error();
    if cfg!(windows) {
        code == Some(17)
    } else {
        code == Some(18)
    }
}

fn move_dir(from: &Path, to: &Path) -> Result<(), String> {
    if let Some(parent) = to.parent() {
        std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    match std::fs::rename(from, to) {
        Ok(()) => return Ok(()),
        // Only a move to another drive falls back to copy + delete. Any other
        // failure (a locked folder on Windows) leaves everything where it was.
        Err(error) if is_cross_device(&error) => {}
        Err(error) => return Err(error.to_string()),
    }
    let before = folder_hash(from)?;
    if let Err(error) = copy_dir(from, to) {
        let _ = std::fs::remove_dir_all(to);
        return Err(error);
    }
    if folder_hash(to)? != before {
        let _ = std::fs::remove_dir_all(to);
        return Err("The copy did not match the original; nothing was moved".to_owned());
    }
    std::fs::remove_dir_all(from).map_err(|error| error.to_string())
}

/// Copies a folder next to its destination first, so a failure never leaves a
/// half-written skill at the real path.
fn copy_dir_replacing(from: &Path, to: &Path) -> Result<(), String> {
    let parent = to.parent().ok_or_else(|| "No parent folder".to_owned())?;
    std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    let staging = parent.join(format!(".monocode-sync-{}", uuid::Uuid::new_v4()));
    if let Err(error) = copy_dir(from, &staging) {
        let _ = std::fs::remove_dir_all(&staging);
        return Err(error);
    }
    if to.exists() {
        std::fs::remove_dir_all(to).map_err(|error| {
            let _ = std::fs::remove_dir_all(&staging);
            error.to_string()
        })?;
    }
    std::fs::rename(&staging, to).map_err(|error| {
        let _ = std::fs::remove_dir_all(&staging);
        error.to_string()
    })
}

// ---------------------------------------------------------------- guard

struct GuardedSkill {
    dir: PathBuf,
    folder: String,
    source: &'static str,
    scope: &'static str,
}

fn is_skill_file(path: &Path) -> bool {
    matches!(
        path.file_name().and_then(|name| name.to_str()),
        Some("SKILL.md") | Some("skill.md")
    )
}

/// Accepts only `<known skills root>/<folder>/SKILL.md`. Rejects plugin skills,
/// the synced folder, symlinked folders and anything outside the roots.
fn guard_skill(path: &str, home: &Path) -> Result<GuardedSkill, String> {
    guard_location(path, home, true)
}

/// `must_exist` is false when checking where a turned-off skill will return to.
fn guard_location(path: &str, home: &Path, must_exist: bool) -> Result<GuardedSkill, String> {
    let file = expand_home(path);
    if !is_skill_file(&file) {
        return Err("Not a skill file".to_owned());
    }
    let dir = file
        .parent()
        .ok_or_else(|| "Not a skill file".to_owned())?
        .to_path_buf();
    let root = dir
        .parent()
        .ok_or_else(|| "Not inside a skills folder".to_owned())?;
    let folder = dir
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| "Not a skill folder".to_owned())?
        .to_owned();
    if folder.starts_with('.') {
        return Err("Not a skill folder".to_owned());
    }
    let root_text = norm(root);
    let home_text = norm(home);
    let matched = ROOTS
        .iter()
        .chain(USER_ONLY_ROOTS.iter())
        .find(|(relative, _)| root_text.ends_with(&format!("/{relative}")));
    let Some((relative, source)) = matched else {
        return Err("That skill is managed by a provider or plugin and cannot be moved".to_owned());
    };
    let user = root_text == format!("{home_text}/{relative}");
    if !user && USER_ONLY_ROOTS.iter().any(|(r, _)| r == relative) {
        return Err("That skill is managed by a provider or plugin and cannot be moved".to_owned());
    }
    if must_exist {
        let metadata = std::fs::symlink_metadata(&dir).map_err(|error| error.to_string())?;
        if metadata.file_type().is_symlink() || !metadata.is_dir() {
            return Err("That skill folder is a link and cannot be moved".to_owned());
        }
    }
    Ok(GuardedSkill {
        dir,
        folder,
        source,
        scope: if user { "user" } else { "project" },
    })
}

// ---------------------------------------------------------------- off / on

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DisabledSkill {
    pub name: String,
    pub description: String,
    /// The SKILL.md inside the disabled folder.
    pub path: String,
    pub original_path: String,
    pub source: String,
    pub scope: String,
}

fn read_index(home: &Path) -> Vec<Value> {
    read_json_object(&index_file(home))
        .get("entries")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default()
}

fn write_index(home: &Path, entries: Vec<Value>) -> Result<(), String> {
    write_json(&index_file(home), &json!({ "entries": entries }))
}

fn entry_str<'a>(entry: &'a Value, key: &str) -> &'a str {
    entry.get(key).and_then(Value::as_str).unwrap_or("")
}

fn file_name_in(dir: &Path) -> String {
    skill_md_path(dir)
        .and_then(|path| {
            path.file_name()
                .map(|name| name.to_string_lossy().into_owned())
        })
        .unwrap_or_else(|| "SKILL.md".to_owned())
}

fn path_text(path: &Path) -> String {
    crate::fs::path_to_js(path)
}

/// Turns a skill off (moves it away, returns the new SKILL.md path) or on
/// (moves it back, returns the original SKILL.md path).
pub(crate) fn set_enabled_in(home: &Path, path: &str, enabled: bool) -> Result<String, String> {
    let _index = INDEX_LOCK.lock().unwrap_or_else(|error| error.into_inner());
    if enabled {
        enable(home, path)
    } else {
        disable(home, path)
    }
}

/// Every read-modify-write of `index.json` holds this, so two moves at once
/// never drop each other's entry.
static INDEX_LOCK: Mutex<()> = Mutex::new(());

/// Turns every movable copy of a skill off, or every turned-off copy back on
/// (AC-15: providers load any copy they find, so off must cover them all).
/// Off is all or nothing: if one move fails, the ones already moved go back.
pub(crate) fn set_enabled_everywhere_in(
    project: &Path,
    home: &Path,
    name: &str,
    enabled: bool,
) -> Result<Vec<String>, String> {
    let _index = INDEX_LOCK.lock().unwrap_or_else(|error| error.into_inner());
    if enabled {
        let paths: Vec<String> = disabled_list_in(home)
            .into_iter()
            .filter(|skill| skill.name == name)
            .map(|skill| skill.path)
            .collect();
        if paths.is_empty() {
            return Err(format!("{name} is not turned off"));
        }
        let mut restored = Vec::new();
        let mut errors = Vec::new();
        for path in paths {
            match enable(home, &path) {
                Ok(next) => restored.push(next),
                Err(error) => errors.push(error),
            }
        }
        return if errors.is_empty() {
            Ok(restored)
        } else {
            Err(errors.join("; "))
        };
    }
    let copies: Vec<String> = list_skill_copies_from(project, Some(home))
        .into_iter()
        .filter(|copy| copy.name == name && guard_skill(&copy.path, home).is_ok())
        .map(|copy| copy.path)
        .collect();
    if copies.is_empty() {
        return Err(format!("{name} has no copy MonoCode can turn off"));
    }
    let mut moved = Vec::new();
    for path in copies {
        match disable(home, &path) {
            Ok(next) => moved.push(next),
            Err(error) => {
                for done in moved.iter().rev() {
                    let _ = enable(home, done);
                }
                return Err(error);
            }
        }
    }
    Ok(moved)
}

fn disable(home: &Path, path: &str) -> Result<String, String> {
    let skill = guard_skill(path, home)?;
    let target = disabled_root(home)
        .join(skill.source)
        .join(skill.scope)
        .join(&skill.folder);
    if target.exists() {
        return Err(format!(
            "A skill named {} is already turned off",
            skill.folder
        ));
    }
    let original = skill.dir.join(file_name_in(&skill.dir));
    move_dir(&skill.dir, &target)?;
    let mut entries = read_index(home);
    entries.push(json!({
        "path": path_text(&target.join(file_name_in(&target))),
        "originalPath": path_text(&original),
        "source": skill.source,
        "scope": skill.scope,
    }));
    if let Err(error) = write_index(home, entries) {
        let _ = move_dir(&target, &skill.dir);
        return Err(error);
    }
    Ok(path_text(&target.join(file_name_in(&target))))
}

fn enable(home: &Path, path: &str) -> Result<String, String> {
    let file = expand_home(path);
    let dir = file
        .parent()
        .ok_or_else(|| "Not a skill file".to_owned())?
        .to_path_buf();
    let root = disabled_root(home);
    let inside = norm(&dir).starts_with(&format!("{}/", norm(&root)));
    if !is_skill_file(&file) || !inside || norm(&dir) == norm(&root) {
        return Err("That skill is not one MonoCode turned off".to_owned());
    }
    let mut entries = read_index(home);
    let position = entries
        .iter()
        .position(|entry| norm(&expand_home(entry_str(entry, "path"))) == norm(&file))
        .ok_or_else(|| "That skill is not one MonoCode turned off".to_owned())?;
    let original_file = expand_home(entry_str(&entries[position], "originalPath"));
    let original_dir = original_file
        .parent()
        .ok_or_else(|| "The original folder is unknown".to_owned())?
        .to_path_buf();
    let folder = original_dir
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default();
    // The original place must still be a known skills root, never a path
    // someone planted in the index.
    guard_location(&path_text(&original_file), home, false)?;
    if original_dir.exists() {
        return Err(format!("A skill named {folder} is already there"));
    }
    move_dir(&dir, &original_dir)?;
    entries.remove(position);
    write_index(home, entries)?;
    Ok(path_text(&original_dir.join(file_name_in(&original_dir))))
}

pub(crate) fn disabled_list_in(home: &Path) -> Vec<DisabledSkill> {
    read_index(home)
        .iter()
        .filter_map(|entry| {
            let path = entry_str(entry, "path");
            let file = expand_home(path);
            let dir = file.parent()?;
            let skill_md = skill_md_path(dir)?;
            let bytes = read_prefix(&skill_md, MAX_FRONTMATTER_BYTES).ok()?;
            let text = utf8_prefix(bytes)?;
            let folder = dir.file_name()?.to_string_lossy().into_owned();
            let (name, description) = parse_frontmatter(&text, &folder);
            Some(DisabledSkill {
                name,
                description,
                path: path_text(&skill_md),
                original_path: entry_str(entry, "originalPath").to_owned(),
                source: entry_str(entry, "source").to_owned(),
                scope: entry_str(entry, "scope").to_owned(),
            })
        })
        .collect()
}

#[tauri::command(async)]
pub fn skill_set_enabled(path: String, enabled: bool) -> Result<String, String> {
    set_enabled_in(&home_dir()?, &path, enabled)
}

#[tauri::command(async)]
pub fn skill_set_enabled_everywhere(
    cwd: String,
    name: String,
    enabled: bool,
) -> Result<Vec<String>, String> {
    set_enabled_everywhere_in(&expand_home(&cwd), &home_dir()?, &name, enabled)
}

#[tauri::command(async)]
pub fn skills_disabled_list() -> Result<Vec<DisabledSkill>, String> {
    Ok(disabled_list_in(&home_dir()?))
}

// ---------------------------------------------------------------- copies

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SkillCopy {
    pub name: String,
    pub description: String,
    pub path: String,
    pub scope: String,
    pub source: String,
    /// sha256 of the SKILL.md bytes.
    pub hash: String,
}

fn all_roots(project: &Path, home: Option<&Path>) -> Vec<(PathBuf, &'static str, &'static str)> {
    let mut roots = Vec::new();
    for (relative, source) in ROOTS {
        roots.push((project.join(relative), "project", *source));
        if let Some(home) = home {
            roots.push((home.join(relative), "user", *source));
        }
    }
    if let Some(home) = home {
        for (relative, source) in USER_ONLY_ROOTS {
            roots.push((home.join(relative), "user", *source));
        }
    }
    roots
}

/// Every copy of every skill, with no name dedupe. Plugin skills and the
/// synced folder are not scanned.
pub(crate) fn list_skill_copies_from(project: &Path, home: Option<&Path>) -> Vec<SkillCopy> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for (root, scope, source) in all_roots(project, home) {
        let key = std::fs::canonicalize(&root).unwrap_or_else(|_| root.clone());
        if !seen.insert(key) {
            continue;
        }
        for skill in scan_root(&root, scope, source) {
            let hash = std::fs::read(&skill.path)
                .map(|bytes| sha_hex(&bytes))
                .unwrap_or_default();
            out.push(SkillCopy {
                name: skill.name,
                description: skill.description,
                path: skill.path,
                scope: skill.scope,
                source: skill.source,
                hash,
            });
        }
    }
    out
}

#[tauri::command(async)]
pub fn list_skill_copies(cwd: String) -> Result<Vec<SkillCopy>, String> {
    let home = dirs_home().map(PathBuf::from);
    Ok(list_skill_copies_from(&expand_home(&cwd), home.as_deref()))
}

// ---------------------------------------------------------------- sync

#[derive(Serialize, Clone, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SyncReport {
    /// Always true for a finished run (kept for older callers).
    pub ran: bool,
    /// Skills copied into the home folder by adopt.
    pub adopted: Vec<String>,
    /// Skills copied or refreshed in a provider folder (only when a link could not be made).
    pub copied: Vec<String>,
    /// Fork: provider folders that now link to the home copy, new or replacing an old copy.
    pub linked: Vec<String>,
    /// Fork: links in a provider folder whose home skill is gone (deleted or turned off).
    pub removed_links: Vec<String>,
    /// Targets left alone because they were edited outside MonoCode.
    pub edited_outside: Vec<String>,
    /// Names with differing copies that adopt could not choose between.
    pub conflicts: Vec<String>,
}

fn read_manifest(home: &Path) -> BTreeMap<String, String> {
    read_json_object(&manifest_file(home))
        .get("targets")
        .and_then(Value::as_object)
        .map(|map| {
            map.iter()
                .filter_map(|(key, value)| Some((key.clone(), value.as_str()?.to_owned())))
                .collect()
        })
        .unwrap_or_default()
}

fn write_manifest(home: &Path, targets: &BTreeMap<String, String>) -> Result<(), String> {
    write_json(&manifest_file(home), &json!({ "targets": targets }))
}

fn skill_folders(root: &Path) -> Vec<(String, PathBuf)> {
    let Ok(reader) = std::fs::read_dir(root) else {
        return Vec::new();
    };
    let mut out: Vec<(String, PathBuf)> = reader
        .flatten()
        .filter_map(|entry| {
            let dir = entry.path();
            let kind = entry.file_type().ok()?;
            let folder = dir.file_name()?.to_str()?.to_owned();
            if kind.is_symlink() || !kind.is_dir() || folder.starts_with('.') || folder == "synced"
            {
                return None;
            }
            skill_md_path(&dir)?;
            Some((folder, dir))
        })
        .collect();
    out.sort_by(|a, b| a.0.cmp(&b.0));
    out
}

/// Fork (L-520): `extra` is read before anything is pushed out, so a skill
/// that exists only in a MonoCode provider-account folder reaches home instead
/// of being overwritten by the push.
fn adopt_into_home(home: &Path, extra: &[PathBuf], report: &mut SyncReport) -> Result<(), String> {
    let home_root = home.join(".agents/skills");
    let mut groups: BTreeMap<String, Vec<(PathBuf, String)>> = BTreeMap::new();
    let sources: Vec<PathBuf> = ADOPT_SOURCES
        .iter()
        .map(|relative| home.join(relative))
        .chain(extra.iter().cloned())
        .collect();
    for root in &sources {
        for (folder, dir) in skill_folders(root) {
            let hash = folder_hash(&dir)?;
            groups.entry(folder).or_default().push((dir, hash));
        }
    }
    for (folder, copies) in groups {
        if home_root.join(&folder).exists() {
            continue;
        }
        let first = &copies[0].1;
        if copies.iter().any(|(_, hash)| hash != first) {
            report.conflicts.push(folder);
            continue;
        }
        copy_dir_replacing(&copies[0].0, &home_root.join(&folder))?;
        report.adopted.push(folder);
    }
    Ok(())
}

/// Fork: a folder link. A junction on Windows (no Administrator rights or
/// Developer Mode needed), a symlink elsewhere.
fn link_dir(source: &Path, link: &Path) -> std::io::Result<()> {
    #[cfg(windows)]
    {
        junction::create(source, link)
    }
    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(source, link)
    }
}

pub(crate) fn is_link(path: &Path) -> bool {
    std::fs::symlink_metadata(path).is_ok_and(|meta| meta.file_type().is_symlink())
}

/// Removes the link only, never what it points to.
fn remove_link(path: &Path) -> std::io::Result<()> {
    #[cfg(windows)]
    {
        std::fs::remove_dir(path)
    }
    #[cfg(unix)]
    {
        std::fs::remove_file(path)
    }
}

/// Compares where they really are: a junction's stored text can be spelled
/// differently from the folder it points to.
fn same_place(a: &Path, b: &Path) -> bool {
    match (std::fs::canonicalize(a), std::fs::canonicalize(b)) {
        (Ok(a), Ok(b)) => a == b,
        _ => false,
    }
}

/// Swaps an old copy for a link. The copy is moved aside first, so a link
/// that cannot be made puts it back untouched. False when no link was made.
fn replace_with_link(source: &Path, target: &Path) -> Result<bool, String> {
    let parent = target
        .parent()
        .ok_or_else(|| "No parent folder".to_owned())?;
    let aside = parent.join(format!(".monocode-link-{}", uuid::Uuid::new_v4()));
    std::fs::rename(target, &aside).map_err(|error| error.to_string())?;
    match link_dir(source, target) {
        Ok(()) => {
            let _ = std::fs::remove_dir_all(&aside);
            Ok(true)
        }
        Err(_) => {
            std::fs::rename(&aside, target).map_err(|error| error.to_string())?;
            Ok(false)
        }
    }
}

/// Fork (L-474): one real copy lives in `~/.agents/skills`; each provider
/// folder gets a link to it, so an edit in one place is seen everywhere.
/// Old copies that match home (or that MonoCode wrote) become links; copies
/// edited elsewhere stay and are reported. Copying is the fallback when a
/// link cannot be made.
/// `only` limits the push to one library skill (L-524: the per-skill Sync
/// button). None pushes every skill in the library.
fn sync_to_targets(
    home: &Path,
    targets: &[PathBuf],
    only: Option<&str>,
    report: &mut SyncReport,
) -> Result<(), String> {
    let mut manifest = read_manifest(home);
    let home_root = home.join(".agents/skills");
    // A provider copy the user turned off must not come back through sync.
    let off: HashSet<String> = read_index(home)
        .iter()
        .filter_map(|entry| {
            expand_home(entry_str(entry, "originalPath"))
                .parent()
                .map(norm)
        })
        .collect();
    for (folder, dir) in skill_folders(&home_root) {
        if only.is_some_and(|name| name != folder) {
            continue;
        }
        for root in targets {
            let target = root.join(&folder);
            let key = norm(&target);
            if off.contains(&key) {
                continue;
            }
            if is_link(&target) {
                if same_place(&target, &dir) {
                    manifest.remove(&key);
                    continue;
                }
                if std::fs::metadata(&target).is_ok() {
                    // A link the user pointed somewhere else: theirs to keep.
                    continue;
                }
                // Points nowhere: make it again below.
                remove_link(&target).map_err(|error| error.to_string())?;
            }
            if std::fs::symlink_metadata(&target).is_err() {
                if let Some(parent) = target.parent() {
                    std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
                }
                if link_dir(&dir, &target).is_ok() {
                    manifest.remove(&key);
                    report.linked.push(folder.clone());
                } else {
                    copy_dir_replacing(&dir, &target)?;
                    manifest.insert(key, folder_hash(&dir)?);
                    report.copied.push(folder.clone());
                }
                continue;
            }
            let home_hash = folder_hash(&dir)?;
            let current = folder_hash(&target)?;
            // Same as home, or still what MonoCode wrote last time.
            if current == home_hash || manifest.get(&key) == Some(&current) {
                if replace_with_link(&dir, &target)? {
                    manifest.remove(&key);
                    report.linked.push(folder.clone());
                } else if current != home_hash {
                    copy_dir_replacing(&dir, &target)?;
                    manifest.insert(key, home_hash);
                    report.copied.push(folder.clone());
                } else {
                    manifest.insert(key, home_hash);
                }
            } else {
                report.edited_outside.push(folder.clone());
            }
        }
    }
    // Links MonoCode made whose home skill is gone (deleted, or turned off and
    // moved away). Links into anywhere else are the user's own.
    let home_prefix = format!("{}/", norm(&home_root));
    for root in targets {
        let Ok(reader) = std::fs::read_dir(root) else {
            continue;
        };
        for entry in reader.flatten() {
            let path = entry.path();
            if !is_link(&path) || std::fs::metadata(&path).is_ok() {
                continue;
            }
            if only.is_some_and(|name| path.file_name().is_none_or(|f| f != name)) {
                continue;
            }
            let into_home = std::fs::read_link(&path)
                .is_ok_and(|points_to| norm(&points_to).starts_with(&home_prefix));
            if into_home && remove_link(&path).is_ok() {
                manifest.remove(&norm(&path));
                report
                    .removed_links
                    .push(entry.file_name().to_string_lossy().into_owned());
            }
        }
    }
    write_manifest(home, &manifest)
}

/// Fork (L-524): `push` is what the Sync button does — copy the library out to
/// every provider. Taking skills in (`adopt`) still runs on its own, because it
/// only fills gaps in the library and can never undo a provider switch.
pub(crate) fn sync_in_with(
    home: &Path,
    adopt: bool,
    push: bool,
    extra: &[PathBuf],
) -> Result<SyncReport, String> {
    let mut report = SyncReport {
        ran: true,
        ..SyncReport::default()
    };
    // Adopt runs first so a skill that lives only in a provider folder reaches
    // home before the push outward could replace it (L-520 ordering contract).
    if adopt {
        adopt_into_home(home, extra, &mut report)?;
    }
    if push {
        sync_to_targets(home, &sync_target_roots(home, extra), None, &mut report)?;
    }
    // Fork (L-520): with several targets a skill is linked once per target.
    // The report names skills, not writes, so the page can count them.
    for list in [
        &mut report.copied,
        &mut report.linked,
        &mut report.edited_outside,
        &mut report.removed_links,
    ] {
        list.sort();
        list.dedup();
    }
    Ok(report)
}

#[cfg(test)]
pub(crate) fn sync_in(home: &Path, adopt: bool) -> Result<SyncReport, String> {
    sync_in_with(home, adopt, true, &[])
}

/// Fork (L-524): pushes one library skill to every provider folder.
pub(crate) fn push_one_in(
    home: &Path,
    name: &str,
    extra: &[PathBuf],
) -> Result<SyncReport, String> {
    let folder = safe_folder(name)?;
    let mut report = SyncReport {
        ran: true,
        ..SyncReport::default()
    };
    sync_to_targets(
        home,
        &sync_target_roots(home, extra),
        Some(folder),
        &mut report,
    )?;
    Ok(report)
}

/// One run at a time. A caller that arrives while a run is going waits for it
/// and gets that run's result (spec ordering contract "Sync").
pub(crate) struct SingleFlight<T: Clone> {
    state: Mutex<FlightState<T>>,
    done: Condvar,
}

struct FlightState<T> {
    running: bool,
    generation: u64,
    last: Option<T>,
}

/// Ends a run even when `work` panics, so waiters never hang.
struct FlightEnd<'a, T: Clone>(&'a SingleFlight<T>);

impl<T: Clone> Drop for FlightEnd<'_, T> {
    fn drop(&mut self) {
        let mut state = self
            .0
            .state
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        state.running = false;
        state.generation = state.generation.wrapping_add(1);
        self.0.done.notify_all();
    }
}

impl<T: Clone> SingleFlight<T> {
    pub(crate) const fn new() -> Self {
        Self {
            state: Mutex::new(FlightState {
                running: false,
                generation: 0,
                last: None,
            }),
            done: Condvar::new(),
        }
    }

    pub(crate) fn run(&self, work: impl FnOnce() -> T) -> T {
        let mut state = self.state.lock().unwrap_or_else(|error| error.into_inner());
        if state.running {
            let generation = state.generation;
            while state.running && state.generation == generation {
                state = self
                    .done
                    .wait(state)
                    .unwrap_or_else(|error| error.into_inner());
            }
            if let Some(result) = state.last.clone() {
                return result;
            }
            // The run we waited for panicked: run again ourselves.
            while state.running {
                state = self
                    .done
                    .wait(state)
                    .unwrap_or_else(|error| error.into_inner());
            }
        }
        state.running = true;
        state.last = None;
        drop(state);
        let end = FlightEnd(self);
        let result = work();
        self.state
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .last = Some(result.clone());
        drop(end);
        result
    }
}

static SYNC_FLIGHT: SingleFlight<Result<SyncReport, String>> = SingleFlight::new();

/// Fork (L-520): the folders MonoCode runs Claude in. Each account gets
/// `CLAUDE_CONFIG_DIR` pointed at `<app data>/provider-accounts/claude/<id>`
/// (`harness.rs` `provider_account_env`), so Claude's personal skill root for
/// that account is `<that folder>/skills`.
fn claude_account_skill_roots(app: &AppHandle) -> Vec<PathBuf> {
    let Ok(data) = app.path().app_data_dir() else {
        return Vec::new();
    };
    let Ok(reader) = std::fs::read_dir(data.join("provider-accounts").join("claude")) else {
        return Vec::new();
    };
    let mut roots: Vec<PathBuf> = reader
        .flatten()
        .filter(|entry| entry.file_type().is_ok_and(|kind| kind.is_dir()))
        .map(|entry| entry.path().join("skills"))
        .collect();
    roots.sort();
    roots
}

#[tauri::command(async)]
pub fn skills_sync(
    app: AppHandle,
    cwd: String,
    adopt: bool,
    push: bool,
) -> Result<SyncReport, String> {
    let _ = cwd;
    let home = home_dir()?;
    let extra = claude_account_skill_roots(&app);
    SYNC_FLIGHT.run(|| sync_in_with(&home, adopt, push, &extra))
}

#[tauri::command(async)]
pub fn skills_push_one(app: AppHandle, name: String) -> Result<SyncReport, String> {
    let home = home_dir()?;
    let extra = claude_account_skill_roots(&app);
    SYNC_FLIGHT.run(|| push_one_in(&home, &name, &extra))
}

#[tauri::command(async)]
pub fn skill_places(app: AppHandle, cwd: String, name: String) -> Result<SkillPlaces, String> {
    let home = home_dir()?;
    let extra = claude_account_skill_roots(&app);
    places_in(&expand_home(&cwd), &home, &name, &extra)
}

#[tauri::command(async)]
pub fn skill_provider_set(
    app: AppHandle,
    name: String,
    provider: String,
    on: bool,
) -> Result<Vec<String>, String> {
    let home = home_dir()?;
    let extra = claude_account_skill_roots(&app);
    set_provider_in(&home, &name, &provider, on, &extra)
}

#[tauri::command(async)]
pub fn skill_delete_plan(
    app: AppHandle,
    cwd: String,
    name: String,
) -> Result<Vec<DeleteTarget>, String> {
    let home = home_dir()?;
    let extra = claude_account_skill_roots(&app);
    delete_plan_in(&expand_home(&cwd), &home, &name, &extra)
}

#[tauri::command(async)]
pub fn skill_delete(
    app: AppHandle,
    cwd: String,
    name: String,
    include_project: bool,
) -> Result<Vec<String>, String> {
    let home = home_dir()?;
    let extra = claude_account_skill_roots(&app);
    delete_in(&expand_home(&cwd), &home, &name, include_project, &extra)
}

#[tauri::command(async)]
pub fn skill_copy_to_library(cwd: String, name: String) -> Result<String, String> {
    let home = home_dir()?;
    copy_to_library_in(&expand_home(&cwd), &home, &name)
}

// ------------------------------------------------- provider switches (L-524)

/// Fork (L-524): one provider folder set a library skill can be switched on and
/// off in. Off deletes the skill from that provider's folder; on puts it back
/// from the library. Nothing is stored anywhere: the library holds the real
/// folder, so the absence of a copy is the whole state.
///
/// Codex and Antigravity read `~/.agents/skills` itself, so they have no
/// switch: every library skill is always visible to them.
const SWITCHABLE: &[(&str, &str, &str)] = &[
    ("claude", "Claude", ".claude/skills"),
    ("opencode", "OpenCode", ".config/opencode/skills"),
];

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ProviderSlot {
    pub id: String,
    pub label: String,
    /// True when at least one of that provider's folders has the skill.
    pub on: bool,
    pub paths: Vec<String>,
}

#[derive(Serialize, Clone, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SkillPlaces {
    /// The library folder's SKILL.md, when the library has this skill.
    pub library: Option<String>,
    pub slots: Vec<ProviderSlot>,
    /// Copies inside the open project, which sync never touches.
    pub project: Vec<String>,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DeleteTarget {
    pub path: String,
    /// "library", "provider", "project" or "off" (the turned-off store).
    pub kind: String,
}

/// A skill name is only ever used as one folder name under a known root.
fn safe_folder(name: &str) -> Result<&str, String> {
    let bad = name.is_empty()
        || name.starts_with('.')
        || name.len() > 120
        || name
            .chars()
            .any(|c| c == '/' || c == '\\' || c == ':' || c.is_control());
    if bad {
        return Err(format!("{name} is not a skill folder name"));
    }
    Ok(name)
}

/// Every folder one provider id covers. Claude also covers the per-account
/// folders MonoCode runs it in (L-520).
fn provider_roots(home: &Path, id: &str, extra: &[PathBuf]) -> Vec<PathBuf> {
    let mut roots: Vec<PathBuf> = SWITCHABLE
        .iter()
        .filter(|(slot, _, _)| *slot == id)
        .map(|(_, _, relative)| home.join(relative))
        .collect();
    if id == "claude" {
        roots.extend(extra.iter().cloned());
    }
    roots
}

fn library_dir(home: &Path, folder: &str) -> PathBuf {
    home.join(".agents/skills").join(folder)
}

pub(crate) fn places_in(
    project: &Path,
    home: &Path,
    name: &str,
    extra: &[PathBuf],
) -> Result<SkillPlaces, String> {
    let folder = safe_folder(name)?;
    let library = library_dir(home, folder);
    let slots = SWITCHABLE
        .iter()
        .map(|(id, label, _)| {
            let paths: Vec<String> = provider_roots(home, id, extra)
                .into_iter()
                .map(|root| root.join(folder))
                .filter(|dir| std::fs::symlink_metadata(dir).is_ok())
                .map(|dir| path_text(&dir))
                .collect();
            ProviderSlot {
                id: (*id).to_owned(),
                label: (*label).to_owned(),
                on: !paths.is_empty(),
                paths,
            }
        })
        .collect();
    let project_paths = ROOTS
        .iter()
        .map(|(relative, _)| project.join(relative).join(folder))
        .filter(|dir| skill_md_path(dir).is_some())
        .map(|dir| path_text(&dir))
        .collect();
    Ok(SkillPlaces {
        library: skill_md_path(&library).as_deref().map(path_text),
        slots,
        project: project_paths,
    })
}

/// Removes one provider copy: the link only when it is a link, the folder when
/// it is a real copy. A copy that differs from the library is left alone, so an
/// edit made outside MonoCode is never thrown away.
fn remove_copy(
    target: &Path,
    library: &Path,
    manifest: &mut BTreeMap<String, String>,
) -> Result<bool, String> {
    let Ok(metadata) = std::fs::symlink_metadata(target) else {
        return Ok(false);
    };
    if metadata.file_type().is_symlink() {
        remove_link(target).map_err(|error| error.to_string())?;
    } else {
        let key = norm(target);
        let current = folder_hash(target)?;
        let same = folder_hash(library).is_ok_and(|hash| hash == current);
        if !same && manifest.get(&key) != Some(&current) {
            return Err(format!(
                "{} was edited outside MonoCode, so it was left alone",
                path_text(target)
            ));
        }
        std::fs::remove_dir_all(target).map_err(|error| error.to_string())?;
    }
    manifest.remove(&norm(target));
    Ok(true)
}

/// On puts the library skill in that provider's folders (a link where links
/// work, a copy otherwise); off deletes them. Returns the folders it touched.
pub(crate) fn set_provider_in(
    home: &Path,
    name: &str,
    id: &str,
    on: bool,
    extra: &[PathBuf],
) -> Result<Vec<String>, String> {
    let folder = safe_folder(name)?;
    if !SWITCHABLE.iter().any(|(slot, _, _)| *slot == id) {
        return Err(format!("{id} reads your library and has no switch"));
    }
    let library = library_dir(home, folder);
    // Off is a delete, so the library must already hold the skill: otherwise the
    // copy being deleted could be the only one left.
    if skill_md_path(&library).is_none() {
        return Err(format!(
            "{name} is not in your library yet. Press Sync first, then switch it."
        ));
    }
    let mut manifest = read_manifest(home);
    let mut touched = Vec::new();
    for root in provider_roots(home, id, extra) {
        let target = root.join(folder);
        if on {
            if std::fs::symlink_metadata(&target).is_ok() {
                continue;
            }
            std::fs::create_dir_all(&root).map_err(|error| error.to_string())?;
            if link_dir(&library, &target).is_ok() {
                manifest.remove(&norm(&target));
            } else {
                copy_dir_replacing(&library, &target)?;
                manifest.insert(norm(&target), folder_hash(&library)?);
            }
            touched.push(path_text(&target));
        } else if remove_copy(&target, &library, &mut manifest)? {
            touched.push(path_text(&target));
        }
    }
    write_manifest(home, &manifest)?;
    Ok(touched)
}

/// Every folder Delete would remove, built from the known roots rather than
/// from a path the page sent, so nothing outside them can ever be named.
pub(crate) fn delete_plan_in(
    project: &Path,
    home: &Path,
    name: &str,
    extra: &[PathBuf],
) -> Result<Vec<DeleteTarget>, String> {
    let folder = safe_folder(name)?;
    let mut out = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    let mut add = |dir: PathBuf, kind: &str, out: &mut Vec<DeleteTarget>| {
        if std::fs::symlink_metadata(&dir).is_err() || !seen.insert(norm(&dir)) {
            return;
        }
        out.push(DeleteTarget {
            path: path_text(&dir),
            kind: kind.to_owned(),
        });
    };
    add(library_dir(home, folder), "library", &mut out);
    for (relative, _) in ROOTS.iter().chain(USER_ONLY_ROOTS.iter()) {
        add(home.join(relative).join(folder), "provider", &mut out);
    }
    for root in extra {
        add(root.join(folder), "provider", &mut out);
    }
    for (relative, _) in ROOTS {
        add(project.join(relative).join(folder), "project", &mut out);
    }
    for skill in disabled_list_in(home) {
        if skill.name != name {
            continue;
        }
        if let Some(dir) = expand_home(&skill.path).parent() {
            add(dir.to_path_buf(), "off", &mut out);
        }
    }
    Ok(out)
}

/// Deletes every copy in the plan. Project copies are only removed when the
/// confirm said so, because a project skill belongs to that repository.
pub(crate) fn delete_in(
    project: &Path,
    home: &Path,
    name: &str,
    include_project: bool,
    extra: &[PathBuf],
) -> Result<Vec<String>, String> {
    let _index = INDEX_LOCK.lock().unwrap_or_else(|error| error.into_inner());
    let plan = delete_plan_in(project, home, name, extra)?;
    let mut manifest = read_manifest(home);
    let mut gone = Vec::new();
    for target in plan {
        if target.kind == "project" && !include_project {
            continue;
        }
        let dir = expand_home(&target.path);
        let removed = if is_link(&dir) {
            remove_link(&dir).map_err(|error| error.to_string())
        } else {
            std::fs::remove_dir_all(&dir).map_err(|error| error.to_string())
        };
        removed.map_err(|error| format!("{}: {error}", target.path))?;
        manifest.remove(&norm(&dir));
        gone.push(target.path);
    }
    let entries: Vec<Value> = read_index(home)
        .into_iter()
        .filter(|entry| std::fs::symlink_metadata(expand_home(entry_str(entry, "path"))).is_ok())
        .collect();
    write_index(home, entries)?;
    write_manifest(home, &manifest)?;
    Ok(gone)
}

/// Fork (L-524): takes a project skill into the library, so it can reach the
/// providers. Sync itself never reads project folders.
pub(crate) fn copy_to_library_in(
    project: &Path,
    home: &Path,
    name: &str,
) -> Result<String, String> {
    let folder = safe_folder(name)?;
    let library = library_dir(home, folder);
    if skill_md_path(&library).is_some() {
        return Err(format!("Your library already has {name}"));
    }
    let source = ROOTS
        .iter()
        .map(|(relative, _)| project.join(relative).join(folder))
        .find(|dir| skill_md_path(dir).is_some())
        .ok_or_else(|| format!("{name} is not in this project"))?;
    copy_dir_replacing(&source, &library)?;
    skill_md_path(&library)
        .as_deref()
        .map(path_text)
        .ok_or_else(|| "The copy has no SKILL.md".to_owned())
}

// ---------------------------------------------------------------- duplicates

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateCopy {
    pub path: String,
    pub source: String,
    pub scope: String,
    pub hash: String,
    pub description: String,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateGroup {
    pub name: String,
    pub copies: Vec<DuplicateCopy>,
}

#[derive(Serialize, Clone, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateReport {
    /// Same name, different SKILL.md text.
    pub different: Vec<DuplicateGroup>,
    /// Same name, same text. Informational.
    pub identical: Vec<DuplicateGroup>,
    /// Target copies that differ from home and were not written by MonoCode.
    pub edited_outside: Vec<DuplicateGroup>,
}

fn duplicate_copy(copy: &SkillCopy) -> DuplicateCopy {
    DuplicateCopy {
        path: copy.path.clone(),
        source: copy.source.clone(),
        scope: copy.scope.clone(),
        hash: copy.hash.clone(),
        description: copy.description.clone(),
    }
}

pub(crate) fn duplicates_in(project: &Path, home: &Path) -> DuplicateReport {
    // Fork (L-474): a provider folder that links to home holds the same files,
    // so it is not a duplicate.
    let copies: Vec<SkillCopy> = list_skill_copies_from(project, Some(home))
        .into_iter()
        .filter(|copy| !Path::new(&copy.path).parent().is_some_and(is_link))
        .collect();
    let manifest = read_manifest(home);
    let mut report = DuplicateReport::default();

    // Target copies that differ from the home copy and are not MonoCode's own write.
    let mut edited_paths: HashSet<String> = HashSet::new();
    let mut edited: BTreeMap<String, Vec<&SkillCopy>> = BTreeMap::new();
    for copy in &copies {
        let Some(dir) = Path::new(&copy.path).parent() else {
            continue;
        };
        let Some(folder) = dir
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
        else {
            continue;
        };
        let is_target = sync_target_roots(home, &[])
            .iter()
            .any(|root| norm(dir.parent().unwrap_or(dir)) == norm(root));
        if !is_target {
            continue;
        }
        let home_dir = home.join(".agents/skills").join(&folder);
        let Some(home_md) = skill_md_path(&home_dir) else {
            continue;
        };
        let Ok(home_hash) = folder_hash(&home_dir) else {
            continue;
        };
        let Ok(current) = folder_hash(dir) else {
            continue;
        };
        if current != home_hash && manifest.get(&norm(dir)) != Some(&current) {
            edited_paths.insert(norm(Path::new(&copy.path)));
            let entry = edited.entry(copy.name.clone()).or_default();
            entry.push(copy);
            if let Some(home_copy) = copies
                .iter()
                .find(|other| norm(Path::new(&other.path)) == norm(&home_md))
            {
                if !entry.iter().any(|c| c.path == home_copy.path) {
                    entry.push(home_copy);
                }
            }
        }
    }
    for (name, group) in edited {
        report.edited_outside.push(DuplicateGroup {
            name,
            copies: group.into_iter().map(duplicate_copy).collect(),
        });
    }

    let mut by_name: BTreeMap<String, Vec<&SkillCopy>> = BTreeMap::new();
    for copy in &copies {
        if edited_paths.contains(&norm(Path::new(&copy.path))) {
            continue;
        }
        by_name.entry(copy.name.clone()).or_default().push(copy);
    }
    for (name, group) in by_name {
        if group.len() < 2 {
            continue;
        }
        let distinct: HashSet<&str> = group.iter().map(|copy| copy.hash.as_str()).collect();
        let target = if distinct.len() > 1 {
            &mut report.different
        } else {
            &mut report.identical
        };
        target.push(DuplicateGroup {
            name,
            copies: group.into_iter().map(duplicate_copy).collect(),
        });
    }
    report
}

#[tauri::command(async)]
pub fn skills_duplicates(cwd: String) -> Result<DuplicateReport, String> {
    Ok(duplicates_in(&expand_home(&cwd), &home_dir()?))
}

// ---------------------------------------------------------------- keep one

fn civil_date(seconds_since_epoch: u64) -> String {
    let days = (seconds_since_epoch / 86_400) as i64;
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let day_of_era = z.rem_euclid(146_097);
    let year_of_era =
        (day_of_era - day_of_era / 1_460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let year = year_of_era + era * 400;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let month_part = (5 * day_of_year + 2) / 153;
    let day = day_of_year - (153 * month_part + 2) / 5 + 1;
    let month = if month_part < 10 {
        month_part + 3
    } else {
        month_part - 9
    };
    let year = if month <= 2 { year + 1 } else { year };
    format!("{year:04}-{month:02}-{day:02}")
}

fn today() -> String {
    let seconds = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|elapsed| elapsed.as_secs())
        .unwrap_or(0);
    civil_date(seconds)
}

pub(crate) fn keep_in(
    home: &Path,
    keep_path: &str,
    drop_paths: &[String],
    date: &str,
) -> Result<(), String> {
    let keep = guard_skill(keep_path, home)?;
    let mut drops = Vec::new();
    for path in drop_paths {
        let drop = guard_skill(path, home)?;
        if norm(&drop.dir) == norm(&keep.dir) {
            return Err("The copy to keep cannot also be removed".to_owned());
        }
        drops.push(drop);
    }
    if drops.is_empty() {
        return Ok(());
    }
    let home_root = norm(&home.join(".agents/skills"));
    let dropped_home = drops
        .iter()
        .find(|drop| norm(drop.dir.parent().unwrap_or(&drop.dir)) == home_root)
        .map(|drop| drop.dir.clone());
    let backup_day = backups_root(home).join(date);
    for drop in &drops {
        let base = format!("{}-{}-{}", drop.source, drop.scope, drop.folder);
        let mut target = backup_day.join(&base);
        let mut counter = 2;
        while target.exists() {
            target = backup_day.join(format!("{base}-{counter}"));
            counter += 1;
        }
        move_dir(&drop.dir, &target)?;
    }
    // A kept provider copy replaces the home copy it beat, so sync keeps
    // every other provider in step with the one the user chose.
    if let Some(home_dir) = dropped_home {
        if norm(keep.dir.parent().unwrap_or(&keep.dir)) != home_root {
            copy_dir_replacing(&keep.dir, &home_dir)?;
        }
    }
    Ok(())
}

#[tauri::command(async)]
pub fn skill_keep(keep_path: String, drop_paths: Vec<String>) -> Result<(), String> {
    keep_in(&home_dir()?, &keep_path, &drop_paths, &today())
}

// ---------------------------------------------------------------- types

/// Fork (L-521): what a skill is about, not which step of the work it belongs
/// to. The same list lives in `src/features/skills/model/skillTypes.ts`.
const SKILL_TYPES: &[&str] = &[
    "frontend", "motion", "backend", "platform", "plan", "review", "git", "explore", "writing",
    "general",
];

/// How the seven steps this replaced map onto the types, for the one-time
/// migration of `skill-steps.json`.
const STEP_TO_TYPE: &[(&str, &str)] = &[
    ("think", "explore"),
    ("plan", "plan"),
    ("build", "backend"),
    ("design", "frontend"),
    ("review", "review"),
    ("ship", "git"),
    ("tools", "general"),
];

/// The icon list itself lives in TypeScript, which filters anything unknown
/// out on read; here only the shape is checked.
fn valid_icon(icon: &str) -> bool {
    !icon.is_empty()
        && icon.len() <= 40
        && icon
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
        && !icon.starts_with('-')
        && !icon.ends_with('-')
}

fn valid_name(name: &str) -> bool {
    !name.is_empty() && name.len() <= 200
}

fn validate_pairs(value: &Value, key: &str, check: impl Fn(&str) -> bool) -> Result<(), String> {
    let Some(map) = value.get(key) else {
        return Ok(());
    };
    let map = map
        .as_object()
        .ok_or_else(|| format!("{key} must be an object"))?;
    for (name, entry) in map {
        let text = entry.as_str().unwrap_or_default();
        if !valid_name(name) || !check(text) {
            return Err(format!("Not a valid {key} entry for {name}"));
        }
    }
    Ok(())
}

fn validate_types(value: &Value) -> Result<(), String> {
    if !value.is_object() {
        return Err("Skill types must be an object".to_owned());
    }
    validate_pairs(value, "types", |text| SKILL_TYPES.contains(&text))?;
    validate_pairs(value, "icons", valid_icon)?;
    let Some(auto) = value.get("auto") else {
        return Ok(());
    };
    let auto = auto
        .as_object()
        .ok_or_else(|| "auto must be an object".to_owned())?;
    for (name, entry) in auto {
        let entry = entry
            .as_object()
            .ok_or_else(|| format!("Not a valid auto entry for {name}"))?;
        let type_ok = match entry.get("type") {
            None | Some(Value::Null) => true,
            Some(found) => found
                .as_str()
                .is_some_and(|text| SKILL_TYPES.contains(&text)),
        };
        let icon_ok = match entry.get("icon") {
            None | Some(Value::Null) => true,
            Some(found) => found.as_str().is_some_and(valid_icon),
        };
        if !valid_name(name) || !type_ok || !icon_ok {
            return Err(format!("Not a valid auto entry for {name}"));
        }
    }
    Ok(())
}

fn object_at(map: &Map<String, Value>, key: &str) -> Value {
    map.get(key)
        .cloned()
        .filter(Value::is_object)
        .unwrap_or_else(|| json!({}))
}

/// The seven steps a user had sorted become the model's starting guess, so the
/// work is not lost; the old file stays on disk untouched.
fn migrate_steps(home: &Path) -> Value {
    let steps = read_json_object(&steps_file(home));
    let Some(steps) = steps.get("steps").and_then(Value::as_object) else {
        return json!({});
    };
    let mut auto = Map::new();
    for (name, step) in steps {
        if !valid_name(name) {
            continue;
        }
        let Some(step) = step.as_str() else { continue };
        if let Some((_, kind)) = STEP_TO_TYPE.iter().find(|(from, _)| *from == step) {
            auto.insert(name.clone(), json!({ "type": kind }));
        }
    }
    Value::Object(auto)
}

fn types_in(home: &Path) -> Result<Value, String> {
    let file = types_file(home);
    if !file.exists() {
        let auto = migrate_steps(home);
        let value = json!({ "types": {}, "icons": {}, "auto": auto });
        if auto.as_object().is_some_and(|map| !map.is_empty()) {
            write_json(&file, &value)?;
        }
        return Ok(value);
    }
    let stored = read_json_object(&file);
    Ok(json!({
        "types": object_at(&stored, "types"),
        "icons": object_at(&stored, "icons"),
        "auto": object_at(&stored, "auto"),
    }))
}

#[tauri::command(async)]
pub fn skill_types_get() -> Result<Value, String> {
    types_in(&home_dir()?)
}

#[tauri::command(async)]
pub fn skill_types_set(types: Value) -> Result<(), String> {
    validate_types(&types)?;
    write_json(&types_file(&home_dir()?), &types)
}

#[cfg(test)]
mod tests;
