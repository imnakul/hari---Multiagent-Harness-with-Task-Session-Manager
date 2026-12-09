import type { Session } from "../../features/sessions/model/session";
import { sessionNeedsInput } from "../../features/sessions/model/session";

/** One process inside a row, in tree order (`depth` 0 is the row's root). */
export type ProcessDetail = {
  pid: number;
  /** Native birth stamp; missing readings never authorize Stop. */
  identity?: string | null;
  parent: number;
  /** Executable or command name; empty when the OS gives none. */
  name: string;
  depth: number;
  cpu: number | null;
  memory: number | null;
  /** GPU %, Windows only; null while measuring or where the OS has no counter. */
  gpu?: number | null;
  /** WebView2 helpers: their role flags; others: the command line, shortened. */
  command?: string | null;
  /** Console hosts: the owned row (root id) whose console this is. */
  consoleFor?: string | null;
};
export type OwnedProcess = {
  root: {
    id: string;
    pid: number;
    identity?: string | null;
    cwd: string;
    kind: "interactive" | "structured" | "terminal";
    idleMs: number;
  };
  cpu: number | null;
  memory: number | null;
  gpu?: number | null;
  processes: number;
  status: "live" | "unavailable" | "exited";
  children: ProcessDetail[];
};
/** MonoCode's own process tree (host and web view), minus the owned rows. */
export type AppProcess = {
  pid: number;
  /** Null until a second sample, or when no app process could be read. */
  cpu: number | null;
  memory: number | null;
  gpu?: number | null;
  processes: number;
  /** Processes counted but not readable; `cpu`/`memory` sum the rest. */
  unreadable: number;
  children: ProcessDetail[];
};
/** The Activity tracker's notes worker: state, today's counts, and its live `agy`. */
export type ActivityTrackerUsage = {
  phase: "off" | "idle" | "queued" | "writing" | "backoff" | "paused";
  enabled: boolean;
  today: { calls: number; notes: number; failures: number };
  runningPid?: number;
  /** The `agy` process tree while a note is being written, split off the app's. */
  process: AppProcess | null;
};
export type ProcessMonitorStats = {
  app: AppProcess;
  /** Fork (L-207): the Browser's pages, split off the app's tree. */
  browser?: AppProcess | null;
  activity?: ActivityTrackerUsage | null;
  owned: OwnedProcess[];
};

/** One line describing the Activity tracker for the Process Monitor. */
export function activitySummary(usage: ActivityTrackerUsage): string {
  if (!usage.enabled) return "AI notes off · prompts still logged locally";
  const state = {
    off: "Off",
    idle: "Idle",
    queued: "Note queued",
    writing: "Writing a note with agy",
    backoff: "Waiting to retry agy",
    paused: "Paused — agy needs attention",
  }[usage.phase];
  const { notes, calls, failures } = usage.today;
  const parts = [
    state,
    `${notes} ${notes === 1 ? "note" : "notes"} today`,
    `${calls} agy ${calls === 1 ? "call" : "calls"}`,
  ];
  if (failures > 0) parts.push(`${failures} failed`);
  return parts.join(" · ");
}
/**
 * Bottom-bar totals over the app and every live row. Each total sums the parts that
 * have a reading, so one unreadable chat cannot blank the chip; a total is `null`
 * only when no part has a reading. `partial` is true when any part was skipped.
 */
export function processTotals(
  app: AppProcess,
  rows: OwnedProcess[],
  browser?: AppProcess | null,
  activity?: AppProcess | null,
): {
  cpu: number | null;
  memory: number | null;
  gpu: number | null;
  partial: boolean;
} {
  const live = rows.filter((r) => r.status !== "exited");
  const parts = [app, browser, activity, ...live].filter(
    (part): part is AppProcess | OwnedProcess => part != null,
  );
  const sum = (values: (number | null | undefined)[]): number | null => {
    const known = values.filter((v): v is number => v != null);
    return known.length ? known.reduce((n, v) => n + v, 0) : null;
  };
  const gpu = sum(parts.map((p) => p.gpu));
  return {
    cpu: sum(parts.map((p) => p.cpu)),
    memory: sum(parts.map((p) => p.memory)),
    // Summed like Task Manager's per-process column, so cap at a full GPU.
    gpu: gpu == null ? null : Math.min(100, gpu),
    partial: parts.some(
      (p) =>
        p.cpu == null ||
        p.memory == null ||
        ("status" in p && p.status === "unavailable"),
    ),
  };
}
export function processSessionId(row: OwnedProcess): string {
  return row.root.kind === "interactive"
    ? row.root.id.replace(/^claude-interactive:/, "")
    : row.root.id;
}
export function processIdleCandidate(
  row: OwnedProcess,
  session?: Session,
): boolean {
  // Let recent native output settle; manual row Stop can interrupt any work.
  // Interactive Claude always runs its MCP servers as children, so its extra
  // processes don't mean work; the caller's ready-state check covers it (L-492).
  return (
    row.status === "live" &&
    row.root.idleMs >= 2000 &&
    (row.processes === 1 || row.root.kind === "interactive") &&
    !!session &&
    !session.busy &&
    !session.backgroundTasks?.length &&
    !session.pendingForm &&
    !sessionNeedsInput(session)
  );
}
/**
 * Merges a fresh sample into the shown rows. Rows keep the place they had
 * (L-477): the host lists them from an unordered map, so a stop or a new chat
 * could reshuffle the list under the pointer. A row that has gone shows as
 * Exited where it was for one sample, then leaves; new rows join at the end.
 */
export function retainExitedProcesses(
  previous: OwnedProcess[],
  current: OwnedProcess[],
): OwnedProcess[] {
  const keyOf = (r: OwnedProcess): string => `${r.root.id}:${r.root.pid}`;
  const fresh = new Map(current.map((r) => [keyOf(r), r]));
  const kept: OwnedProcess[] = [];
  for (const r of previous) {
    const now = fresh.get(keyOf(r));
    if (now) {
      kept.push(now);
      fresh.delete(keyOf(r));
    } else if (r.status !== "exited")
      kept.push({ ...r, status: "exited", cpu: null, memory: null, children: [] });
  }
  return [...kept, ...fresh.values()];
}
export function processMemory(bytes: number | null): string {
  if (bytes == null) return "unavailable";
  return bytes >= 1024 ** 3
    ? `${(bytes / 1024 ** 3).toFixed(1)} GiB`
    : `${Math.round(bytes / 1024 ** 2)} MiB`;
}
export function processPercent(value: number): string {
  return `${value.toFixed(1)}%`;
}
export function processIdleAge(ms: number): string {
  return ms < 1000
    ? "active now"
    : ms < 60000
      ? `idle ${Math.floor(ms / 1000)}s`
      : `idle ${Math.floor(ms / 60000)}m`;
}
const WEB_VIEW_SERVICES: Record<string, string> = {
  network: "network",
  storage: "storage",
  audio: "sound",
  video_capture: "camera",
};
/**
 * Friendly label for a listed process (L-492). WebView2 children share one exe
 * name, so their role comes from their command-line flags; a console host is
 * named after the chat or terminal it serves, when known.
 */
export function processLabel(
  detail: ProcessDetail,
  appPid: number,
  consoleTitle?: string,
): string {
  const name = detail.name.toLowerCase();
  if (name === "msedgewebview2.exe") {
    if (detail.parent === appPid) return "Web view (main)";
    const flags = detail.command ?? "";
    const type = /--type=([\w-]+)/.exec(flags)?.[1];
    if (type === "gpu-process") return "Web view · GPU (draws the window)";
    if (type === "renderer") return "Web view · page";
    if (type === "crashpad-handler") return "Web view · crash reporter";
    if (type === "utility") {
      const sub = /--utility-sub-type=([\w.]+)/.exec(flags)?.[1] ?? "";
      const service = WEB_VIEW_SERVICES[sub.split(".")[0] ?? ""];
      return service ? `Web view · ${service}` : "Web view · service";
    }
    return "Web view helper";
  }
  if (name === "conhost.exe")
    return consoleTitle ? `Console for ${consoleTitle}` : "Console host";
  return detail.name || "Unnamed process";
}
/**
 * The arguments of a shown command line, without the program's own path (L-492):
 * `"C:\x\cmd.exe" /c aside.exe` gives `/c aside.exe`. Empty when there are none.
 */
export function processArguments(command: string | null | undefined): string {
  const text = (command ?? "").trim();
  if (!text || text.startsWith("--type=")) return "";
  const rest = text.startsWith('"')
    ? text.slice(text.indexOf('"', 1) + 1)
    : text.replace(/^\S+/, "");
  return text.startsWith('"') && text.indexOf('"', 1) < 0 ? "" : rest.trim();
}
