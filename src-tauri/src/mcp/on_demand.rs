//! Fork (L-362, L-473): per-project MCP switches that MonoCode keeps itself.
//!
//! Claude's own servers (user scope, in `~/.claude.json` or a MonoCode
//! account's file) are off until switched on for a project: Claude keeps its
//! off list per project, so every new project started them all. MonoCode keeps
//! the on list here and denies the rest at launch (`deniedMcpServers` in
//! `--settings`). Codex servers start on; its off list is passed at launch as
//! `-c mcp_servers.<name>.enabled=false`.
use std::path::{Path, PathBuf};

use serde_json::{Map, Value};

pub(crate) fn file(home: &Path) -> PathBuf {
    home.join(".monocode").join("mcp-on-demand.json")
}

/// One spelling per folder: forward slashes, no trailing slash, and on
/// Windows any case.
pub(crate) fn project_key(project: &Path) -> String {
    let key = project
        .to_string_lossy()
        .replace('\\', "/")
        .trim_end_matches('/')
        .to_owned();
    if cfg!(windows) {
        key.to_lowercase()
    } else {
        key
    }
}

/// Names one entry holds for a provider. The first file shape stored a bare
/// array per project: that array is Claude's list.
fn names_of(entry: &Value, provider: &str) -> Vec<String> {
    let array = match entry {
        Value::Array(_) if provider == "claude" => Some(entry),
        Value::Object(map) => map.get(provider),
        _ => None,
    };
    array
        .and_then(Value::as_array)
        .map(|names| {
            names
                .iter()
                .filter_map(Value::as_str)
                .map(str::to_owned)
                .collect()
        })
        .unwrap_or_default()
}

fn list(home: &Path, project: &Path, provider: &str) -> Vec<String> {
    let Ok(raw) = std::fs::read_to_string(file(home)) else {
        return Vec::new();
    };
    serde_json::from_str::<Value>(&raw)
        .ok()
        .as_ref()
        .and_then(|config| config.get("projects"))
        .and_then(|projects| projects.get(project_key(project)))
        .map(|entry| names_of(entry, provider))
        .unwrap_or_default()
}

/// Claude servers switched on for this project.
pub(crate) fn on_list(home: &Path, project: &Path) -> Vec<String> {
    list(home, project, "claude")
}

/// Servers of a provider other than Claude switched off for this project.
pub(crate) fn off_list(home: &Path, project: &Path, provider: &str) -> Vec<String> {
    list(home, project, provider)
}

/// Switches a Claude server on or off for the project.
pub(crate) fn set_on(home: &Path, project: &Path, name: &str, on: bool) -> Result<(), String> {
    set_listed(home, project, "claude", name, on)
}

/// Adds (`listed`) or removes `name` in a provider's list for the project.
/// An old-shape entry is rewritten in the new shape, keeping Claude's list.
pub(crate) fn set_listed(
    home: &Path,
    project: &Path,
    provider: &str,
    name: &str,
    listed: bool,
) -> Result<(), String> {
    let path = file(home);
    let mut config = std::fs::read_to_string(&path)
        .ok()
        .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
        .filter(Value::is_object)
        .unwrap_or_else(|| Value::Object(Map::new()));
    let projects = config
        .as_object_mut()
        .expect("object")
        .entry("projects")
        .or_insert_with(|| Value::Object(Map::new()));
    if !projects.is_object() {
        *projects = Value::Object(Map::new());
    }
    let projects = projects.as_object_mut().expect("object");
    let key = project_key(project);
    let mut lists = Map::new();
    for known in ["claude", "codex", "opencode", "antigravity-cli"] {
        let names = projects
            .get(&key)
            .map(|entry| names_of(entry, known))
            .unwrap_or_default();
        if !names.is_empty() {
            lists.insert(known.to_owned(), Value::from(names));
        }
    }
    let mut names = projects
        .get(&key)
        .map(|entry| names_of(entry, provider))
        .unwrap_or_default();
    names.retain(|existing| existing != name);
    if listed {
        names.push(name.to_owned());
        names.sort();
    }
    if names.is_empty() {
        lists.remove(provider);
    } else {
        lists.insert(provider.to_owned(), Value::from(names));
    }
    if lists.is_empty() {
        projects.remove(&key);
    } else {
        projects.insert(key, Value::Object(lists));
    }
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let text = serde_json::to_string_pretty(&config).map_err(|error| error.to_string())?;
    let temp = path.with_extension("json.tmp");
    std::fs::write(&temp, text).map_err(|error| error.to_string())?;
    std::fs::rename(&temp, &path).map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch() -> PathBuf {
        std::env::temp_dir().join(format!("monocode-od-{}", uuid::Uuid::new_v4()))
    }

    #[test]
    fn switches_a_server_on_and_off_per_project() {
        let root = scratch();
        let home = &root;
        let project = Path::new("/work/App");
        assert!(on_list(home, project).is_empty());
        set_on(home, project, "tabularis", true).unwrap();
        set_on(home, project, "aside", true).unwrap();
        set_on(home, project, "aside", true).unwrap();
        assert_eq!(on_list(home, project), ["aside", "tabularis"]);
        assert!(on_list(home, Path::new("/work/Other")).is_empty());
        set_on(home, project, "aside", false).unwrap();
        assert_eq!(on_list(home, project), ["tabularis"]);
        assert_eq!(on_list(home, Path::new("/work/App/")), ["tabularis"]);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn keeps_a_list_per_provider() {
        let root = scratch();
        let project = Path::new("/work/App");
        set_on(&root, project, "aside", true).unwrap();
        set_listed(&root, project, "codex", "notion", true).unwrap();
        assert_eq!(on_list(&root, project), ["aside"]);
        assert_eq!(off_list(&root, project, "codex"), ["notion"]);
        assert!(off_list(&root, project, "opencode").is_empty());
        set_listed(&root, project, "codex", "notion", false).unwrap();
        assert!(off_list(&root, project, "codex").is_empty());
        assert_eq!(on_list(&root, project), ["aside"]);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn reads_the_first_file_shape_as_claudes_list() {
        let root = scratch();
        let project = Path::new("/work/App");
        let path = file(&root);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(
            &path,
            format!(r#"{{"projects":{{"{}":["aside"]}}}}"#, project_key(project)),
        )
        .unwrap();
        assert_eq!(on_list(&root, project), ["aside"]);
        assert!(off_list(&root, project, "codex").is_empty());
        set_listed(&root, project, "codex", "notion", true).unwrap();
        assert_eq!(on_list(&root, project), ["aside"]);
        assert_eq!(off_list(&root, project, "codex"), ["notion"]);
        let _ = std::fs::remove_dir_all(&root);
    }
}
