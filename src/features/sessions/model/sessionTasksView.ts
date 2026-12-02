import { TASK_STATUSES, type Task, type TaskStatus } from "../../tasks/tasks";

/**
 * Fork (L-456): how the Session overview's Tasks tab shows its list. One
 * choice for every chat: the statuses the user has hidden (all show by
 * default), whether the list is split by status, and which status sections
 * are folded (L-459).
 */
export type SessionTasksView = {
  hidden: readonly TaskStatus[];
  groupByStatus: boolean;
  collapsed: readonly TaskStatus[];
};

export const DEFAULT_SESSION_TASKS_VIEW: SessionTasksView = {
  hidden: [],
  groupByStatus: false,
  collapsed: [],
};

const STORAGE_KEY = "monocode.sessionTasks.view";

/** Anything malformed falls back to the default (every status shown, no groups). */
export function parseSessionTasksView(raw: string | null): SessionTasksView {
  if (raw === null) return DEFAULT_SESSION_TASKS_VIEW;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return DEFAULT_SESSION_TASKS_VIEW;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return DEFAULT_SESSION_TASKS_VIEW;
  const record: Record<string, unknown> = { ...value };
  const listed: unknown[] = Array.isArray(record.hidden) ? record.hidden : [];
  const hidden = TASK_STATUSES.filter((status) => listed.includes(status));
  const folded: unknown[] = Array.isArray(record.collapsed) ? record.collapsed : [];
  return {
    // Hiding every status would leave an empty list with no way to tell why.
    hidden: hidden.length === TASK_STATUSES.length ? [] : hidden,
    groupByStatus: record.groupByStatus === true,
    collapsed: TASK_STATUSES.filter((status) => folded.includes(status)),
  };
}

export function loadSessionTasksView(): SessionTasksView {
  try {
    return parseSessionTasksView(localStorage.getItem(STORAGE_KEY));
  } catch {
    return DEFAULT_SESSION_TASKS_VIEW;
  }
}

export function saveSessionTasksView(view: SessionTasksView): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(view));
  } catch {
    /* storage unavailable: the choice just won't persist */
  }
}

/** Flips one status between shown and hidden; never hides the last shown one. */
export function toggleHiddenStatus(
  view: SessionTasksView,
  status: TaskStatus,
): SessionTasksView {
  const hidden = view.hidden.includes(status)
    ? view.hidden.filter((entry) => entry !== status)
    : [...view.hidden, status];
  if (hidden.length >= TASK_STATUSES.length) return view;
  return {
    ...view,
    hidden: TASK_STATUSES.filter((entry) => hidden.includes(entry)),
  };
}

/** Folds or unfolds one status section. */
export function toggleCollapsedStatus(view: SessionTasksView, status: TaskStatus): SessionTasksView {
  const collapsed = view.collapsed.includes(status)
    ? view.collapsed.filter((entry) => entry !== status)
    : TASK_STATUSES.filter((entry) => entry === status || view.collapsed.includes(entry));
  return { ...view, collapsed };
}

/** Tasks split by status in board order, skipping empty statuses. */
export function tasksByStatus(
  tasks: readonly Task[],
): { status: TaskStatus; tasks: Task[] }[] {
  return TASK_STATUSES.flatMap((status) => {
    const rows = tasks.filter((task) => task.status === status);
    return rows.length ? [{ status, tasks: rows }] : [];
  });
}
