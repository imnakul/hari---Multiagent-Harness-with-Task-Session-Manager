//! Explicit tool stops for the combined resource view; all roots come from live registries.
use crate::process_metrics::{self, Sample};
use crate::process_stats::ProcessRoot;
use std::collections::HashMap;
use tauri::State;

#[tauri::command(async)]
pub fn process_stop_tool(
    harness: State<'_, crate::harness::HarnessHost>,
    pty: State<'_, crate::pty::PtyHost>,
    root_id: String,
    root_pid: u32,
    root_identity: String,
    pid: u32,
    identity: String,
) -> Result<(), String> {
    let mut roots = harness.process_roots();
    roots.extend(pty.process_roots());
    let root = roots
        .iter()
        .find(|root| root.id == root_id && root.pid == root_pid)
        .ok_or("The owning session exited or restarted; refresh the list")?;
    if root.identity.as_deref() != Some(root_identity.as_str()) {
        return Err("The owning session exited or restarted; refresh the list".into());
    }
    let samples =
        process_metrics::owned_snapshot(&roots.iter().map(|root| root.pid).collect::<Vec<_>>())?;
    let targets = validated_targets(root, pid, &identity, &roots, &samples)?;
    for (target, stamp) in &targets {
        if process_metrics::identity(root_pid).as_deref() != Some(root_identity.as_str()) {
            return Err("The owning session exited or changed".into());
        }
        signal_verified(*target, stamp, false)?;
    }
    #[cfg(unix)]
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(2));
        for (target, stamp) in targets {
            let _ = signal_verified(target, &stamp, true);
        }
    });
    Ok(())
}

/// The selected PID must be a current descendant, never a root, app process or
/// a different session. Birth ordering rejects parent PIDs reused after a child started.
fn validated_targets(
    root: &ProcessRoot,
    pid: u32,
    identity: &str,
    roots: &[ProcessRoot],
    samples: &[Sample],
) -> Result<Vec<(u32, String)>, String> {
    let by_pid: HashMap<_, _> = samples.iter().map(|sample| (sample.pid, sample)).collect();
    let current_root = by_pid.get(&root.pid).ok_or("The owning session exited")?;
    let current_identity = process_metrics::sample_identity(current_root);
    if current_identity.is_none() || current_identity != root.identity {
        return Err("The owning session changed; refresh the list".into());
    }
    if roots.iter().any(|root| root.pid == pid) || pid == std::process::id() {
        return Err("Use the session Stop control for an agent or terminal".into());
    }
    let target = by_pid
        .get(&pid)
        .ok_or("This tool exited; refresh the list")?;
    if process_metrics::sample_identity(target).as_deref() != Some(identity) {
        return Err("This tool exited or changed; refresh the list".into());
    }
    let owners: Vec<_> = roots.iter().map(|root| root.pid).collect();
    let owned = process_metrics::tree(&owners, samples);
    let ids = owned.get(&root.pid).ok_or("The owning session exited")?;
    if !ids.contains(&pid) {
        return Err("This tool is not owned by this session".into());
    }
    let tree = process_metrics::tree(&[pid], samples);
    let mut targets = Vec::new();
    for sample in samples
        .iter()
        .filter(|sample| ids.contains(&sample.pid) && tree[&pid].contains(&sample.pid))
    {
        let stamp = process_metrics::sample_identity(sample)
            .ok_or("Tool identity unavailable; refresh the list")?;
        let mut current = sample;
        let mut depth = 0;
        while current.pid != root.pid {
            let parent = by_pid
                .get(&current.parent)
                .ok_or("Tool ancestry changed; refresh the list")?;
            if current.birth < parent.birth || parent.birth == 0 || depth >= samples.len() {
                return Err("Tool ancestry changed; refresh the list".into());
            }
            current = parent;
            depth += 1;
        }
        targets.push((depth, sample.pid, stamp));
    }
    targets.sort_by_key(|(depth, _, _)| std::cmp::Reverse(*depth));
    Ok(targets
        .into_iter()
        .map(|(_, pid, identity)| (pid, identity))
        .collect())
}

#[cfg(windows)]
pub(crate) fn signal_verified(pid: u32, identity: &str, _force: bool) -> Result<(), String> {
    use windows_sys::Win32::{
        Foundation::{CloseHandle, FILETIME},
        System::Threading::{
            GetProcessTimes, OpenProcess, TerminateProcess, PROCESS_QUERY_LIMITED_INFORMATION,
            PROCESS_TERMINATE,
        },
    };
    // Keep the verified kernel handle through termination: PID reuse cannot
    // redirect this request to a replacement process.
    unsafe {
        let handle = OpenProcess(
            PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_TERMINATE,
            0,
            pid,
        );
        if handle.is_null() {
            return Err(std::io::Error::last_os_error().to_string());
        }
        let mut times: [FILETIME; 4] = std::mem::zeroed();
        let ok = GetProcessTimes(
            handle,
            &mut times[0],
            &mut times[1],
            &mut times[2],
            &mut times[3],
        );
        let birth = ((times[0].dwHighDateTime as u64) << 32) | times[0].dwLowDateTime as u64;
        if ok == 0 || format!("{pid}:{birth}") != identity {
            CloseHandle(handle);
            return Err("This tool exited or changed; refresh the list".into());
        }
        let result = TerminateProcess(handle, 1);
        let error = std::io::Error::last_os_error();
        CloseHandle(handle);
        if result == 0 {
            return Err(error.to_string());
        }
    }
    Ok(())
}

#[cfg(unix)]
pub(crate) fn signal_verified(pid: u32, identity: &str, force: bool) -> Result<(), String> {
    let Some(current) = process_metrics::identity(pid) else {
        return Ok(());
    };
    if current != identity {
        return Err("This tool exited or changed; refresh the list".into());
    }
    let signal = if force { libc::SIGKILL } else { libc::SIGTERM };
    let result = unsafe { libc::kill(pid as i32, signal) };
    if result != 0 && std::io::Error::last_os_error().raw_os_error() != Some(libc::ESRCH) {
        return Err(std::io::Error::last_os_error().to_string());
    }
    Ok(())
}

#[cfg(not(any(windows, unix)))]
pub(crate) fn signal_verified(_pid: u32, _identity: &str, _force: bool) -> Result<(), String> {
    Err("Stopping individual tools is unavailable on this platform".into())
}

/// Fork (L-490): ends an Interactive Claude background task (a dev server, a
/// watcher) without asking Claude, like Claude desktop's stop. The task is
/// found by its command under this chat's own Claude only; `false` when that
/// isn't exactly one process tree, so the app asks Claude instead.
#[tauri::command(async)]
pub fn claude_interactive_stop_background(
    harness: State<'_, crate::harness::HarnessHost>,
    pty: State<'_, crate::pty::PtyHost>,
    session_id: String,
    command: String,
) -> Result<bool, String> {
    let needle = squash(&command);
    if needle.chars().count() < 6 {
        return Ok(false);
    }
    let mut roots = harness.process_roots();
    roots.extend(pty.process_roots());
    let id = crate::claude_interactive::pty_id(&session_id);
    let Some(root) = roots.iter().find(|root| root.id == id) else {
        return Ok(false);
    };
    let owners: Vec<_> = roots.iter().map(|root| root.pid).collect();
    let samples = process_metrics::owned_snapshot(&owners)?;
    let owned = process_metrics::tree(&owners, &samples);
    let ids = owned.get(&root.pid).cloned().unwrap_or_default();
    let Some(pid) = pick_background(&needle, root.pid, &ids, &samples, command_line) else {
        return Ok(false);
    };
    let identity = samples
        .iter()
        .find(|sample| sample.pid == pid)
        .and_then(process_metrics::sample_identity)
        .ok_or("The task exited")?;
    let targets = validated_targets(root, pid, &identity, &roots, &samples)?;
    for (target, stamp) in &targets {
        signal_verified(*target, stamp, false)?;
    }
    #[cfg(unix)]
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(2));
        for (target, stamp) in targets {
            let _ = signal_verified(target, &stamp, true);
        }
    });
    Ok(true)
}

/// Letters and digits only, lower case: quoting and escaping differ between
/// the command Claude ran and the shell's own command line.
fn squash(text: &str) -> String {
    text.chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

/// The one top-most process under the chat's Claude whose command line holds
/// the task's command; `None` when there is none or more than one.
fn pick_background(
    needle: &str,
    root: u32,
    ids: &[u32],
    samples: &[Sample],
    line: impl Fn(u32) -> Option<String>,
) -> Option<u32> {
    let matches: std::collections::HashSet<u32> = ids
        .iter()
        .copied()
        .filter(|pid| *pid != root)
        .filter(|pid| line(*pid).is_some_and(|text| squash(&text).contains(needle)))
        .collect();
    let parents: HashMap<_, _> = samples.iter().map(|s| (s.pid, s.parent)).collect();
    let top: Vec<u32> = matches
        .iter()
        .copied()
        .filter(|pid| {
            let mut current = *pid;
            for _ in 0..samples.len() {
                match parents.get(&current) {
                    Some(parent) if *parent != root && *parent != 0 => {
                        if matches.contains(parent) {
                            return false;
                        }
                        current = *parent;
                    }
                    _ => break,
                }
            }
            true
        })
        .collect();
    match top[..] {
        [pid] => Some(pid),
        _ => None,
    }
}

#[cfg(windows)]
pub(crate) fn command_line(pid: u32) -> Option<String> {
    use windows_sys::Win32::{
        Foundation::{CloseHandle, HANDLE},
        System::Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION},
    };
    #[repr(C)]
    struct UnicodeString {
        length: u16,
        maximum: u16,
        buffer: *const u16,
    }
    #[link(name = "ntdll", kind = "raw-dylib")]
    extern "system" {
        fn NtQueryInformationProcess(
            handle: HANDLE,
            class: u32,
            info: *mut core::ffi::c_void,
            length: u32,
            returned: *mut u32,
        ) -> i32;
    }
    // ProcessCommandLineInformation (Windows 8.1+): readable with limited rights.
    const COMMAND_LINE: u32 = 60;
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if handle.is_null() {
            return None;
        }
        let mut needed = 0u32;
        NtQueryInformationProcess(handle, COMMAND_LINE, std::ptr::null_mut(), 0, &mut needed);
        let mut text = None;
        if needed as usize >= std::mem::size_of::<UnicodeString>() && needed < 1 << 20 {
            let mut buffer = vec![0u64; (needed as usize).div_ceil(8)];
            let status = NtQueryInformationProcess(
                handle,
                COMMAND_LINE,
                buffer.as_mut_ptr().cast(),
                needed,
                &mut needed,
            );
            let value = &*(buffer.as_ptr() as *const UnicodeString);
            if status >= 0 && !value.buffer.is_null() {
                let chars = std::slice::from_raw_parts(value.buffer, value.length as usize / 2);
                text = Some(String::from_utf16_lossy(chars));
            }
        }
        CloseHandle(handle);
        text
    }
}

#[cfg(target_os = "linux")]
pub(crate) fn command_line(pid: u32) -> Option<String> {
    let raw = std::fs::read(format!("/proc/{pid}/cmdline")).ok()?;
    Some(String::from_utf8_lossy(&raw).replace('\0', " "))
}

#[cfg(all(unix, not(target_os = "linux")))]
pub(crate) fn command_line(pid: u32) -> Option<String> {
    let output = std::process::Command::new("ps")
        .args(["-ww", "-o", "args=", "-p", &pid.to_string()])
        .output()
        .ok()?;
    Some(String::from_utf8_lossy(&output.stdout).into_owned())
}

#[cfg(not(any(windows, unix)))]
pub(crate) fn command_line(_pid: u32) -> Option<String> {
    None
}

/// The console host (conhost.exe) serving `pid` (L-492), for naming it in the
/// process list. Read-only; the low two bits of the answer are flags.
#[cfg(windows)]
pub(crate) fn console_host(pid: u32) -> Option<u32> {
    use windows_sys::Win32::{
        Foundation::{CloseHandle, HANDLE},
        System::Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION},
    };
    #[link(name = "ntdll", kind = "raw-dylib")]
    extern "system" {
        fn NtQueryInformationProcess(
            handle: HANDLE,
            class: u32,
            info: *mut core::ffi::c_void,
            length: u32,
            returned: *mut u32,
        ) -> i32;
    }
    // ProcessConsoleHostProcess, as Task Manager and Process Explorer use.
    const CONSOLE_HOST: u32 = 49;
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if handle.is_null() {
            return None;
        }
        let mut value = 0usize;
        let status = NtQueryInformationProcess(
            handle,
            CONSOLE_HOST,
            (&mut value as *mut usize).cast(),
            std::mem::size_of::<usize>() as u32,
            std::ptr::null_mut(),
        );
        CloseHandle(handle);
        let host = (value & !3) as u32;
        (status >= 0 && host != 0).then_some(host)
    }
}

#[cfg(not(windows))]
pub(crate) fn console_host(_pid: u32) -> Option<u32> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn background_task_is_found_by_its_command_under_this_claude_only() {
        let rows = vec![
            sample(100, 1, 10),
            sample(101, 100, 11), // bash -c "... eval 'npx expo start' ..."
            sample(102, 101, 12), // node expo start
            sample(103, 100, 13), // an MCP server
        ];
        let lines = |pid: u32| {
            Some(match pid {
                101 => r#"bash.exe -c -l "eval 'npx expo start --port 8081' < /dev/null""#.into(),
                102 => "node.exe expo start --port 8081".into(),
                103 => "node mcp-server.js".into(),
                _ => "claude --resume".into(),
            })
        };
        let ids = [100, 101, 102, 103];
        let needle = squash("npx expo start --port 8081");
        assert_eq!(pick_background(&needle, 100, &ids, &rows, lines), Some(101));
        // Only the child process names it: still that one tree.
        assert_eq!(
            pick_background(&squash("expo start --port 8081"), 100, &ids, &rows, lines),
            Some(101)
        );
        assert_eq!(
            pick_background(&squash("npm run dev"), 100, &ids, &rows, lines),
            None
        );
        // Two separate matches are ambiguous: the app asks Claude instead.
        let twin = |pid: u32| {
            Some(
                if pid == 101 || pid == 103 {
                    "npm run dev"
                } else {
                    "x"
                }
                .into(),
            )
        };
        assert_eq!(
            pick_background(&squash("npm run dev"), 100, &ids, &rows, twin),
            None
        );
    }
    fn sample(pid: u32, parent: u32, birth: u64) -> Sample {
        Sample {
            pid,
            parent,
            birth,
            name: "tool".into(),
            cpu_ns: Some(0),
            memory: Some(1),
        }
    }
    fn root(pid: u32, birth: u64) -> ProcessRoot {
        ProcessRoot {
            id: format!("chat-{pid}"),
            pid,
            identity: Some(format!("{pid}:{birth}")),
            cwd: "/repo".into(),
            kind: "structured".into(),
            idle_ms: 0,
        }
    }
    #[test]
    fn only_the_selected_tools_owned_tree_is_stopped_children_first() {
        let root = root(100, 10);
        let rows = vec![
            sample(100, 1, 10),
            sample(101, 100, 11),
            sample(102, 101, 12),
            sample(103, 100, 13),
        ];
        assert_eq!(
            validated_targets(&root, 101, "101:11", std::slice::from_ref(&root), &rows).unwrap(),
            vec![(102, "102:12".into()), (101, "101:11".into())]
        );
    }
    #[test]
    fn refuses_agents_unknown_processes_reused_pids_and_other_owned_trees() {
        let first = root(100, 10);
        let second = root(200, 20);
        let roots = vec![first.clone(), second];
        let rows = vec![
            sample(100, 1, 10),
            sample(101, 100, 11),
            sample(200, 1, 20),
            sample(201, 200, 21),
        ];
        for (pid, stamp) in [
            (100, "100:10"),
            (999, "999:1"),
            (101, "101:9"),
            (201, "201:21"),
        ] {
            assert!(validated_targets(&first, pid, stamp, &roots, &rows).is_err());
        }
        let mut reused = rows.clone();
        reused[0].birth = 30;
        assert!(validated_targets(&first, 101, "101:11", &roots, &reused).is_err());
    }
    #[test]
    fn refuses_unreadable_birth_times_and_reused_parent_links() {
        let root = root(100, 10);
        for birth in [0, 9] {
            let rows = vec![sample(100, 1, 10), sample(101, 100, birth)];
            assert!(validated_targets(
                &root,
                101,
                &format!("101:{birth}"),
                std::slice::from_ref(&root),
                &rows
            )
            .is_err());
        }
    }
}
