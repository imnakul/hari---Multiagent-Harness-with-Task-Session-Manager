use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager};

use crate::fs::expand_home;

const MAX_LOGO_BYTES: u64 = 2 * 1024 * 1024;
const ALLOWED_EXT: [&str; 7] = ["png", "jpg", "jpeg", "gif", "webp", "svg", "ico"];

fn project_logos_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("project-logos");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// Projects are keyed by their full path, which sanitizing alone cannot keep
/// apart: `a-b/c` and `a/b/c` both collapse to `a-b-c`, and a deep checkout can
/// outgrow the filesystem's name limit. So every stem carries a hash of the
/// whole key and keeps only as much of its readable tail as fits.
const MAX_STEM_CHARS: usize = 96;
/// `-` plus the hex hash.
const HASH_CHARS: usize = 17;

fn fnv1a(value: &str) -> u64 {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in value.as_bytes() {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x100_0000_01b3);
    }
    hash
}

fn sanitize_project_key(project: &str) -> String {
    let trimmed = project.trim();
    if trimmed.is_empty() {
        return "project".into();
    }
    let safe: String = trimmed
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() || ch == '-' || ch == '_' || ch == '.' {
                ch
            } else {
                '-'
            }
        })
        .collect();
    let head = MAX_STEM_CHARS - HASH_CHARS;
    let readable: String = if safe.chars().count() <= head {
        safe
    } else {
        safe.chars().skip(safe.chars().count() - head).collect()
    };
    format!("{readable}-{:016x}", fnv1a(trimmed))
}

fn logo_stem(project: &str) -> String {
    sanitize_project_key(project)
}

fn remove_existing_logos(dir: &Path, project: &str) -> Result<(), String> {
    let stem = logo_stem(project);
    let prefix = format!("{stem}.");
    let entries = std::fs::read_dir(dir).map_err(|e| e.to_string())?;
    for entry in entries {
        let entry = entry.map_err(|e| e.to_string())?;
        let name = entry.file_name();
        let Some(name) = name.to_str() else {
            continue;
        };
        if name == stem || name.starts_with(&prefix) {
            std::fs::remove_file(entry.path()).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

fn save_project_logo_sync(
    app: &AppHandle,
    project: &str,
    source_path: &str,
) -> Result<String, String> {
    let source = expand_home(source_path);
    let meta = std::fs::metadata(&source).map_err(|e| format!("{}: {e}", source.display()))?;
    if !meta.is_file() {
        return Err("Not a file".into());
    }
    if meta.len() > MAX_LOGO_BYTES {
        return Err(format!(
            "Logo is too large (maximum {} MB).",
            MAX_LOGO_BYTES / 1024 / 1024
        ));
    }

    let ext = source
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if !ALLOWED_EXT.contains(&ext.as_str()) {
        return Err("Logo must be a PNG, JPG, GIF, WebP, SVG, or ICO image.".into());
    }

    let dir = project_logos_dir(app)?;
    let stem = logo_stem(project);
    let dest = dir.join(format!("{stem}.{ext}"));
    let temp = dir.join(format!(".{stem}-upload"));

    // Copy before removing the old logo so re-selecting the saved file still works.
    std::fs::copy(&source, &temp).map_err(|e| format!("{}: {e}", temp.display()))?;
    remove_existing_logos(&dir, project)?;
    std::fs::rename(&temp, &dest).map_err(|e| format!("{}: {e}", dest.display()))?;
    Ok(dest.to_string_lossy().into_owned())
}

fn remove_project_logo_sync(app: &AppHandle, project: &str) -> Result<(), String> {
    let dir = project_logos_dir(app)?;
    remove_existing_logos(&dir, project)
}

#[tauri::command]
pub async fn save_project_logo(
    app: AppHandle,
    project: String,
    source_path: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        save_project_logo_sync(&app, &project, &source_path)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Drops a logo file the app itself copied in. Logos saved before the key scheme
/// changed live under a stem we can no longer derive, so the caller hands us the
/// path it had stored; anything outside the logo directory is ignored.
fn forget_logo_file_sync(app: &AppHandle, path: &str) -> Result<(), String> {
    let dir = project_logos_dir(app)?;
    let file = expand_home(path);
    if file.parent() != Some(dir.as_path()) || !file.is_file() {
        return Ok(());
    }
    match std::fs::remove_file(&file) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
pub async fn forget_logo_file(app: AppHandle, path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || forget_logo_file_sync(&app, &path))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn remove_project_logo(app: AppHandle, project: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || remove_project_logo_sync(&app, &project))
        .await
        .map_err(|e| e.to_string())?
}

/// Fork (L-428): where a project keeps its own logo, best first. Named logos
/// come before app icons, and app icons before favicons, which are often a
/// tool's default. Only these fixed spots are looked at, never a folder walk.
const LOGO_CANDIDATES: [&str; 41] = [
    "logo.svg",
    "logo.png",
    "icon.svg",
    "icon.png",
    "public/logo.svg",
    "public/logo.png",
    "public/icon.svg",
    "public/icon.png",
    "assets/logo.svg",
    "assets/logo.png",
    "src/assets/logo.svg",
    "src/assets/logo.png",
    "static/logo.svg",
    "static/logo.png",
    "docs/logo.svg",
    "docs/logo.png",
    ".github/logo.svg",
    ".github/logo.png",
    "app/icon.svg",
    "app/icon.png",
    "src/app/icon.svg",
    "src/app/icon.png",
    "app/apple-icon.png",
    "src/app/apple-icon.png",
    "public/apple-touch-icon.png",
    "assets/icon.png",
    "assets/images/icon.png",
    "src-tauri/icons/128x128@2x.png",
    "src-tauri/icons/icon.png",
    "build/icon.png",
    "resources/icon.png",
    "public/favicon.svg",
    "static/favicon.svg",
    "favicon.svg",
    "public/favicon.png",
    "favicon.png",
    "public/favicon.ico",
    "app/favicon.ico",
    "src/app/favicon.ico",
    "static/favicon.ico",
    "favicon.ico",
];

/// Sub-apps of a monorepo, looked at after the project's own root.
const LOGO_PREFIXES: [&str; 8] = [
    "",
    "apps/web/",
    "apps/desktop/",
    "apps/mobile/",
    "web/",
    "frontend/",
    "client/",
    "mobile/",
];

/// The first logo file in the project, if any, no larger than a saved logo may be.
fn find_project_logo(root: &Path) -> Option<PathBuf> {
    LOGO_PREFIXES.iter().find_map(|prefix| {
        LOGO_CANDIDATES.iter().find_map(|name| {
            let path = root.join(format!("{prefix}{name}"));
            let meta = std::fs::metadata(&path).ok()?;
            (meta.is_file() && meta.len() > 0 && meta.len() <= MAX_LOGO_BYTES).then_some(path)
        })
    })
}

#[derive(serde::Serialize)]
pub struct DetectedLogo {
    /// The copy in the app's logo folder, which the webview may load.
    path: String,
    /// False when that copy already held these exact bytes.
    changed: bool,
}

fn detect_project_logo_sync(
    app: &AppHandle,
    project: &str,
    project_path: &str,
) -> Result<Option<DetectedLogo>, String> {
    let root = expand_home(project_path);
    if !root.is_dir() {
        return Ok(None);
    }
    let Some(source) = find_project_logo(&root) else {
        return Ok(None);
    };
    let ext = source
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let dest = project_logos_dir(app)?.join(format!("{}.{ext}", logo_stem(project)));
    if let (Ok(old), Ok(new)) = (std::fs::read(&dest), std::fs::read(&source)) {
        if old == new {
            return Ok(Some(DetectedLogo {
                path: dest.to_string_lossy().into_owned(),
                changed: false,
            }));
        }
    }
    let path = save_project_logo_sync(app, project, &source.to_string_lossy())?;
    Ok(Some(DetectedLogo {
        path,
        changed: true,
    }))
}

/// Fork (L-428): copies the logo a project keeps in its own folder into the
/// app's logo folder, under the project's usual logo name, and returns it;
/// `None` when the project has none. The caller decides whether a picked logo
/// should stand instead; this replaces whatever logo file the project had.
#[tauri::command]
pub async fn detect_project_logo(
    app: AppHandle,
    project: String,
    project_path: String,
) -> Result<Option<DetectedLogo>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        detect_project_logo_sync(&app, &project, &project_path)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("hari-logo-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn put(root: &Path, relative: &str, bytes: &[u8]) {
        let path = root.join(relative);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, bytes).unwrap();
    }

    #[test]
    fn find_project_logo_prefers_a_named_logo_over_a_favicon() {
        let root = scratch("named");
        put(&root, "public/favicon.ico", b"ico");
        put(&root, "public/logo.svg", b"<svg/>");
        assert_eq!(find_project_logo(&root), Some(root.join("public/logo.svg")));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn find_project_logo_looks_in_sub_apps_after_the_root() {
        let root = scratch("monorepo");
        put(&root, "apps/web/public/favicon.svg", b"<svg/>");
        assert_eq!(
            find_project_logo(&root),
            Some(root.join("apps/web/public/favicon.svg"))
        );
        put(&root, "favicon.ico", b"ico");
        assert_eq!(find_project_logo(&root), Some(root.join("favicon.ico")));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn find_project_logo_skips_empty_files_and_finds_none_in_a_bare_folder() {
        let root = scratch("bare");
        assert_eq!(find_project_logo(&root), None);
        put(&root, "logo.png", b"");
        assert_eq!(find_project_logo(&root), None);
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn sanitize_project_key_replaces_unsafe_characters() {
        assert!(sanitize_project_key("agent-terminal").starts_with("agent-terminal-"));
        assert!(sanitize_project_key("foo/bar").starts_with("foo-bar-"));
        assert_eq!(sanitize_project_key("  "), "project");
    }

    #[test]
    fn sanitize_project_key_separates_paths_that_sanitize_alike() {
        // `-` survives and `/` becomes `-`, so only the hash tells these apart.
        assert_ne!(
            sanitize_project_key("/Users/me/cortex-finance/agentbase"),
            sanitize_project_key("/Users/me/cortex/finance/agentbase"),
        );
        // A sibling folder cannot be a filename prefix of its neighbour either.
        let stem = sanitize_project_key("/Users/me/proj");
        assert!(!sanitize_project_key("/Users/me/proj.old").starts_with(&format!("{stem}.")));
    }

    #[test]
    fn sanitize_project_key_shortens_long_paths_without_colliding() {
        let base = "/Users/me/".to_string() + &"deep/".repeat(40);
        let a = sanitize_project_key(&format!("{base}agentbase"));
        let b = sanitize_project_key(&format!("{base}other/agentbase"));
        assert!(a.chars().count() <= MAX_STEM_CHARS);
        assert!(b.chars().count() <= MAX_STEM_CHARS);
        assert_ne!(a, b);
        assert_eq!(a, sanitize_project_key(&format!("{base}agentbase")));
    }
}
