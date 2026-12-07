//! Fork (Hari, L-480): one-time import of the data that builds released under
//! the app's former name wrote, so an existing install keeps its chats,
//! projects, Sakhas, settings and accounts after the move to Hari.
//!
//! This module and `src/platform/legacy/legacyNames.ts` are the only places
//! in the code that know the former names. `monocode2harimigration.md` at the
//! repository root lists what changed.
//!
//! What it does, once, before Tauri creates any window (the WebView profile,
//! and with it localStorage, lives in the app's local data folder):
//! - copies the former app data folders (roaming, local, config) to Hari's,
//!   renaming files and folders that carry the former names;
//! - copies each SQLite database with `VACUUM INTO` (a consistent snapshot,
//!   even while the former app runs), then renames its tables, columns,
//!   indexes and triggers, and the stored names and ids inside it;
//! - rewrites JSON files the same way (object keys, single-token values, and
//!   paths that point into the former folders);
//! - merges `~/.<former>` into `~/.hari`;
//! - copies the ClickUp token and the phone-link identity in the keyring.
//!
//! What it leaves alone: free text (chat messages, notes, memory files) and
//! every path that does not point into the former app folders, so project
//! folders keep their real names. The former folders are never changed or
//! deleted. Nothing here may stop the app from starting: failures are logged
//! and recorded in the marker file.

use rusqlite::{params, Connection, OpenFlags};
use serde_json::Value;
use std::borrow::Cow;
use std::fs;
use std::path::{Path, PathBuf};

/// The desktop app's identifier before the rename. A build whose identifier
/// starts with `IDENTIFIER` imports from the one that starts with this.
const LEGACY_IDENTIFIER: &str = "com.monocode.desktop";
const IDENTIFIER: &str = "com.nakulsrivastava.hari.desktop";
/// Folders in the home folder: (former, current).
const HOME_DIRS: [(&str, &str); 2] = [(".monocode", ".hari"), (".monocode-host", ".hari-host")];
/// Keyring service of the ClickUp token: (former, current, account).
const KEYRING_CLICKUP: (&str, &str, &str) = (
    "com.monocode.clickup",
    "com.nakulsrivastava.hari.clickup",
    "personal-token",
);
/// Keyring service of the phone-link identity; its account names the
/// `mobile-access.json` path in the app data folder.
const KEYRING_MOBILE: (&str, &str) = ("com.monocode.mobile", "com.nakulsrivastava.hari.mobile");
/// Aside's models.json keys that builds before L-283 wrote.
const LEGACY_ASIDE_PREFIX: &str = "monocode-";
/// Written to Hari's app data folder once the import has run.
const MARKER: &str = ".legacy-import.json";
/// The database whose presence means Hari already has its own data.
const MAIN_DB: &str = "hari.db";
/// Folders copied byte for byte: browser profiles.
const VERBATIM_DIRS: [&str; 3] = ["EBWebView", "WebKit", "webkitgtk"];

/// Literal renames applied before the word rules (most specific first).
const LITERALS: [(&str, &str); 6] = [
    (
        "com.hardbeat920.monocode-mobile",
        "com.nakulsrivastava.hari.phone",
    ),
    (
        "com.hardbeat920.monocodemobile",
        "com.nakulsrivastava.hari.phone",
    ),
    ("com.monocode.", "com.nakulsrivastava.hari."),
    ("railmonospinnedchange", "railsakhaspinnedchange"),
    ("monoartifact", "sakhaartifact"),
    ("--mono-", "--sakha-"),
];
/// Text that, right before "mono", makes it a font name, not the feature.
const FONT_SUFFIXES: [&str; 10] = [
    "font-",
    "system-",
    "sf-",
    "taste-",
    "geist-",
    "jetbrains-",
    "reddit-",
    "cascadia-",
    "ui-",
    "--",
];
const FONT_WORDS: [&str; 20] = [
    "Font",
    "Reddit",
    "Geist",
    "Cascadia",
    "SF",
    "Liberation",
    "Roboto",
    "Ubuntu",
    "Sans",
    "Plex",
    "Fira",
    "Space",
    "Noto",
    "Source",
    "Courier",
    "DejaVu",
    "Nerd",
    "JetBrains",
    "IBM",
    "Menlo",
];
const FONT_IDENTS: [&str; 6] = ["JetBrains", "SF", "Geist", "Cascadia", "Fira", "Roboto"];

/// True for an Aside provider key that an earlier build wrote.
pub(crate) fn is_legacy_aside_provider(name: &str) -> bool {
    name.starts_with(LEGACY_ASIDE_PREFIX)
}

/// Renames the former brand to Hari and the former agent name to Sakha, by
/// the same rules the code rename used. Returns the input when nothing
/// matches.
pub(crate) fn rename(text: &str) -> Cow<'_, str> {
    if !text.to_ascii_lowercase().contains("mono") {
        return Cow::Borrowed(text);
    }
    let mut out = text.to_string();
    for (from, to) in LITERALS {
        if out.contains(from) {
            out = out.replace(from, to);
        }
    }
    let out = rename_feature(&rename_brand(&out));
    if out == text {
        Cow::Borrowed(text)
    } else {
        Cow::Owned(out)
    }
}

fn rename_brand(text: &str) -> String {
    let bytes = text.as_bytes();
    let lower = text.to_ascii_lowercase();
    let mut out = String::with_capacity(text.len());
    let mut last = 0;
    let mut from = 0;
    while let Some(found) = lower[from..].find("monocode") {
        let start = from + found;
        let end = start + "monocode".len();
        from = end;
        if matches!(bytes.get(end), Some(b'x' | b'X')) {
            continue;
        }
        let word = &text[start..end];
        let replacement = if word == "MONOCODE" {
            "HARI"
        } else if word.starts_with('M') {
            "Hari"
        } else {
            "hari"
        };
        out.push_str(&text[last..start]);
        out.push_str(replacement);
        last = end;
    }
    out.push_str(&text[last..]);
    out
}

fn rename_feature(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = String::with_capacity(text.len());
    let mut last = 0;
    let mut i = 0;
    while i + 4 <= bytes.len() {
        let word = &text.as_bytes()[i..i + 4];
        let kind = match word {
            b"mono" => Some(0),
            b"Mono" => Some(1),
            b"MONO" => Some(2),
            _ => None,
        };
        let Some(kind) = kind else {
            i += 1;
            continue;
        };
        let before = if i == 0 { None } else { Some(bytes[i - 1]) };
        let alnum = |c: Option<u8>| c.is_some_and(|c| c.is_ascii_alphanumeric());
        let ok_before = match kind {
            1 => {
                !alnum(before)
                    || before.is_some_and(|c| c.is_ascii_lowercase() || c.is_ascii_digit())
            }
            _ => !alnum(before),
        };
        let next = bytes.get(i + 4).copied();
        let next2 = bytes.get(i + 5).copied();
        let mut plural = false;
        let ok_after = if kind == 2 {
            if next == Some(b'S') && !next2.is_some_and(|c| c.is_ascii_alphabetic()) {
                plural = true;
                true
            } else {
                !next.is_some_and(|c| c.is_ascii_alphabetic())
            }
        } else if next == Some(b's') && !next2.is_some_and(|c| c.is_ascii_lowercase()) {
            plural = true;
            true
        } else {
            !next.is_some_and(|c| c.is_ascii_lowercase())
        };
        let prefix = &text[i.saturating_sub(16)..i];
        if !ok_before || !ok_after || is_font(prefix, kind == 1) {
            i += 1;
            continue;
        }
        out.push_str(&text[last..i]);
        out.push_str(match kind {
            0 => "sakha",
            1 => "Sakha",
            _ => "SAKHA",
        });
        let end = i + 4 + usize::from(plural);
        if plural {
            out.push(if kind == 2 { 'S' } else { 's' });
        }
        last = end;
        i = end;
    }
    out.push_str(&text[last..]);
    out
}

/// True when the text right before "mono" names a font ("Geist Mono",
/// `font-mono`, `JetBrainsMono`).
fn is_font(prefix: &str, title: bool) -> bool {
    let lower = prefix.to_ascii_lowercase();
    if FONT_SUFFIXES.iter().any(|s| lower.ends_with(s))
        || lower.ends_with("font_")
        || FONT_WORDS
            .iter()
            .any(|w| prefix.ends_with(&format!("{w} ")))
    {
        return true;
    }
    title && FONT_IDENTS.iter().any(|w| prefix.ends_with(w))
}

/// True for a value that is one name or id, not text or a path.
fn is_token(text: &str) -> bool {
    !text.is_empty()
        && text.len() <= 200
        && text
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"_.:$@#+=-".contains(&c))
}

/// A former folder and where its contents now live, in the spellings the
/// app stores (native and with forward slashes).
#[derive(Clone, Debug)]
struct Move {
    from: Vec<String>,
    to: Vec<String>,
}

#[derive(Default)]
struct Context {
    moves: Vec<Move>,
    errors: Vec<String>,
}

impl Context {
    fn add_move(&mut self, from: &Path, to: &Path) {
        let native = |p: &Path| p.to_string_lossy().into_owned();
        let forward = |p: &Path| native(p).replace('\\', "/");
        let mut from_all = vec![native(from)];
        let mut to_all = vec![native(to)];
        if forward(from) != native(from) {
            from_all.push(forward(from));
            to_all.push(forward(to));
        }
        self.moves.push(Move {
            from: from_all,
            to: to_all,
        });
    }

    fn error(&mut self, what: impl std::fmt::Display) {
        let line = what.to_string();
        eprintln!("[legacy-import] {line}");
        self.errors.push(line);
    }

    /// Rewrites a stored string: paths into the former folders move with
    /// their contents; a single name or id is renamed; JSON is rewritten
    /// inside. Anything else (free text) is left as it is.
    fn string(&self, text: &str) -> Option<String> {
        let trimmed = text.trim_start();
        if trimmed.starts_with('{') || trimmed.starts_with('[') {
            if let Ok(value) = serde_json::from_str::<Value>(text) {
                let (next, changed) = self.json(value);
                return changed.then(|| next.to_string());
            }
        }
        if let Some(moved) = self.paths(text) {
            return Some(moved);
        }
        if is_token(text) {
            if let Cow::Owned(next) = rename(text) {
                return Some(next);
            }
        }
        None
    }

    fn paths(&self, text: &str) -> Option<String> {
        let mut out = text.to_string();
        let mut changed = false;
        for movement in &self.moves {
            for (from, to) in movement.from.iter().zip(&movement.to) {
                let mut search = 0;
                while let Some(found) = out[search..].find(from.as_str()) {
                    let start = search + found;
                    let tail_start = start + from.len();
                    let tail_len = out[tail_start..]
                        .find(|c: char| c.is_whitespace() || "\"'<>|`),;".contains(c))
                        .unwrap_or(out.len() - tail_start);
                    let tail = &out[tail_start..tail_start + tail_len];
                    let renamed_tail: String = tail
                        .split_inclusive(['/', '\\'])
                        .map(|part| rename(part).into_owned())
                        .collect();
                    let replacement = format!("{to}{renamed_tail}");
                    out.replace_range(start..tail_start + tail_len, &replacement);
                    search = start + replacement.len();
                    changed = true;
                }
            }
        }
        changed.then_some(out)
    }

    fn json(&self, value: Value) -> (Value, bool) {
        match value {
            Value::String(text) => match self.string(&text) {
                Some(next) => (Value::String(next), true),
                None => (Value::String(text), false),
            },
            Value::Array(items) => {
                let mut changed = false;
                let items = items
                    .into_iter()
                    .map(|item| {
                        let (next, c) = self.json(item);
                        changed |= c;
                        next
                    })
                    .collect();
                (Value::Array(items), changed)
            }
            Value::Object(map) => {
                let mut changed = false;
                let mut next = serde_json::Map::new();
                for (key, item) in map {
                    let key = if is_token(&key) {
                        match rename(&key) {
                            Cow::Owned(renamed) => {
                                changed = true;
                                renamed
                            }
                            Cow::Borrowed(_) => key,
                        }
                    } else {
                        key
                    };
                    let (item, c) = self.json(item);
                    changed |= c;
                    // A key already in its new form wins over a renamed one.
                    next.entry(key).or_insert(item);
                }
                (Value::Object(next), changed)
            }
            other => (other, false),
        }
    }
}

/// The base folders Tauri puts app folders in: roaming data, local data and
/// config (the same folder on some systems).
fn base_dirs() -> Vec<PathBuf> {
    let env = |key: &str| {
        std::env::var_os(key)
            .filter(|v| !v.is_empty())
            .map(PathBuf::from)
    };
    let home = crate::dirs_home().map(PathBuf::from);
    let mut dirs: Vec<PathBuf> = Vec::new();
    #[cfg(windows)]
    {
        dirs.extend(env("APPDATA"));
        dirs.extend(env("LOCALAPPDATA"));
    }
    #[cfg(target_os = "macos")]
    {
        dirs.extend(home.as_ref().map(|h| h.join("Library/Application Support")));
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        dirs.extend(env("XDG_DATA_HOME").or_else(|| home.as_ref().map(|h| h.join(".local/share"))));
        dirs.extend(env("XDG_CONFIG_HOME").or_else(|| home.as_ref().map(|h| h.join(".config"))));
    }
    let _ = (&env, &home);
    dirs.dedup();
    dirs
}

/// Imports the former app's data when this build has none of its own yet.
/// Never fails: problems are logged and recorded in the marker file.
pub fn run(identifier: &str) {
    let Some(suffix) = identifier.strip_prefix(IDENTIFIER) else {
        return;
    };
    let legacy_identifier = format!("{LEGACY_IDENTIFIER}{suffix}");
    let bases = base_dirs();
    let Some(data_base) = bases.first() else {
        return;
    };
    let data_dir = data_base.join(identifier);
    if data_dir.join(MARKER).exists() || data_dir.join(MAIN_DB).exists() {
        return;
    }
    let pairs: Vec<(PathBuf, PathBuf)> = bases
        .iter()
        .map(|base| (base.join(&legacy_identifier), base.join(identifier)))
        .filter(|(from, _)| from.is_dir())
        .collect();
    if pairs.is_empty() {
        return;
    }
    let home = crate::dirs_home().map(PathBuf::from);
    let mut ctx = Context::default();
    for (from, to) in &pairs {
        ctx.add_move(from, to);
    }
    if let Some(home) = &home {
        for (from, to) in HOME_DIRS {
            ctx.add_move(&home.join(from), &home.join(to));
        }
    }
    for (from, to) in &pairs {
        if let Err(error) = copy_tree(from, to, &mut ctx) {
            ctx.error(format!("copy {} failed: {error}", from.display()));
        }
    }
    if let Some(home) = &home {
        for (from, to) in HOME_DIRS {
            let from = home.join(from);
            if from.is_dir() {
                if let Err(error) = copy_tree(&from, &home.join(to), &mut ctx) {
                    ctx.error(format!("copy {} failed: {error}", from.display()));
                }
            }
        }
    }
    copy_keyring(&data_base.join(&legacy_identifier), &data_dir, &mut ctx);
    let marker = serde_json::json!({
        "version": 1,
        "from": pairs.iter().map(|(from, _)| from.to_string_lossy()).collect::<Vec<_>>(),
        "at": std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or_default(),
        "errors": ctx.errors,
    });
    if let Err(error) = fs::create_dir_all(&data_dir)
        .and_then(|_| fs::write(data_dir.join(MARKER), marker.to_string()))
    {
        eprintln!("[legacy-import] could not write the marker: {error}");
    }
}

/// Copies `from` into `to`, renaming names and rewriting databases and JSON.
/// Entries that already exist in `to` are kept.
fn copy_tree(from: &Path, to: &Path, ctx: &mut Context) -> std::io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let kind = entry.file_type()?;
        let name = entry.file_name().to_string_lossy().into_owned();
        let source = entry.path();
        if kind.is_symlink() {
            continue;
        }
        if kind.is_dir() {
            if VERBATIM_DIRS.contains(&name.as_str()) {
                let target = to.join(&name);
                if !target.exists() {
                    if let Err(error) = copy_verbatim(&source, &target) {
                        ctx.error(format!("copy {} failed: {error}", source.display()));
                    }
                }
                continue;
            }
            if let Err(error) = copy_tree(&source, &to.join(rename(&name).as_ref()), ctx) {
                ctx.error(format!("copy {} failed: {error}", source.display()));
            }
            continue;
        }
        if is_db_sidecar(&name) && source.with_file_name(db_of_sidecar(&name)).exists() {
            continue;
        }
        let target = to.join(rename(&name).as_ref());
        if target.exists() {
            continue;
        }
        if let Err(error) = copy_file(&source, &target, &name, ctx) {
            ctx.error(format!("copy {} failed: {error}", source.display()));
        }
    }
    Ok(())
}

fn copy_verbatim(from: &Path, to: &Path) -> std::io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let kind = entry.file_type()?;
        let target = to.join(entry.file_name());
        if kind.is_dir() {
            copy_verbatim(&entry.path(), &target)?;
        } else if kind.is_file() {
            fs::copy(entry.path(), target)?;
        }
    }
    Ok(())
}

fn is_db_sidecar(name: &str) -> bool {
    ["-wal", "-shm", "-journal"]
        .iter()
        .any(|s| name.ends_with(s))
}

fn db_of_sidecar(name: &str) -> &str {
    ["-wal", "-shm", "-journal"]
        .iter()
        .find_map(|s| name.strip_suffix(s))
        .unwrap_or(name)
}

fn copy_file(source: &Path, target: &Path, name: &str, ctx: &mut Context) -> std::io::Result<()> {
    let lower = name.to_ascii_lowercase();
    if lower.ends_with(".db") || lower.ends_with(".sqlite") || lower.ends_with(".sqlite3") {
        match copy_database(source, target, ctx) {
            Ok(()) => return Ok(()),
            Err(error) => {
                let _ = fs::remove_file(target);
                ctx.error(format!(
                    "{} copied as a plain file ({error})",
                    source.display()
                ));
                fs::copy(source, target)?;
                return Ok(());
            }
        }
    }
    if lower.ends_with(".json") || lower.ends_with(".jsonl") {
        let text = match fs::read_to_string(source) {
            Ok(text) => text,
            Err(_) => {
                fs::copy(source, target)?;
                return Ok(());
            }
        };
        let next = if lower.ends_with(".jsonl") {
            rewrite_json_lines(&text, ctx)
        } else {
            rewrite_json_text(&text, ctx)
        };
        return fs::write(target, next.as_deref().unwrap_or(&text));
    }
    fs::copy(source, target).map(|_| ())
}

fn rewrite_json_text(text: &str, ctx: &Context) -> Option<String> {
    let value: Value = serde_json::from_str(text).ok()?;
    let (next, changed) = ctx.json(value);
    if !changed {
        return None;
    }
    if text.contains('\n') {
        serde_json::to_string_pretty(&next).ok()
    } else {
        Some(next.to_string())
    }
}

fn rewrite_json_lines(text: &str, ctx: &Context) -> Option<String> {
    let mut changed = false;
    let lines: Vec<String> = text
        .split('\n')
        .map(|line| match rewrite_json_text(line, ctx) {
            Some(next) => {
                changed = true;
                next
            }
            None => line.to_string(),
        })
        .collect();
    changed.then(|| lines.join("\n"))
}

/// Snapshots a database with `VACUUM INTO`, then renames what is inside.
fn copy_database(source: &Path, target: &Path, ctx: &mut Context) -> Result<(), String> {
    let old = Connection::open_with_flags(
        source,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )
    .map_err(|e| e.to_string())?;
    old.execute("VACUUM INTO ?1", params![target.to_string_lossy()])
        .map_err(|e| e.to_string())?;
    drop(old);
    let conn = Connection::open(target).map_err(|e| e.to_string())?;
    rewrite_database(&conn, ctx)
}

fn quote(name: &str) -> String {
    format!("\"{}\"", name.replace('"', "\"\""))
}

/// Renames tables, columns, indexes, triggers and views, then the stored
/// names, ids and paths in text columns.
fn rewrite_database(conn: &Connection, ctx: &mut Context) -> Result<(), String> {
    conn.execute_batch("PRAGMA foreign_keys = OFF; BEGIN;")
        .map_err(|e| e.to_string())?;
    let result = rewrite_schema(conn).and_then(|tables| rewrite_values(conn, &tables, ctx));
    match result {
        Ok(()) => conn.execute_batch("COMMIT;").map_err(|e| e.to_string()),
        Err(error) => {
            let _ = conn.execute_batch("ROLLBACK;");
            Err(error)
        }
    }
}

fn rewrite_schema(conn: &Connection) -> Result<Vec<String>, String> {
    let rows = |sql: &str| -> Result<Vec<(String, String, Option<String>)>, String> {
        let mut statement = conn.prepare(sql).map_err(|e| e.to_string())?;
        let rows = statement
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string());
        rows
    };
    let tables = rows(
        "SELECT type, name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
    )?;
    let mut renamed_tables = Vec::new();
    for (_, table, _) in &tables {
        let columns: Vec<String> = {
            let mut statement = conn
                .prepare(&format!("PRAGMA table_info({})", quote(table)))
                .map_err(|e| e.to_string())?;
            let columns = statement
                .query_map([], |row| row.get::<_, String>(1))
                .map_err(|e| e.to_string())?
                .collect::<Result<Vec<_>, _>>()
                .map_err(|e| e.to_string())?;
            columns
        };
        for column in columns {
            if let Cow::Owned(next) = rename(&column) {
                conn.execute_batch(&format!(
                    "ALTER TABLE {} RENAME COLUMN {} TO {}",
                    quote(table),
                    quote(&column),
                    quote(&next)
                ))
                .map_err(|e| e.to_string())?;
            }
        }
        let name = match rename(table) {
            Cow::Owned(next) => {
                conn.execute_batch(&format!(
                    "ALTER TABLE {} RENAME TO {}",
                    quote(table),
                    quote(&next)
                ))
                .map_err(|e| e.to_string())?;
                next
            }
            Cow::Borrowed(_) => table.clone(),
        };
        renamed_tables.push(name);
    }
    let others = rows(
        "SELECT type, name, sql FROM sqlite_master WHERE type IN ('index', 'trigger', 'view') AND sql IS NOT NULL",
    )?;
    for (kind, name, sql) in others {
        let Some(sql) = sql else { continue };
        let next_name = rename(&name);
        let next_sql = rename(&sql);
        if matches!(next_name, Cow::Borrowed(_)) && matches!(next_sql, Cow::Borrowed(_)) {
            continue;
        }
        let kind = kind.to_ascii_uppercase();
        conn.execute_batch(&format!("DROP {kind} IF EXISTS {}", quote(&name)))
            .map_err(|e| e.to_string())?;
        conn.execute_batch(&next_sql).map_err(|e| e.to_string())?;
    }
    Ok(renamed_tables)
}

fn rewrite_values(conn: &Connection, tables: &[String], ctx: &mut Context) -> Result<(), String> {
    for table in tables {
        let without_rowid: bool = conn
            .query_row(
                "SELECT sql LIKE '%WITHOUT ROWID%' FROM sqlite_master WHERE type = 'table' AND name = ?1",
                params![table],
                |row| row.get(0),
            )
            .unwrap_or(false);
        if without_rowid {
            ctx.error(format!(
                "table {table} has no rowid; its values were not renamed"
            ));
            continue;
        }
        let columns: Vec<String> = {
            let mut statement = conn
                .prepare(&format!("PRAGMA table_info({})", quote(table)))
                .map_err(|e| e.to_string())?;
            let columns = statement
                .query_map([], |row| row.get::<_, String>(1))
                .map_err(|e| e.to_string())?
                .collect::<Result<Vec<_>, _>>()
                .map_err(|e| e.to_string())?;
            columns
        };
        for column in columns {
            let select = format!(
                "SELECT rowid, {c} FROM {t} WHERE typeof({c}) = 'text' AND {c} LIKE '%mono%'",
                c = quote(&column),
                t = quote(table)
            );
            let updates: Vec<(i64, String)> = {
                let mut statement = conn.prepare(&select).map_err(|e| e.to_string())?;
                let rows = statement
                    .query_map([], |row| {
                        Ok((row.get::<_, i64>(0)?, row.get::<_, String>(1)?))
                    })
                    .map_err(|e| e.to_string())?;
                let mut updates = Vec::new();
                for row in rows {
                    let (rowid, text) = row.map_err(|e| e.to_string())?;
                    if let Some(next) = ctx.string(&text) {
                        updates.push((rowid, next));
                    }
                }
                updates
            };
            let update = format!(
                "UPDATE {t} SET {c} = ?1 WHERE rowid = ?2",
                c = quote(&column),
                t = quote(table)
            );
            for (rowid, next) in updates {
                if let Err(error) = conn.execute(&update, params![next, rowid]) {
                    ctx.error(format!(
                        "{table}.{column} row {rowid} kept its value: {error}"
                    ));
                }
            }
        }
    }
    Ok(())
}

/// Copies the keyring entries the app reads by service name.
fn copy_keyring(legacy_data_dir: &Path, data_dir: &Path, ctx: &mut Context) {
    let (from, to, account) = KEYRING_CLICKUP;
    copy_secret((from, account), (to, account), ctx);
    let file = "mobile-access.json";
    let from_account = format!("desktop:{}", legacy_data_dir.join(file).display());
    let to_account = format!("desktop:{}", data_dir.join(file).display());
    copy_secret(
        (KEYRING_MOBILE.0, &from_account),
        (KEYRING_MOBILE.1, &to_account),
        ctx,
    );
}

fn copy_secret(from: (&str, &str), to: (&str, &str), ctx: &mut Context) {
    let Ok(source) = keyring::Entry::new(from.0, from.1) else {
        return;
    };
    let Ok(secret) = source.get_password() else {
        return;
    };
    let Ok(target) = keyring::Entry::new(to.0, to.1) else {
        return;
    };
    if matches!(target.get_password(), Err(keyring::Error::NoEntry)) {
        if let Err(error) = target.set_password(&secret) {
            ctx.error(format!("keyring {} was not copied: {error}", to.0));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn renames_the_brand_and_the_agent_name_by_word() {
        assert_eq!(rename("monocode.db"), "hari.db");
        assert_eq!(rename("MonoCode"), "Hari");
        assert_eq!(rename("MONOCODE_HOST"), "HARI_HOST");
        assert_eq!(rename("monos"), "sakhas");
        assert_eq!(rename("mono_blocks"), "sakha_blocks");
        assert_eq!(rename("monoId"), "sakhaId");
        assert_eq!(rename("MonoCodexStore"), "SakhaCodexStore");
        assert_eq!(rename("codex-monos"), "codex-sakhas");
        assert_eq!(rename("mono-chat:abc"), "sakha-chat:abc");
        assert_eq!(
            rename("com.monocode.desktop"),
            "com.nakulsrivastava.hari.desktop"
        );
        assert_eq!(rename("MONOS_ENABLED"), "SAKHAS_ENABLED");
    }

    #[test]
    fn leaves_fonts_and_other_words_alone() {
        for text in [
            "system-mono",
            "sf-mono",
            "font-mono",
            "monospace",
            "monotonic",
            "monochrome",
            "monorepo",
            "Geist Mono",
            "JetBrainsMono",
            "MONOCHROME",
        ] {
            assert_eq!(rename(text), text, "{text}");
        }
    }

    fn context() -> Context {
        let mut ctx = Context::default();
        ctx.add_move(
            Path::new("/home/me/.local/share/com.monocode.desktop"),
            Path::new("/home/me/.local/share/com.nakulsrivastava.hari.desktop"),
        );
        ctx
    }

    #[test]
    fn moves_paths_into_the_former_folders_and_keeps_others() {
        let ctx = context();
        assert_eq!(
            ctx.string("/home/me/.local/share/com.monocode.desktop/monos/pip/memory.md")
                .as_deref(),
            Some("/home/me/.local/share/com.nakulsrivastava.hari.desktop/sakhas/pip/memory.md")
        );
        assert_eq!(ctx.string("/home/me/code/mono-clone"), None);
        assert_eq!(ctx.string("Ask Mono about monocode"), None);
    }

    #[test]
    fn rewrites_json_keys_and_single_token_values() {
        let ctx = context();
        let next = ctx
            .string(
                r#"{"monoId":"mono:1","kind":"mono","cwd":"/home/me/mono-clone","note":"hi Mono"}"#,
            )
            .unwrap();
        let value: Value = serde_json::from_str(&next).unwrap();
        assert_eq!(value["sakhaId"], "sakha:1");
        assert_eq!(value["kind"], "sakha");
        assert_eq!(value["cwd"], "/home/me/mono-clone");
        assert_eq!(value["note"], "hi Mono");
    }

    #[test]
    fn renames_tables_columns_indexes_and_values() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE mono_turns (id TEXT PRIMARY KEY, mono_id TEXT, body TEXT);
             CREATE INDEX idx_mono_turns_mono ON mono_turns(mono_id);
             INSERT INTO mono_turns VALUES ('t1', 'mono:pip', 'Hello Mono');",
        )
        .unwrap();
        let mut ctx = context();
        rewrite_database(&conn, &mut ctx).unwrap();
        let (sakha_id, body): (String, String) = conn
            .query_row("SELECT sakha_id, body FROM sakha_turns", [], |row| {
                Ok((row.get(0)?, row.get(1)?))
            })
            .unwrap();
        assert_eq!(sakha_id, "sakha:pip");
        assert_eq!(body, "Hello Mono");
        let index: String = conn
            .query_row(
                "SELECT name FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(index, "idx_sakha_turns_sakha");
        assert!(ctx.errors.is_empty());
    }

    #[test]
    fn copies_a_folder_with_renamed_names_and_rewritten_files() {
        let root = std::env::temp_dir().join(format!("hari-legacy-{}", uuid::Uuid::new_v4()));
        let from = root.join("com.monocode.desktop");
        let to = root.join("com.nakulsrivastava.hari.desktop");
        fs::create_dir_all(from.join("monos/pip")).unwrap();
        fs::create_dir_all(from.join("EBWebView/monos")).unwrap();
        fs::write(from.join("monos/pip/memory.md"), "Mono's notes").unwrap();
        fs::write(from.join("settings.json"), r#"{"monosEnabled":true}"#).unwrap();
        {
            let conn = Connection::open(from.join("monocode.db")).unwrap();
            conn.execute_batch(
                "CREATE TABLE mono_blocks (body TEXT); INSERT INTO mono_blocks VALUES ('x');",
            )
            .unwrap();
        }
        let mut ctx = Context::default();
        ctx.add_move(&from, &to);
        copy_tree(&from, &to, &mut ctx).unwrap();
        assert_eq!(
            fs::read_to_string(to.join("sakhas/pip/memory.md")).unwrap(),
            "Mono's notes"
        );
        assert_eq!(
            fs::read_to_string(to.join("settings.json")).unwrap(),
            r#"{"sakhasEnabled":true}"#
        );
        assert!(to.join("EBWebView/monos").is_dir());
        let conn = Connection::open(to.join("hari.db")).unwrap();
        let count: i64 = conn
            .query_row("SELECT count(*) FROM sakha_blocks", [], |row| row.get(0))
            .unwrap();
        assert_eq!(count, 1);
        assert!(from.join("monocode.db").exists());
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn knows_the_aside_keys_earlier_builds_wrote() {
        assert!(is_legacy_aside_provider("monocode-claude"));
        assert!(!is_legacy_aside_provider("hari-claude"));
    }
}
