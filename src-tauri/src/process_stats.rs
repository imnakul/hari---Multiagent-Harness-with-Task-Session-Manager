//! Owned-process registry bridge. No arbitrary PID input and no background sampler.
use crate::process_gpu::GpuSampler;
use crate::process_metrics::{self, CpuHistory};
use serde::Serialize;
use std::collections::HashMap;
use std::sync::Mutex;
use tauri::State;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ProcessRoot {
    pub id: String,
    pub pid: u32,
    pub identity: Option<String>,
    pub cwd: String,
    pub kind: String,
    pub idle_ms: u64,
}

#[derive(Default)]
pub struct ProcessStats {
    cpu: Mutex<CpuHistory>,
    gpu: Mutex<GpuSampler>,
    /// Command lines by process identity: a process keeps its command line, so
    /// each one is read once while it lives.
    commands: Mutex<HashMap<String, Option<String>>>,
}

/// GPU % by PID, or `None` while measuring or on platforms without counters.
type GpuReadings = Option<HashMap<u32, f64>>;

/// Sum for a set of processes; a process missing from the counters uses no GPU.
fn gpu_total(ids: &[u32], gpu: &GpuReadings) -> Option<f64> {
    gpu.as_ref().map(|by_pid| {
        ids.iter()
            .filter_map(|id| by_pid.get(id))
            .sum::<f64>()
            .min(100.0)
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessRow {
    root: ProcessRoot,
    cpu: Option<f64>,
    memory: Option<u64>,
    gpu: Option<f64>,
    processes: usize,
    status: &'static str,
    children: Vec<ProcessDetail>,
}

/// One process inside a row, for the read-only expanded list.
#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessDetail {
    pid: u32,
    identity: Option<String>,
    parent: u32,
    name: String,
    depth: usize,
    cpu: Option<f64>,
    memory: Option<u64>,
    gpu: Option<f64>,
    /// What the process runs (L-492): WebView2 helpers give only their role
    /// flags; others their command line, shortened.
    command: Option<String>,
    /// For a console host (conhost.exe), the owned chat or terminal it serves.
    console_for: Option<String>,
}

/// MonoCode's own process tree (host plus WebView2 or WebKit helpers), minus the
/// chat and terminal trees listed separately. Read failures are counted, not hidden,
/// so one sandboxed helper cannot blank the whole total.
#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUsage {
    pid: u32,
    cpu: Option<f64>,
    memory: Option<u64>,
    gpu: Option<f64>,
    processes: usize,
    unreadable: usize,
    children: Vec<ProcessDetail>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessMonitorStats {
    app: AppUsage,
    owned: Vec<ProcessRow>,
    /// The Browser tabs' own WebView2 profile (L-207), split out of the app.
    browser: Option<AppUsage>,
    /// Activity tracker: today's agy notes usage, plus the live `agy` process
    /// (split out of the app's tree like the Browser) while a note is written.
    activity: ActivityUsage,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivityUsage {
    #[serde(flatten)]
    tracker: crate::activity::agent::AgentUsage,
    process: Option<AppUsage>,
}

pub(crate) fn has_descendants(pid: u32) -> Result<bool, String> {
    #[cfg(target_os = "macos")]
    if process_metrics::has_child(pid)? {
        return Ok(true);
    }
    let samples = process_metrics::snapshot()?;
    let trees = process_metrics::tree(&[pid], &samples);
    // Missing root is an uncertain exit, never permission to kill a reused PID.
    Ok(!samples.iter().any(|r| r.pid == pid) || trees.get(&pid).is_none_or(|ids| ids.len() > 1))
}

/// The processes `tree` assigned to `root`, depth-first from the root (depth 0).
/// Empty when the root has exited. Siblings keep snapshot order.
fn details(
    root: u32,
    ids: &[u32],
    samples: &[process_metrics::Sample],
    cpu: &HashMap<u32, Option<f64>>,
    gpu: &GpuReadings,
) -> Vec<ProcessDetail> {
    let by_pid: HashMap<u32, &process_metrics::Sample> = samples
        .iter()
        .filter(|s| ids.contains(&s.pid))
        .map(|s| (s.pid, s))
        .collect();
    let mut kids: HashMap<u32, Vec<u32>> = HashMap::new();
    for s in samples
        .iter()
        .filter(|s| s.pid != root && by_pid.contains_key(&s.pid))
    {
        kids.entry(s.parent).or_default().push(s.pid);
    }
    let mut out = Vec::new();
    let mut seen = std::collections::HashSet::new();
    let mut stack = vec![(root, 0)];
    while let Some((pid, depth)) = stack.pop() {
        let Some(s) = by_pid.get(&pid) else { continue };
        if !seen.insert(pid) {
            continue;
        }
        out.push(ProcessDetail {
            pid,
            identity: process_metrics::sample_identity(s),
            parent: s.parent,
            name: s.name.clone(),
            depth,
            cpu: cpu.get(&pid).copied().flatten(),
            memory: s.memory,
            gpu: gpu_total(&[pid], gpu),
            command: None,
            console_for: None,
        });
        if let Some(children) = kids.get(&pid) {
            stack.extend(children.iter().rev().map(|c| (*c, depth + 1)));
        }
    }
    out
}

/// The part of a command line worth showing. WebView2 helpers carry dozens of
/// flags; only their role (`--type`, `--utility-sub-type`) says what they do.
fn describe_command(name: &str, command: &str) -> Option<String> {
    if name.eq_ignore_ascii_case("msedgewebview2.exe") {
        let role: Vec<&str> = command
            .split_whitespace()
            .map(|token| token.trim_matches('"'))
            .filter(|token| {
                token.starts_with("--type=") || token.starts_with("--utility-sub-type=")
            })
            .collect();
        return (!role.is_empty()).then(|| role.join(" "));
    }
    let text = command.trim();
    (!text.is_empty()).then(|| {
        let mut short: String = text.chars().take(400).collect();
        if short.len() < text.len() {
            short.push('…');
        }
        short
    })
}

/// CPU and memory summed over the readable processes of one tree. A protected or
/// just-exited helper must not blank the whole tree, so each total is `None` only
/// when no process in it has a reading (CPU also waits for a second sample).
fn readable_totals(
    ids: &[u32],
    rows: &[&process_metrics::Sample],
    cpu: &HashMap<u32, Option<f64>>,
) -> (Option<f64>, Option<u64>) {
    let readings: Vec<f64> = ids
        .iter()
        .filter_map(|id| cpu.get(id).copied().flatten())
        .collect();
    let memory: Vec<u64> = rows.iter().filter_map(|s| s.memory).collect();
    (
        (!readings.is_empty()).then(|| readings.iter().sum()),
        (!memory.is_empty()).then(|| memory.iter().sum()),
    )
}

fn app_usage(
    pid: u32,
    trees: &HashMap<u32, Vec<u32>>,
    samples: &[process_metrics::Sample],
    cpu: &HashMap<u32, Option<f64>>,
    gpu: &GpuReadings,
) -> AppUsage {
    let ids = trees.get(&pid).map(Vec::as_slice).unwrap_or_default();
    let rows: Vec<_> = samples.iter().filter(|s| ids.contains(&s.pid)).collect();
    let (cpu_total, memory) = readable_totals(ids, &rows, cpu);
    AppUsage {
        pid,
        cpu: cpu_total,
        memory,
        gpu: gpu_total(ids, gpu),
        processes: ids.len(),
        children: details(pid, ids, samples, cpu, gpu),
        unreadable: rows
            .iter()
            .filter(|s| s.cpu_ns.is_none() || s.memory.is_none())
            .count(),
    }
}

#[tauri::command(async)]
pub fn process_monitor_stats(
    harness: State<'_, crate::harness::HarnessHost>,
    pty: State<'_, crate::pty::PtyHost>,
    stats: State<'_, ProcessStats>,
    browser: State<'_, crate::browser_view::BrowserTabs>,
    activity: State<'_, crate::activity::agent::NotesAgent>,
) -> Result<ProcessMonitorStats, String> {
    let mut roots = harness.process_roots();
    roots.extend(pty.process_roots());
    let app_pid = std::process::id();
    // One snapshot for the app and every owned root: the nearest root claims each
    // process, so chat/terminal subtrees never also count under the app.
    let mut pids: Vec<_> = roots.iter().map(|r| r.pid).collect();
    pids.push(app_pid);
    // The Browser's WebView2 process is the app's child; as its own root it
    // claims its renderers and GPU process, so they leave the app's total.
    let browser_pid = browser.browser_pid().filter(|pid| *pid != app_pid);
    pids.extend(browser_pid);
    let tracker = activity.usage();
    let agy_pid = tracker.running_pid.filter(|pid| *pid != app_pid);
    pids.extend(agy_pid);
    let samples = process_metrics::owned_snapshot(&pids)?;
    let trees = process_metrics::tree(&pids, &samples);
    let gpu = stats.gpu.lock().unwrap_or_else(|e| e.into_inner()).sample();
    let cpu = stats.cpu.lock().unwrap_or_else(|e| e.into_inner()).sample(
        &samples,
        std::time::Instant::now(),
        std::thread::available_parallelism()
            .map(usize::from)
            .unwrap_or(1),
    );
    let owned = roots
        .into_iter()
        .map(|root| {
            let ids = trees.get(&root.pid).cloned().unwrap_or_default();
            let alive = samples.iter().any(|s| s.pid == root.pid);
            let rows: Vec<_> = samples.iter().filter(|s| ids.contains(&s.pid)).collect();
            let (total_cpu, memory) = readable_totals(&ids, &rows, &cpu);
            let unavailable = rows
                .iter()
                .any(|r| r.cpu_ns.is_none() || r.memory.is_none());
            let children = details(root.pid, &ids, &samples, &cpu, &gpu);
            ProcessRow {
                root,
                cpu: total_cpu,
                memory,
                gpu: gpu_total(&ids, &gpu),
                processes: ids.len(),
                children,
                status: if !alive {
                    "exited"
                } else if unavailable {
                    "unavailable"
                } else {
                    "live"
                },
            }
        })
        .collect();
    let browser = browser_pid
        .filter(|pid| samples.iter().any(|s| s.pid == *pid))
        .map(|pid| app_usage(pid, &trees, &samples, &cpu, &gpu));
    let agy = agy_pid
        .filter(|pid| samples.iter().any(|s| s.pid == *pid))
        .map(|pid| app_usage(pid, &trees, &samples, &cpu, &gpu));
    let mut app = app_usage(app_pid, &trees, &samples, &cpu, &gpu);
    let mut owned: Vec<ProcessRow> = owned;
    let (mut browser, mut agy) = (browser, agy);
    {
        let mut cache = stats.commands.lock().unwrap_or_else(|e| e.into_inner());
        // ConPTY's console hosts are the app's children; name the chat each serves.
        let consoles: HashMap<u32, String> = owned
            .iter()
            .filter(|row| row.status != "exited")
            .filter_map(|row| {
                crate::process_stop::console_host(row.root.pid)
                    .map(|host| (host, row.root.id.clone()))
            })
            .collect();
        let mut live = std::collections::HashSet::new();
        let lists = std::iter::once(&mut app.children)
            .chain(owned.iter_mut().map(|row| &mut row.children))
            .chain(browser.iter_mut().map(|usage| &mut usage.children))
            .chain(agy.iter_mut().map(|usage| &mut usage.children));
        for list in lists {
            for item in list.iter_mut() {
                item.console_for = consoles.get(&item.pid).cloned();
                let Some(identity) = item.identity.clone() else {
                    continue;
                };
                item.command = cache
                    .entry(identity.clone())
                    .or_insert_with(|| {
                        crate::process_stop::command_line(item.pid)
                            .and_then(|text| describe_command(&item.name, &text))
                    })
                    .clone();
                live.insert(identity);
            }
        }
        cache.retain(|identity, _| live.contains(identity));
    }
    Ok(ProcessMonitorStats {
        app,
        owned,
        browser,
        activity: ActivityUsage {
            tracker,
            process: agy,
        },
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use process_metrics::Sample;

    fn sample(pid: u32, parent: u32, readable: bool) -> Sample {
        Sample {
            pid,
            parent,
            birth: pid as u64,
            cpu_ns: readable.then_some(0),
            memory: readable.then_some(100),
            name: format!("p{pid}.exe"),
        }
    }

    /// Parking an idle chat relies on this: a tool still running keeps it.
    #[cfg(unix)]
    #[test]
    fn has_descendants_sees_a_running_child() {
        let spawn = |script: &str| {
            std::process::Command::new("/bin/sh")
                .args(["-c", script])
                .spawn()
                .unwrap()
        };
        let mut lone = spawn("exec sleep 20");
        let mut parent = spawn("sleep 3 & wait");
        std::thread::sleep(std::time::Duration::from_millis(500));
        let found = (has_descendants(lone.id()), has_descendants(parent.id()));
        for child in [&mut lone, &mut parent] {
            let _ = child.kill();
            let _ = child.wait();
        }
        assert_eq!(found, (Ok(false), Ok(true)));
    }

    #[test]
    fn app_usage_excludes_owned_subtrees_and_counts_unreadable_helpers() {
        // 1 app, 2 WebView2 browser, 3 sandboxed renderer, 4 chat root, 5 its tool.
        let samples = vec![
            sample(1, 0, true),
            sample(2, 1, true),
            sample(3, 2, false),
            sample(4, 1, true),
            sample(5, 4, true),
        ];
        let trees = process_metrics::tree(&[4, 1], &samples);
        let cpu = HashMap::from([(1, Some(1.5)), (2, Some(2.0)), (3, None), (4, Some(9.0))]);
        // The chat's GPU (pid 4) stays on its own row; pid 3 has no GPU instance.
        let gpu = Some(HashMap::from([(1, 2.0), (2, 5.5), (4, 40.0)]));
        let usage = app_usage(1, &trees, &samples, &cpu, &gpu);
        assert_eq!(
            (usage.cpu, usage.memory, usage.processes, usage.unreadable),
            (Some(3.5), Some(200), 3, 1)
        );
        assert_eq!(usage.gpu, Some(7.5));
        assert_eq!(usage.children[2].gpu, Some(0.0));
        let listed: Vec<_> = usage.children.iter().map(|d| (d.pid, d.depth)).collect();
        assert_eq!(listed, vec![(1, 0), (2, 1), (3, 2)]);
        assert_eq!(
            (usage.children[2].cpu, usage.children[2].memory),
            (None, None)
        );
    }

    #[test]
    fn readable_totals_skip_unreadable_processes_instead_of_blanking() {
        let samples = [sample(4, 1, true), sample(5, 4, false), sample(6, 4, true)];
        let rows: Vec<_> = samples.iter().collect();
        let cpu = HashMap::from([(4, Some(2.0)), (5, None), (6, Some(0.5))]);
        assert_eq!(
            readable_totals(&[4, 5, 6], &rows, &cpu),
            (Some(2.5), Some(200))
        );
        let none = [sample(7, 1, false)];
        let rows: Vec<_> = none.iter().collect();
        assert_eq!(
            readable_totals(&[7], &rows, &HashMap::from([(7, None)])),
            (None, None)
        );
    }

    #[test]
    fn app_usage_waits_for_a_cpu_delta() {
        let samples = vec![sample(1, 0, true)];
        let trees = process_metrics::tree(&[1], &samples);
        let usage = app_usage(1, &trees, &samples, &HashMap::from([(1, None)]), &None);
        assert_eq!(
            (usage.cpu, usage.memory, usage.gpu, usage.unreadable),
            (None, Some(100), None, 0)
        );
    }

    #[test]
    fn details_lists_depth_first_with_names_and_skips_exited_roots() {
        // Root 10 → 11 → 13, and 10 → 12; snapshot order is not tree order.
        let samples = vec![
            sample(13, 11, true),
            sample(10, 0, true),
            sample(12, 10, true),
            sample(11, 10, true),
        ];
        let ids = [10, 11, 12, 13];
        let cpu = HashMap::from([(10, Some(1.0)), (13, Some(0.5))]);
        let listed = details(10, &ids, &samples, &cpu, &None);
        let order: Vec<_> = listed.iter().map(|d| (d.pid, d.depth)).collect();
        assert_eq!(order, vec![(10, 0), (12, 1), (11, 1), (13, 2)]);
        assert_eq!(listed[3].name, "p13.exe");
        assert_eq!((listed[3].parent, listed[3].cpu), (11, Some(0.5)));
        assert!(details(99, &[], &samples, &cpu, &None).is_empty());
    }

    #[test]
    fn describes_webview_helpers_by_role_and_shortens_other_commands() {
        let gpu =
            r"C:\x\msedgewebview2.exe --type=gpu-process --noerrdialogs --gpu-preferences=AAAA";
        assert_eq!(
            describe_command("msedgewebview2.exe", gpu).as_deref(),
            Some("--type=gpu-process")
        );
        let net = r#"msedgewebview2.exe "--type=utility" --utility-sub-type=network.mojom.NetworkService --lang=en"#;
        assert_eq!(
            describe_command("msedgewebview2.exe", net).as_deref(),
            Some("--type=utility --utility-sub-type=network.mojom.NetworkService")
        );
        assert_eq!(
            describe_command("msedgewebview2.exe", "msedgewebview2.exe --embedded"),
            None
        );
        assert_eq!(
            describe_command("cmd.exe", " cmd /c aside.exe mcp ").as_deref(),
            Some("cmd /c aside.exe mcp")
        );
        let long = "x".repeat(500);
        assert_eq!(
            describe_command("node.exe", &long).unwrap().chars().count(),
            401
        );
    }
}
