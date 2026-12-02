import { orderedTasks } from "./sessionTasks";
import type { Task, TaskStatus } from "./tasks";

/**
 * Fork (L-440): "Go on". In Tasks mode MonoCode sends this chat's To do tasks
 * to the agent one at a time, after each turn ends. This file is the pure
 * model: the run state, which task is next, when the run stops, the message
 * and the closing summary. `App.tsx` drives it and does the sending.
 */

export const GO_ON_DEFAULT_CAP = 5;
export const GO_ON_MAX_CAP = 50;

/** A cap the user typed, kept to a whole number between 1 and the maximum. */
export function clampGoOnCap(value: unknown): number {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) return GO_ON_DEFAULT_CAP;
  return Math.min(GO_ON_MAX_CAP, Math.max(1, Math.trunc(number)));
}

export type GoOnEndReason =
  | "no-tasks"
  | "cap"
  | "stopped"
  | "error"
  | "usage-limit"
  | "off";

/**
 * - `idle`: Go on is off.
 * - `running`: `phase` says where the current turn is: `ready` (nothing in
 *   flight), `sent` (a task was sent, the turn has not started yet), `working`
 *   (that turn is running). `sent` holds the keys of the tasks sent so far.
 * - `finished`: the run ended for `reason`; kept for the summary line.
 */
export type GoOnRun =
  | { status: "idle" }
  | {
      status: "running";
      cap: number;
      sent: readonly string[];
      phase: "ready" | "sent" | "working";
    }
  | { status: "finished"; cap: number; sent: readonly string[]; reason: GoOnEndReason };

export const GO_ON_IDLE: GoOnRun = { status: "idle" };

/** Starts a run; when a turn is already running, the first task waits for it to end. */
export function startGoOn(cap: number, busy: boolean): GoOnRun {
  return { status: "running", cap: clampGoOnCap(cap), sent: [], phase: busy ? "working" : "ready" };
}

/** Ends a running run for `reason`; any other state is returned as it is. */
export function endGoOn(run: GoOnRun, reason: GoOnEndReason): GoOnRun {
  return run.status === "running"
    ? { status: "finished", cap: run.cap, sent: run.sent, reason }
    : run;
}

/** One thing to send: a task, or one subtask of a task. `key` identifies it within a run. */
export type GoOnItem = {
  key: string;
  taskId: string;
  subtaskId?: string;
  title: string;
  body: string;
};

/**
 * The next To do item of this chat that the run has not sent: a task, then its
 * To do subtasks, in list order. A task is not sent twice in one run even if
 * the agent left it in To do. A task that is not To do can still have To do
 * subtasks.
 */
export function pickNextGoOnItem(
  tasks: readonly Task[],
  sessionId: string,
  sent: readonly string[],
): GoOnItem | null {
  const done = new Set(sent);
  for (const task of orderedTasks(tasks)) {
    if (task.sourceSessionId !== sessionId) continue;
    if (task.status === "todo" && !done.has(task.id)) {
      return { key: task.id, taskId: task.id, title: task.title, body: task.body };
    }
    for (const subtask of task.subtasks ?? []) {
      const key = `${task.id}:${subtask.id}`;
      if (subtask.status === "todo" && !done.has(key)) {
        return {
          key,
          taskId: task.id,
          subtaskId: subtask.id,
          title: `${task.title} › ${subtask.title}`,
          body: "",
        };
      }
    }
  }
  return null;
}

/** What the chat looks like when the driver checks it. */
export type GoOnSnapshot = {
  busy: boolean;
  /** Messages the user queued; they always go first. */
  queued: number;
  approvalPending: boolean;
  usageLimited: boolean;
};

export type GoOnStep = {
  run: GoOnRun;
  /** Present when the driver should send this item now (`index` counts from 1). */
  send?: GoOnItem & { index: number };
};

/**
 * One look at the chat: moves the phase along and says whether to send the
 * next item. Does not know about Stop or a failed turn; the driver ends the run
 * for those with `endGoOn`.
 */
export function goOnStep(
  run: GoOnRun,
  snapshot: GoOnSnapshot,
  tasks: readonly Task[],
  sessionId: string,
): GoOnStep {
  if (run.status !== "running") return { run };
  let phase = run.phase;
  if (phase === "sent" && snapshot.busy) phase = "working";
  if (phase === "working" && !snapshot.busy) phase = "ready";
  if (phase !== "ready" || snapshot.busy) return { run: { ...run, phase } };

  if (snapshot.usageLimited) return { run: endGoOn({ ...run, phase }, "usage-limit") };
  // Queued messages and approvals come first; the run resumes after them.
  if (snapshot.queued > 0 || snapshot.approvalPending) return { run: { ...run, phase } };
  if (run.sent.length >= run.cap) return { run: endGoOn({ ...run, phase }, "cap") };
  const next = pickNextGoOnItem(tasks, sessionId, run.sent);
  if (!next) return { run: endGoOn({ ...run, phase }, "no-tasks") };
  return {
    run: { ...run, phase: "sent", sent: [...run.sent, next.key] },
    send: { ...next, index: run.sent.length + 1 },
  };
}

/** The message Go on sends. The task id lets the agent update the right task. */
export function goOnMessage(item: GoOnItem & { index: number }, cap: number): string {
  const lines = [`Go on (task ${item.index} of ${cap}): ${item.title}`];
  if (item.body.trim()) lines.push("", item.body.trim());
  lines.push(
    "",
    `Task id: ${item.taskId}${item.subtaskId ? ` (subtask ${item.subtaskId})` : ""}`,
    "Work on it, and set its status as you go: in_progress when you start, then review if it needs me, blocked if you cannot continue, or completed when it needs nothing from me.",
  );
  return lines.join("\n");
}

/** The note paths of images in a task description, in order, without repeats. */
export function goOnImageAssets(body: string): string[] {
  const found = new Set<string>();
  for (const match of body.matchAll(/!\[[^\]]*\]\((\/note-assets\/[^)\s]+)\)/g)) {
    if (match[1]) found.add(match[1]);
  }
  return [...found];
}

const STATUS_PHRASE: ReadonlyArray<readonly [TaskStatus, string]> = [
  ["completed", "completed"],
  ["review", "in Review"],
  ["blocked", "blocked"],
  ["in_progress", "in progress"],
  ["todo", "still to do"],
];

const REASON_PHRASE: Record<GoOnEndReason, string> = {
  "no-tasks": "",
  cap: "",
  stopped: "",
  error: " (a turn failed)",
  "usage-limit": " (usage limit)",
  off: " (turned off)",
};

/**
 * The line shown when a run ends, worked out from the statuses the sent tasks
 * have now. No model call.
 */
export function goOnSummary(run: GoOnRun, tasks: readonly Task[]): string | null {
  if (run.status !== "finished") return null;
  const counts = new Map<TaskStatus, number>();
  for (const key of run.sent) {
    const [taskId, subtaskId] = key.split(":");
    const task = tasks.find((row) => row.id === taskId);
    if (!task) continue;
    const status = subtaskId
      ? task.subtasks?.find((subtask) => subtask.id === subtaskId)?.status
      : task.status;
    if (status) counts.set(status, (counts.get(status) ?? 0) + 1);
  }
  const parts = STATUS_PHRASE.flatMap(([status, phrase]) => {
    const count = counts.get(status);
    return count ? [`${count} ${phrase}`] : [];
  });
  const lead = run.reason === "no-tasks" || run.reason === "cap" ? "finished" : "stopped";
  const reason = REASON_PHRASE[run.reason];
  return `Go on ${lead}${reason}: ${parts.length ? parts.join(", ") : "no tasks were sent"}`;
}
