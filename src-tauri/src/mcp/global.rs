//! Fork (L-517): MCP switches are global, per app. Each app's own global config
//! is the only record: MonoCode edits it and keeps every MonoCode account of
//! that app on the same servers as the app's main config.
//!
//! - Claude: servers in `.claude.json`; off is `deniedMcpServers` in the
//!   `settings.json` beside it (`~/.claude/settings.json` for the main file,
//!   `<account dir>/settings.json` for an account).
//! - Codex: `[mcp_servers.<name>]` in `config.toml`, off is `enabled = false`.
#[cfg(test)]
mod tests;

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, State};

use super::controls::{
    clear_claude_project_disabled, edit_codex, json_value, remove_json_property, set_claude_denied,
    set_json_path, update_file, update_file_or,
};
use super::{read_json, Accounts, McpConnection};

pub(crate) const READ_ONLY: &str =
    "Servers from a project's own file are read-only here; open the file to change them";

fn same_file(a: &Path, b: &Path) -> bool {
    match (std::fs::canonicalize(a), std::fs::canonicalize(b)) {
        (Ok(a), Ok(b)) => a == b,
        _ => a == b,
    }
}

/// The `settings.json` that holds Claude's off list for one `.claude.json`.
pub(crate) fn claude_settings_for(home: &Path, config: &Path) -> PathBuf {
    if same_file(config, &home.join(".claude.json")) {
        home.join(".claude").join("settings.json")
    } else {
        config
            .parent()
            .map(|dir| dir.join("settings.json"))
            .unwrap_or_else(|| home.join(".claude").join("settings.json"))
    }
}

pub(crate) fn claude_denied(settings: &Path) -> Vec<String> {
    read_json(settings)
        .map(|value| super::controls::claude_denied_names(&value))
        .unwrap_or_default()
}

fn set_denied_file(settings: &Path, name: &str, denied: bool) -> Result<(), String> {
    if let Some(parent) = settings.parent() {
        std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    update_file(settings, |raw| set_claude_denied(raw, name, denied))
}

fn claude_entry(config: &Path, name: &str) -> Option<Value> {
    read_json(config)?
        .get("mcpServers")?
        .get(name)
        .filter(|entry| entry.is_object())
        .cloned()
}

/// One Claude config and its settings: on clears the deny entry and any old
/// per-project off choice; off adds the deny entry.
fn apply_claude(home: &Path, config: &Path, name: &str, enabled: bool) -> Result<(), String> {
    set_denied_file(&claude_settings_for(home, config), name, !enabled)?;
    if enabled {
        update_file(config, |raw| clear_claude_project_disabled(raw, name))?;
    }
    Ok(())
}

/// Put main's entry into an account's `.claude.json`. `replace` overwrites a
/// different entry (Match accounts); otherwise only a missing one is added.
fn copy_claude_entry(
    account: &Path,
    name: &str,
    entry: &Value,
    replace: bool,
) -> Result<(), String> {
    update_file(account, |raw| {
        let config = json_value(raw)?;
        let current = config
            .get("mcpServers")
            .and_then(|servers| servers.get(name));
        if current == Some(entry) || (current.is_some() && !replace) {
            return Ok(raw.to_owned());
        }
        set_json_path(raw, &["mcpServers", name], entry.clone())
    })
}

pub(crate) fn set_claude_user(
    home: &Path,
    claude_accounts: &[PathBuf],
    config: &Path,
    name: &str,
    enabled: bool,
) -> Result<(), String> {
    claude_entry(config, name).ok_or("This MCP entry disappeared; refresh and try again")?;
    apply_claude(home, config, name, enabled)?;
    if !same_file(config, &home.join(".claude.json")) {
        return Ok(());
    }
    let entry = claude_entry(config, name).ok_or("This MCP entry disappeared")?;
    for account in claude_accounts {
        copy_claude_entry(account, name, &entry, false)?;
        apply_claude(home, account, name, enabled)?;
    }
    Ok(())
}

// ------------------------------------------------------------------ codex

fn codex_entry(config: &Path, name: &str) -> Option<toml::Value> {
    let raw = std::fs::read_to_string(config).ok()?;
    let document: toml::Value = toml::from_str(&raw).ok()?;
    document.get("mcp_servers")?.get(name).cloned()
}

fn keep_newlines(raw: &str, result: String) -> String {
    if raw.contains("\r\n") {
        result.replace("\r\n", "\n").replace('\n', "\r\n")
    } else {
        result
    }
}

pub(crate) fn remove_codex_table(raw: &str, name: &str) -> Result<String, String> {
    let mut document = raw
        .parse::<toml_edit::DocumentMut>()
        .map_err(|error| format!("Invalid Codex configuration: {error}"))?;
    let removed = document
        .get_mut("mcp_servers")
        .and_then(toml_edit::Item::as_table_like_mut)
        .and_then(|servers| servers.remove(name))
        .is_some();
    if !removed {
        return Ok(raw.to_owned());
    }
    Ok(keep_newlines(raw, document.to_string()))
}

/// Replace (or add) `[mcp_servers.<name>]` in a Codex config with `entry`,
/// written as its own table at the end of the file.
pub(crate) fn put_codex_table(
    raw: &str,
    name: &str,
    entry: &toml::Value,
) -> Result<String, String> {
    let mut text = remove_codex_table(raw, name)?.replace("\r\n", "\n");
    let mut server = toml::map::Map::new();
    server.insert(name.to_owned(), entry.clone());
    let mut wrapper = toml::map::Map::new();
    wrapper.insert("mcp_servers".to_owned(), toml::Value::Table(server));
    let block = toml::to_string(&toml::Value::Table(wrapper)).map_err(|error| error.to_string())?;
    // The parent header may already exist in the file; the dotted header
    // below is enough on its own.
    let block: String = block
        .lines()
        .filter(|line| line.trim() != "[mcp_servers]")
        .map(|line| format!("{line}\n"))
        .collect();
    let block = block.trim_start_matches('\n');
    if !text.trim().is_empty() {
        if !text.ends_with('\n') {
            text.push('\n');
        }
        text.push('\n');
    } else {
        text.clear();
    }
    text.push_str(block);
    toml::from_str::<toml::Value>(&text).map_err(|_| {
        "This Codex account's config.toml keeps its servers in one inline table; edit it by hand"
            .to_owned()
    })?;
    Ok(keep_newlines(raw, text))
}

/// Copy main's `[mcp_servers.<name>]` (its on/off flag included) into every
/// Codex account, creating an account's `config.toml` when it has none.
pub(crate) fn sync_codex(
    main: &Path,
    codex_accounts: &[PathBuf],
    name: &str,
) -> Result<(), String> {
    let entry =
        codex_entry(main, name).ok_or("This MCP entry disappeared; refresh and try again")?;
    for account in codex_accounts {
        if account.parent().is_none_or(|dir| !dir.is_dir()) || same_file(account, main) {
            continue;
        }
        if codex_entry(account, name).as_ref() == Some(&entry) {
            continue;
        }
        update_file_or(account, "", |raw| put_codex_table(raw, name, &entry))?;
    }
    Ok(())
}

pub(crate) fn set_codex(
    main: &Path,
    codex_accounts: &[PathBuf],
    config: &Path,
    name: &str,
    enabled: bool,
) -> Result<(), String> {
    update_file(config, |raw| edit_codex(raw, name, enabled))?;
    if same_file(config, main) {
        sync_codex(main, codex_accounts, name)?;
    }
    Ok(())
}

// ------------------------------------------------------- differ and sync

/// Whether any MonoCode account holds a different copy of a main server (or
/// none), or switches it differently.
pub(crate) fn accounts_differ(
    home: &Path,
    accounts: &Accounts,
    provider: &str,
    main: &Path,
    name: &str,
) -> bool {
    match provider {
        "claude" => {
            let entry = claude_entry(main, name);
            let off = claude_denied(&claude_settings_for(home, main)).contains(&name.to_owned());
            accounts.claude.iter().any(|account| {
                claude_entry(account, name) != entry
                    || claude_denied(&claude_settings_for(home, account)).contains(&name.to_owned())
                        != off
            })
        }
        "codex" => {
            let entry = codex_entry(main, name);
            accounts
                .codex
                .iter()
                .filter(|account| account.parent().is_some_and(Path::is_dir))
                .any(|account| codex_entry(account, name) != entry)
        }
        _ => false,
    }
}

pub(crate) fn sync_accounts(
    home: &Path,
    codex_main: &Path,
    accounts: &Accounts,
    provider: &str,
    name: &str,
) -> Result<(), String> {
    match provider {
        "claude" => {
            let main = home.join(".claude.json");
            let entry =
                claude_entry(&main, name).ok_or("This server is not in Claude's main config")?;
            let off = claude_denied(&claude_settings_for(home, &main)).contains(&name.to_owned());
            for account in &accounts.claude {
                copy_claude_entry(account, name, &entry, true)?;
                apply_claude(home, account, name, !off)?;
            }
            Ok(())
        }
        "codex" => sync_codex(codex_main, &accounts.codex, name),
        _ => Err("Only Claude Code and Codex have MonoCode accounts".into()),
    }
}

// ----------------------------------------------------------------- remove

#[allow(clippy::too_many_arguments)]
pub(crate) fn remove(
    home: &Path,
    project: &Path,
    codex_main: &Path,
    accounts: &Accounts,
    row: &McpConnection,
) -> Result<(), String> {
    if row.scope == "project" {
        return Err(READ_ONLY.into());
    }
    let config = std::fs::canonicalize(&row.config_path).map_err(|error| error.to_string())?;
    let name = row.name.as_str();
    match (row.provider.as_str(), row.scope.as_str()) {
        ("claude", "user") => {
            let mut files = vec![config.clone()];
            if same_file(&config, &home.join(".claude.json")) {
                files.extend(accounts.claude.iter().cloned());
            }
            for file in files {
                update_file(&file, |raw| {
                    remove_json_property(raw, &["mcpServers"], name)
                })?;
                let settings = claude_settings_for(home, &file);
                if settings.exists() {
                    update_file(&settings, |raw| set_claude_denied(raw, name, false))?;
                }
            }
            Ok(())
        }
        ("claude", _) => update_file(&config, |raw| {
            let value = json_value(raw)?;
            let key = super::controls::claude_project_key(&value, project);
            remove_json_property(raw, &["projects", &key, "mcpServers"], name)
        }),
        ("codex", _) => {
            update_file(&config, |raw| remove_codex_table(raw, name))?;
            if same_file(&config, codex_main) {
                for account in accounts.codex.iter().filter(|account| account.is_file()) {
                    update_file(account, |raw| remove_codex_table(raw, name))?;
                }
            }
            Ok(())
        }
        ("opencode", _) => update_file(&config, |raw| {
            let value = json_value(raw)?;
            let nested = value
                .get("mcp")
                .and_then(|mcp| mcp.get("servers"))
                .and_then(Value::as_object)
                .is_some_and(|servers| servers.values().all(Value::is_object));
            if nested {
                remove_json_property(raw, &["mcp", "servers"], name)
            } else {
                remove_json_property(raw, &["mcp"], name)
            }
        }),
        ("antigravity-cli", _) => update_file(&config, |raw| {
            remove_json_property(raw, &["mcpServers"], name)
        }),
        _ => Err("Remove is supported for Claude Code, Codex, OpenCode and Antigravity".into()),
    }
}

// -------------------------------------------------------------- migration

/// One-time move from the per-project lists (`~/.monocode/mcp-on-demand.json`)
/// to Claude's own off list: a Claude user server that no project had switched
/// on is denied. Runs once; the marker records that it ran.
pub(crate) fn migrate_once(home: &Path, claude_configs: &[PathBuf]) -> Result<(), String> {
    let marker = home.join(".monocode").join("mcp-global.json");
    if marker.exists() {
        return Ok(());
    }
    let old = home.join(".monocode").join("mcp-on-demand.json");
    if let Some(lists) = read_json(&old) {
        let mut on = BTreeSet::new();
        for entry in lists
            .get("projects")
            .and_then(Value::as_object)
            .into_iter()
            .flat_map(|projects| projects.values())
        {
            let names = match entry {
                Value::Array(_) => Some(entry),
                Value::Object(map) => map.get("claude"),
                _ => None,
            };
            for name in names.and_then(Value::as_array).into_iter().flatten() {
                if let Some(name) = name.as_str() {
                    on.insert(name.to_owned());
                }
            }
        }
        for config in claude_configs {
            let names: Vec<String> = read_json(config)
                .and_then(|value| {
                    value
                        .get("mcpServers")
                        .and_then(Value::as_object)
                        .map(|servers| servers.keys().cloned().collect())
                })
                .unwrap_or_default();
            for name in names.iter().filter(|name| !on.contains(*name)) {
                set_denied_file(&claude_settings_for(home, config), name, true)?;
            }
        }
    }
    std::fs::create_dir_all(marker.parent().ok_or("Invalid home")?)
        .map_err(|error| error.to_string())?;
    std::fs::write(&marker, "{\"version\":1}\n").map_err(|error| error.to_string())
}

// --------------------------------------------------------------- commands

fn home_dir() -> Result<PathBuf, String> {
    crate::dirs_home()
        .map(PathBuf::from)
        .ok_or_else(|| "Home directory not found".to_owned())
}

/// The folder project files are read from; the home folder when no project
/// is open.
fn project_dir(home: &Path, cwd: &str) -> PathBuf {
    if cwd.trim().is_empty() {
        home.to_path_buf()
    } else {
        crate::fs::expand_home(cwd)
    }
}

fn find_row(
    home: &Path,
    project: &Path,
    accounts: &Accounts,
    provider: &str,
    scope: &str,
    config_path: &str,
    name: &str,
) -> Result<McpConnection, String> {
    super::discover_with_env(home, project, accounts)
        .into_iter()
        .find(|row| {
            row.provider == provider
                && row.scope == scope
                && row.name == name
                && row.config_path == config_path
        })
        .ok_or_else(|| "This MCP entry has changed or disappeared; refresh and try again".into())
}

#[tauri::command]
pub async fn mcp_remove(
    app: AppHandle,
    cwd: String,
    provider: String,
    scope: String,
    config_path: String,
    name: String,
) -> Result<(), String> {
    let accounts = super::accounts(&app);
    let result = tauri::async_runtime::spawn_blocking(move || {
        let home = home_dir()?;
        let project = project_dir(&home, &cwd);
        let row = find_row(
            &home,
            &project,
            &accounts,
            &provider,
            &scope,
            &config_path,
            &name,
        )?;
        let codex_main = super::controls::codex_main(&home, super::codex_home_env().as_deref());
        remove(&home, &project, &codex_main, &accounts, &row)
    })
    .await
    .map_err(|error| error.to_string())?;
    if result.is_ok() {
        crate::codex_mono_store::relink_configs(&app);
    }
    result
}

#[tauri::command]
pub async fn mcp_sync_accounts(
    app: AppHandle,
    provider: String,
    name: String,
) -> Result<(), String> {
    let accounts = super::accounts(&app);
    let result = tauri::async_runtime::spawn_blocking(move || {
        let home = home_dir()?;
        let codex_main = super::controls::codex_main(&home, super::codex_home_env().as_deref());
        sync_accounts(&home, &codex_main, &accounts, &provider, &name)
    })
    .await
    .map_err(|error| error.to_string())?;
    if result.is_ok() {
        crate::codex_mono_store::relink_configs(&app);
    }
    result
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddResult {
    provider: String,
    error: Option<String>,
}

/// Add one server to every app MonoCode manages, switched off in each (D5).
#[tauri::command]
pub async fn mcp_add_everywhere(
    app: AppHandle,
    host: State<'_, crate::harness::HarnessHost>,
    cwd: String,
    name: String,
    config: String,
) -> Result<Vec<AddResult>, String> {
    let accounts = super::accounts(&app);
    let binaries: Vec<(String, Option<String>)> = super::library::COPY_TARGETS
        .iter()
        .map(|provider| (provider.to_string(), host.runtime_binary_path(provider)))
        .collect();
    let results = tauri::async_runtime::spawn_blocking(move || {
        let home = home_dir()?;
        let project = project_dir(&home, &cwd);
        let (name, server) = super::server_from_json("claude", &name, &config)?;
        let neutral = super::library::to_neutral(&server)?;
        let mut results = Vec::new();
        for (provider, binary) in binaries {
            let error = add_disabled(
                &home,
                &project,
                &accounts,
                &provider,
                &name,
                &neutral,
                binary.as_deref(),
            )
            .err();
            results.push(AddResult { provider, error });
        }
        Ok::<_, String>(results)
    })
    .await
    .map_err(|error| error.to_string())??;
    crate::codex_mono_store::relink_configs(&app);
    Ok(results)
}

fn add_disabled(
    home: &Path,
    project: &Path,
    accounts: &Accounts,
    provider: &str,
    name: &str,
    neutral: &Value,
    binary: Option<&str>,
) -> Result<(), String> {
    let rows = super::discover_with_env(home, project, accounts);
    if rows
        .iter()
        .any(|row| row.provider == provider && row.name == name && row.scope == "user")
    {
        return Err("Already added".into());
    }
    let target = super::library::to_target(provider, neutral)?;
    let (name, server) = super::server_from_json(provider, name, &target.to_string())?;
    super::add_server(
        &home.to_string_lossy(),
        project,
        &project.to_string_lossy(),
        provider,
        "user",
        &name,
        server,
        binary,
    )?;
    let row = super::discover_with_env(home, project, accounts)
        .into_iter()
        .find(|row| row.provider == provider && row.name == name && row.scope == "user")
        .ok_or("Added, but the new entry was not found")?;
    super::controls::set_enabled(
        home,
        project,
        super::codex_home_env().as_deref(),
        super::opencode_config_env().as_deref(),
        accounts,
        provider,
        "user",
        &row.config_path,
        &name,
        false,
    )
}
