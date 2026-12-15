//! Fork (L-522): install and update skills with the `skills` CLI, so adding one
//! does not mean opening a terminal and guessing where it landed.
//!
//! Everything goes through `npx skills … -g -a codex`, whose global folder is
//! `~/.agents/skills` — MonoCode's home. The agent name is a path selector, not
//! a statement about Codex. The audit the CLI runs is never bypassed, the
//! argument vector is never a shell string, and the child runs inside a job
//! object with no console window so a cancel leaves nothing behind.
use std::io::{BufRead, BufReader};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};

use serde_json::json;
use tauri::{AppHandle, Emitter, Window};

#[cfg(windows)]
use crate::harness::WindowsJob;
use crate::harness::{gui_search_path, which_in_path};

pub const LOG_EVENT: &str = "skills-install-log";
pub const EXIT_EVENT: &str = "skills-install-exit";

/// The process of the run in flight, so cancel can reach it. One at a time: the
/// CLI writes a shared lock file, and two runs would race over it.
#[derive(Default)]
pub struct InstallHost {
    child: Mutex<Option<Running>>,
}

struct Running {
    child: Child,
    cancelled: bool,
    #[cfg(windows)]
    _job: Option<WindowsJob>,
}

const NO_NPX: &str = "Node's npx was not found. Install Node.js, then try again.";
const BAD_SOURCE: &str = "That doesn't look like a package name, URL or folder.";

/// A source is a package name, a git URL, or a path — never an option and never
/// anything a shell could read as more than one word. The check is a whitelist
/// of shapes rather than a blacklist of characters, so a quoting bug in some
/// later layer still cannot turn it into a second argument.
pub(crate) fn validate_source(raw: &str) -> Result<String, String> {
    let source = raw.trim();
    if source.is_empty() || source.len() > 400 || source.starts_with('-') {
        return Err(BAD_SOURCE.to_owned());
    }
    let bad = source.chars().any(|character| {
        character.is_control()
            || character.is_whitespace()
            || matches!(
                character,
                '&' | '|'
                    | ';'
                    | '<'
                    | '>'
                    | '$'
                    | '`'
                    | '"'
                    | '\''
                    | '('
                    | ')'
                    | '{'
                    | '}'
                    | '*'
                    | '?'
                    | '!'
                    | '\\'
                    | ','
            )
    });
    if bad {
        return Err(BAD_SOURCE.to_owned());
    }
    Ok(source.to_owned())
}

fn npx() -> Result<std::path::PathBuf, String> {
    which_in_path(&gui_search_path(), "npx").ok_or_else(|| NO_NPX.to_owned())
}

/// `-y` before `skills` is npx's own: install the package without a prompt.
/// `-y` after it is the CLI's: do not ask which scope to use.
fn add_args(source: &str) -> Vec<String> {
    vec![
        "-y".to_owned(),
        "skills".to_owned(),
        "add".to_owned(),
        source.to_owned(),
        "-g".to_owned(),
        "-a".to_owned(),
        "codex".to_owned(),
        "-y".to_owned(),
    ]
}

/// `update` has no `--agent` selector, so `-g` is the whole scope. It only
/// touches skills the CLI itself installed (they are the ones in its lock
/// file), never a folder MonoCode synced.
fn update_args(names: &[String]) -> Vec<String> {
    let mut args = vec!["-y".to_owned(), "skills".to_owned(), "update".to_owned()];
    args.extend(names.iter().cloned());
    args.push("-g".to_owned());
    args.push("-y".to_owned());
    args
}

/// What the confirm step shows, and exactly what runs.
pub(crate) fn command_line(args: &[String]) -> String {
    format!("npx {}", args.join(" "))
}

#[tauri::command(async)]
pub fn skills_install_preview(source: String, update: bool) -> Result<String, String> {
    let args = if update {
        update_args(&[])
    } else {
        add_args(&validate_source(&source)?)
    };
    Ok(command_line(&args))
}

fn spawn(args: &[String]) -> Result<Child, String> {
    let mut command = Command::new(npx()?);
    command
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(crate::WINDOWS_BACKGROUND_CREATION_FLAGS);
    }
    command.spawn().map_err(|error| {
        if error.kind() == std::io::ErrorKind::NotFound {
            NO_NPX.to_owned()
        } else {
            format!("Could not start npx: {error}")
        }
    })
}

/// Runs to completion and returns the exit code. Lines reach the page as they
/// arrive; both readers are joined before the exit event, so the log is never
/// missing its last line when the panel reacts to the exit.
#[tauri::command(async)]
pub fn skills_install(
    app: AppHandle,
    window: Window,
    host: tauri::State<'_, Arc<InstallHost>>,
    source: String,
    update: bool,
) -> Result<i32, String> {
    let _ = app;
    let args = if update {
        update_args(&[])
    } else {
        add_args(&validate_source(&source)?)
    };
    {
        let guard = host.child.lock().unwrap_or_else(|error| error.into_inner());
        if guard.is_some() {
            return Err("An install is already running.".to_owned());
        }
    }
    let mut child = spawn(&args)?;
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    #[cfg(windows)]
    let job = WindowsJob::attach(child.id());
    *host.child.lock().unwrap_or_else(|error| error.into_inner()) = Some(Running {
        child,
        cancelled: false,
        #[cfg(windows)]
        _job: job,
    });

    let mut readers = Vec::new();
    let mut drain = |stream: &'static str, pipe: Option<Box<dyn std::io::Read + Send>>| {
        let Some(pipe) = pipe else { return };
        let to = window.clone();
        readers.push(std::thread::spawn(move || {
            for line in BufReader::new(pipe).lines() {
                let Ok(line) = line else { break };
                let _ = to.emit(LOG_EVENT, json!({ "stream": stream, "line": line }));
            }
        }));
    };
    drain(
        "out",
        stdout.map(|pipe| Box::new(pipe) as Box<dyn std::io::Read + Send>),
    );
    drain(
        "err",
        stderr.map(|pipe| Box::new(pipe) as Box<dyn std::io::Read + Send>),
    );
    drop(drain);

    // The child is waited on through the host so a cancel can kill it; the lock
    // is never held across the wait.
    let code = loop {
        {
            let mut guard = host.child.lock().unwrap_or_else(|error| error.into_inner());
            let Some(running) = guard.as_mut() else {
                break -1;
            };
            match running.child.try_wait() {
                Ok(Some(status)) => {
                    let cancelled = running.cancelled;
                    *guard = None;
                    break if cancelled {
                        -2
                    } else {
                        status.code().unwrap_or(-1)
                    };
                }
                Ok(None) => {}
                Err(error) => {
                    *guard = None;
                    let _ = window.emit(
                        EXIT_EVENT,
                        json!({ "code": -1, "error": error.to_string() }),
                    );
                    return Err(format!("Could not wait for npx: {error}"));
                }
            }
        }
        std::thread::sleep(std::time::Duration::from_millis(80));
    };
    for reader in readers {
        let _ = reader.join();
    }
    let _ = window.emit(EXIT_EVENT, json!({ "code": code }));
    Ok(code)
}

/// Kills the run and everything it started. The exit code the run reports then
/// is `-2`, which the page reads as cancelled rather than failed.
#[tauri::command(async)]
pub fn skills_install_cancel(host: tauri::State<'_, Arc<InstallHost>>) -> Result<(), String> {
    let mut guard = host.child.lock().unwrap_or_else(|error| error.into_inner());
    let Some(running) = guard.as_mut() else {
        return Ok(());
    };
    running.cancelled = true;
    // The job object takes the descendants with it; the kill covers the case
    // where attaching to it failed.
    let _ = running.child.kill();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_the_shapes_a_source_can_have() {
        for good in [
            "vercel-labs/agent-skills",
            "owner/repo@v1.2.3",
            "https://github.com/vercel-labs/agent-skills/tree/main/skills/animate",
            "git@github.com:owner/repo.git",
            "ssh://git@host/owner/repo.git",
            "dev.azure.com/org/project/_git/repo",
            "./my-local-skills",
            "example.com",
            "https://example.com/skill.zip",
        ] {
            assert_eq!(validate_source(good).as_deref(), Ok(good), "{good}");
        }
    }

    #[test]
    fn refuses_anything_a_shell_could_split_or_read_as_an_option() {
        for bad in [
            "",
            "   ",
            "-rf",
            "--bypass-audit",
            "owner/repo && rm -rf /",
            "owner/repo; whoami",
            "owner/repo | tee x",
            "owner/repo\nowner/other",
            "owner/repo $(whoami)",
            "owner/repo `whoami`",
            "owner repo",
            "owner/repo\"x",
        ] {
            assert_eq!(validate_source(bad), Err(BAD_SOURCE.to_owned()), "{bad:?}");
        }
        assert!(validate_source(&"a".repeat(401)).is_err());
    }

    #[test]
    fn trims_before_checking() {
        assert_eq!(
            validate_source("  owner/repo  ").as_deref(),
            Ok("owner/repo")
        );
    }

    /// The audit is the CLI's only check on code it is about to put on disk.
    #[test]
    fn never_bypasses_the_audit() {
        let add = add_args("owner/repo");
        let update = update_args(&[]);
        for args in [&add, &update] {
            assert!(!args.iter().any(|arg| arg == "--bypass-audit"));
        }
        assert_eq!(
            command_line(&add),
            "npx -y skills add owner/repo -g -a codex -y"
        );
        assert_eq!(command_line(&update), "npx -y skills update -g -y");
    }

    /// The source must stay one argument, so it can never be read as a flag.
    #[test]
    fn passes_the_source_as_its_own_argument() {
        let args = add_args("owner/repo@v1");
        assert_eq!(args[3], "owner/repo@v1");
        assert_eq!(args.iter().filter(|arg| *arg == "owner/repo@v1").count(), 1);
    }
}
