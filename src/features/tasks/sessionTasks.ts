import { pathKey } from "../../shared/lib/paths";
import type { Block } from "../sessions/model/session";
import type { Task } from "./tasks";

/**
 * Fork (L-437 to L-440): the per-chat task list. This file holds the pure
 * parts: what Claude is told once when Tasks mode starts, which tasks belong to
 * a chat, and how a typed prompt becomes a task.
 */

/**
 * What the agent is told when Tasks mode starts. Sent once, again only after a
 * compaction or a new native session (see `tasksContextDue`), never every turn.
 * `cli` is the shell-ready app CLI command (`<path> app`).
 */
export function tasksModeContext(cli: string): string {
  return [
    "<monocode_tasks>",
    `This chat has a task list in MonoCode that you and the user both edit. Use it through the app CLI (tasks.list, tasks.read, tasks.write, tasks.delete). Run \`${cli} --help\` for exact commands and JSON fields. In this chat you can use the task list only, inside this project.`,
    "- Put your plan there: tasks, and subtasks under a task for related steps. New items start in todo.",
    "- Move a task to in_progress when you start it.",
    "- Move it to review when it needs the user: something to test, a yes/no, or an answer. Then go on with other work.",
    "- Move it to blocked when you cannot continue. Move it to completed only when it does not need the user.",
    "- When you write a spec and create tasks from it, put the spec file path on the first line of each task's body.",
    "- Do not use the list for one-step requests.",
    "</monocode_tasks>",
  ].join("\n");
}

const RECEIPTS_KEY = "monocode.tasksContext";

/** What a chat's native session was already told about Tasks mode. */
export type TasksContextReceipt = {
  /** The provider session it was given to; absent before the first reply. */
  provider?: string;
};

/**
 * Whether this turn must carry the Tasks instructions: no receipt (the mode
 * was just switched on, or the context was compacted) or a different native
 * session than the one that got them. The provider id arrives with the first
 * reply, so a receipt without one belongs to whichever session that reply started.
 */
export function tasksContextDue(
  receipt: TasksContextReceipt | undefined,
  providerSessionId: string | undefined,
): boolean {
  if (!receipt || !providerSessionId) return true;
  return receipt.provider !== undefined && receipt.provider !== providerSessionId;
}

function readReceipts(): Record<string, TasksContextReceipt> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(RECEIPTS_KEY) ?? "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const result: Record<string, TasksContextReceipt> = {};
    for (const [id, value] of Object.entries(parsed)) {
      const provider =
        value && typeof value === "object" && "provider" in value
          ? (value as { provider?: unknown }).provider
          : undefined;
      result[id] = typeof provider === "string" && provider ? { provider } : {};
    }
    return result;
  } catch {
    return {};
  }
}

function writeReceipts(receipts: Record<string, TasksContextReceipt>): void {
  try {
    localStorage.setItem(RECEIPTS_KEY, JSON.stringify(receipts));
  } catch {
    // Without the receipt the next turn resends the instructions, which is safe.
  }
}

export function tasksContextReceipt(sessionId: string): TasksContextReceipt | undefined {
  return readReceipts()[sessionId];
}

/** Records that a turn the provider accepted carried the instructions. */
export function recordTasksContext(sessionId: string, providerSessionId: string | undefined): void {
  writeReceipts({
    ...readReceipts(),
    [sessionId]: providerSessionId ? { provider: providerSessionId } : {},
  });
}

/** Makes the next turn carry the instructions: Tasks switched on, or context compacted. */
export function forgetTasksContext(sessionId: string): void {
  const receipts = readReceipts();
  if (!(sessionId in receipts)) return;
  delete receipts[sessionId];
  writeReceipts(receipts);
}

// ---------------------------------------------------------------------------
// Which tasks belong to a chat

/** Tasks in their list order: manual position, then oldest first. Archived tasks are left out. */
export function orderedTasks(tasks: readonly Task[]): Task[] {
  return tasks
    .filter((task) => task.archivedAt === undefined)
    .sort(
      (a, b) =>
        (a.sortOrder ?? Number.MAX_SAFE_INTEGER) - (b.sortOrder ?? Number.MAX_SAFE_INTEGER) ||
        a.createdAt - b.createdAt,
    );
}

export type SessionTaskGroups = {
  /** Tasks linked to this chat (`sourceSessionId`). */
  thisChat: Task[];
  /** Tasks of the same project that are not this chat's. */
  project: Task[];
};

/** Splits tasks into the Tasks tab's two groups; a chat without a project has no Project group. */
export function sessionTaskGroups(
  tasks: readonly Task[],
  sessionId: string,
  projectCwd: string | undefined,
): SessionTaskGroups {
  const ordered = orderedTasks(tasks);
  const projectKey = projectCwd ? pathKey(projectCwd) : null;
  return {
    thisChat: ordered.filter((task) => task.sourceSessionId === sessionId),
    project: ordered.filter(
      (task) =>
        task.sourceSessionId !== sessionId &&
        projectKey !== null &&
        task.projectCwd !== undefined &&
        pathKey(task.projectCwd) === projectKey,
    ),
  };
}

/** Case-insensitive match on title, body and subtask titles; a blank query matches all. */
export function taskMatchesQuery(task: Task, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return true;
  return [task.title, task.body, ...(task.subtasks ?? []).map((subtask) => subtask.title)].some(
    (text) => text.toLocaleLowerCase().includes(needle),
  );
}

// ---------------------------------------------------------------------------
// Spec link

const SPEC_PATH = /^(?:spec\s*:\s*)?[`"']?([^\s`"'<>|*?]+\.(?:md|mdx|markdown))[`"']?\s*$/i;

/**
 * The spec file named on the first line of a task's body, or null. Accepts a
 * bare path, a quoted or backticked path, or `Spec: <path>`.
 */
export function specPathFromBody(body: string): string | null {
  const first = body.split(/\r?\n/, 1)[0]?.trim() ?? "";
  const match = SPEC_PATH.exec(first);
  return match?.[1] ?? null;
}

// ---------------------------------------------------------------------------
// Send as task

const TITLE_MAX = 200;

/** The first non-empty line is the title; the rest is the description. */
export function splitTaskPrompt(text: string): { title: string; body: string } {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const index = lines.findIndex((line) => line.trim().length > 0);
  if (index < 0) return { title: "", body: "" };
  const first = lines[index]?.trim() ?? "";
  const rest = lines
    .slice(index + 1)
    .join("\n")
    .trim();
  if (first.length <= TITLE_MAX) return { title: first, body: rest };
  // A long first line keeps its full text in the description.
  return {
    title: `${first.slice(0, TITLE_MAX - 1).trimEnd()}…`,
    body: [first, rest].filter(Boolean).join("\n\n"),
  };
}

// ---------------------------------------------------------------------------
// Jump to reply

/**
 * The block to scroll to for a task written in the user turn `turnBlockId`:
 * the last assistant text before the next user turn, else the turn itself.
 */
export function replyBlockForTurn(blocks: readonly Block[], turnBlockId: string): string | null {
  const start = blocks.findIndex((block) => block.id === turnBlockId);
  if (start < 0) return null;
  let reply: string | null = null;
  for (const block of blocks.slice(start + 1)) {
    if (block.role === "user" && !block.draft) break;
    if (block.role === "assistant" && block.text.trim()) reply = block.id;
  }
  return reply ?? turnBlockId;
}

/** The id of the user turn a chat's latest message belongs to, for linking written tasks. */
export function latestUserTurnId(blocks: readonly Block[]): string | null {
  for (let index = blocks.length - 1; index >= 0; index -= 1) {
    const block = blocks[index];
    if (block?.role === "user" && !block.draft) return block.id;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Send as task: the parent choices

export type TaskChoice = { id: string; title: string };

/** This chat's tasks that can take a subtask: not completed, not archived, in list order. */
export function openTaskChoices(tasks: readonly Task[], sessionId: string): TaskChoice[] {
  return orderedTasks(tasks)
    .filter((task) => task.sourceSessionId === sessionId && task.status !== "completed")
    .map((task) => ({ id: task.id, title: task.title }));
}
