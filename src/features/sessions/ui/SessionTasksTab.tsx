import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { RecentProject } from "../../projects/model/recents";
import {
  TASKS_CHANGED_EVENT,
  TASKS_CHANGED_TAURI_EVENT,
  TASK_STATUS_LABELS,
  deleteTask,
  loadTasks,
  peekTasks,
  updateTask,
  type Task,
  type TaskStatus,
} from "../../tasks/tasks";
import {
  replyBlockForTurn,
  sessionTaskGroups,
  specPathFromBody,
  taskMatchesQuery,
} from "../../tasks/sessionTasks";
import { TaskPeekPane } from "../../tasks/ui/TaskPeekPane";
import { TaskStatusIcon, TaskStatusMenu } from "../../tasks/ui/TaskStatusIcon";
import { ZenSplit } from "../../zen/ui/ZenSplit";
import { ChevronDown, File } from "../../../shared/ui/icons";
import { RevealHeight } from "../../../shared/ui/RevealHeight";
import type { Block, Session } from "../model/session";
import { panelPlace, rememberPanelPlace } from "../model/sessionPanelPlace";
import { OpenItemBar, OverviewGroupLabel, OverviewItemRow } from "./OverviewItemRow";
import { useLiveList } from "./useLiveList";
import { useLookExperiment } from "../../settings/model/lookExperimentFlags";
import {
  DEFAULT_SESSION_TASKS_VIEW,
  loadSessionTasksView,
  saveSessionTasksView,
  tasksByStatus,
  toggleCollapsedStatus,
  toggleHiddenStatus,
  type SessionTasksView,
} from "../model/sessionTasksView";
import { SessionTasksViewControls } from "./SessionTasksViewControls";
import { SharedHoverHighlight } from "./SharedHoverHighlight";

const ABSOLUTE = /^(?:[A-Za-z]:[\\/]|[\\/])/;

/** A spec path from a task body, made absolute against the chat's folder. */
function resolveSpecPath(path: string, cwd: string): string {
  return ABSOLUTE.test(path) || !cwd ? path : `${cwd.replace(/[\\/]+$/, "")}/${path}`;
}

function noop(): void {}

/** L-459: a status section's heading is a tinted pill, so it never reads as a task row. */
const STATUS_PILL: Record<TaskStatus, string> = {
  todo: "bg-content/[0.08] hover:bg-content/[0.12]",
  in_progress: "bg-sky-400/[0.14] hover:bg-sky-400/20",
  blocked: "bg-red-400/[0.14] hover:bg-red-400/20",
  review: "bg-amber-400/[0.14] hover:bg-amber-400/20",
  completed: "bg-emerald-400/[0.14] hover:bg-emerald-400/20",
};

/**
 * Fork (L-438): the Session overview's Tasks tab. This chat's tasks, a
 * divider, then the project's other tasks; the editor opens in the bottom half
 * and the scroll position and open task are kept per chat. L-456: a Status
 * checklist hides statuses and "By status" splits each group by status.
 */
export function SessionTasksTab({
  session,
  blocks,
  taskTurns,
  recents,
  query,
  onNavigate,
  onOpenFile,
}: {
  session: Session;
  blocks: readonly Block[];
  /** `taskId → user turn block id` from the chat's overview data. */
  taskTurns: Readonly<Record<string, string>>;
  recents: RecentProject[];
  query: string;
  onNavigate: (blockId: string, quote?: string) => Promise<boolean>;
  onOpenFile: (path: string) => void;
}): ReactNode {
  const { items, loading, error, refresh, patch } = useLiveList<Task>(
    loadTasks,
    peekTasks,
    TASKS_CHANGED_EVENT,
    TASKS_CHANGED_TAURI_EVENT,
  );
  const [openId, setOpenId] = useState<string | null>(() => panelPlace(session.id, "tasks").openId);
  const [actionError, setActionError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const justCompleted = useJustCompleted(items);
  const [view, setView] = useState<SessionTasksView>(loadSessionTasksView);
  const changeView = (next: SessionTasksView): void => {
    setView(next);
    saveSessionTasksView(next);
  };

  // Matching the search, before the Status filter (for its counts).
  const matched = useMemo(() => {
    const found = sessionTaskGroups(items, session.id, session.cwd);
    return {
      thisChat: found.thisChat.filter((task) => taskMatchesQuery(task, query)),
      project: found.project.filter((task) => taskMatchesQuery(task, query)),
    };
  }, [items, session.id, session.cwd, query]);
  const groups = useMemo(() => {
    const shown = (task: Task): boolean => !view.hidden.includes(task.status);
    return {
      thisChat: matched.thisChat.filter(shown),
      project: matched.project.filter(shown),
    };
  }, [matched, view.hidden]);
  const counts = useMemo(() => {
    const result: Record<TaskStatus, number> = {
      todo: 0,
      in_progress: 0,
      blocked: 0,
      review: 0,
      completed: 0,
    };
    for (const task of [...matched.thisChat, ...matched.project]) result[task.status] += 1;
    return result;
  }, [matched]);
  const selected = openId ? (items.find((task) => task.id === openId) ?? null) : null;

  // Back to where the user was: scroll once the list has its rows.
  const restored = useRef(false);
  useEffect(() => {
    const list = listRef.current;
    if (!list || restored.current || loading) return;
    restored.current = true;
    list.scrollTop = panelPlace(session.id, "tasks").scrollTop;
  }, [loading, session.id]);

  // A task deleted elsewhere closes its editor.
  useEffect(() => {
    if (openId && !loading && !items.some((task) => task.id === openId)) setOpenId(null);
  }, [items, loading, openId]);

  const open = (id: string | null): void => {
    setOpenId(id);
    rememberPanelPlace(session.id, "tasks", { openId: id });
  };
  const run = async (action: () => Promise<unknown>): Promise<void> => {
    setActionError(null);
    try {
      await action();
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : "That did not work. Try again.");
    }
    void refresh();
  };
  const changeStatus = (task: Task, status: TaskStatus): void => {
    patch({ ...task, status }, (other) => other.id === task.id);
    void run(() => updateTask(task.id, { status }));
  };
  const remove = async (id: string): Promise<void> => {
    if (openId === id) open(null);
    await run(() => deleteTask(id));
  };
  const replyOf = (task: Task): string | null => {
    const turn = taskTurns[task.id];
    return turn ? replyBlockForTurn(blocks, turn) : null;
  };

  const renderRows = (rows: Task[]): ReactNode => (
    <ul data-shared-hover-continuity className="px-0.5">
      {rows.map((task) => {
        const reply = replyOf(task);
        return (
          <OverviewItemRow
            key={task.id}
            noun="task"
            title={task.title}
            selected={task.id === openId}
            justCompleted={justCompleted.has(task.id)}
            leading={
              <TaskStatusMenu
                iconOnly
                status={task.status}
                onChange={(status) => changeStatus(task, status)}
                className="-ml-0.5 !px-1"
              />
            }
            onOpen={() => open(task.id === openId ? null : task.id)}
            onEdit={() => open(task.id)}
            onDelete={() => void remove(task.id)}
            onJumpToReply={reply ? () => void onNavigate(reply) : undefined}
          />
        );
      })}
    </ul>
  );
  const renderGroup = (rows: Task[]): ReactNode =>
    view.groupByStatus
      ? tasksByStatus(rows).map((section) => {
          const folded = view.collapsed.includes(section.status);
          return (
            <section
              key={section.status}
              aria-label={TASK_STATUS_LABELS[section.status]}
              className="pt-1.5"
            >
              <h4 className="px-1">
                <button
                  type="button"
                  aria-expanded={!folded}
                  title={folded ? "Show these tasks" : "Fold these tasks"}
                  onClick={() => changeView(toggleCollapsedStatus(view, section.status))}
                  className={`inline-flex h-6 items-center gap-1.5 rounded-full pl-1.5 pr-2.5 text-[11px] font-semibold text-content/90 transition-colors duration-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent ${STATUS_PILL[section.status]}`}
                >
                  <ChevronDown
                    aria-hidden
                    className={`size-3 shrink-0 text-content/50 transition-transform duration-150 motion-reduce:transition-none ${
                      folded ? "-rotate-90" : ""
                    }`}
                  />
                  <TaskStatusIcon status={section.status} />
                  <span>{TASK_STATUS_LABELS[section.status]}</span>
                  <span className="font-normal tabular-nums text-content/55">
                    {section.tasks.length}
                  </span>
                </button>
              </h4>
              <RevealHeight open={!folded}>
                <div className="ml-3.5 mt-0.5 border-l border-content/10 pl-1">
                  {renderRows(section.tasks)}
                </div>
              </RevealHeight>
            </section>
          );
        })
      : renderRows(rows);
  const emptyGroup = (matchedCount: number, none: string): ReactNode => (
    <p className="px-2 py-1 text-[12px] text-content/40">
      {matchedCount > 0 ? "Hidden by the Status filter." : none}
    </p>
  );

  const nothingMatched = matched.thisChat.length === 0 && matched.project.length === 0;
  const nothing = groups.thisChat.length === 0 && groups.project.length === 0;
  const spec = selected ? specPathFromBody(selected.body) : null;
  const list = (
    <div className="flex min-h-0 flex-1 flex-col">
      {!loading && items.length > 0 ? (
        <SessionTasksViewControls
          view={view}
          counts={counts}
          onToggleStatus={(status) => changeView(toggleHiddenStatus(view, status))}
          onShowAll={() => changeView({ ...view, hidden: DEFAULT_SESSION_TASKS_VIEW.hidden })}
          onToggleGrouping={() => changeView({ ...view, groupByStatus: !view.groupByStatus })}
        />
      ) : null}
      <div
        ref={listRef}
        onScroll={(event) =>
          rememberPanelPlace(session.id, "tasks", { scrollTop: event.currentTarget.scrollTop })
        }
        className="relative min-h-0 flex-1 overflow-y-auto px-1 pb-3"
      >
        <SharedHoverHighlight />
        {error ? (
          <p role="alert" className="px-2 py-2 text-[12px] text-red-400/90">
            {error}
          </p>
        ) : null}
        {actionError ? (
          <p role="alert" className="px-2 py-1 text-[12px] text-red-400/90">
            {actionError}
          </p>
        ) : null}
        {loading ? (
          <p className="px-2 py-3 text-[12px] text-content/45">Loading tasks…</p>
        ) : nothingMatched ? (
          <p className="px-2 py-3 text-[12px] leading-[18px] text-content/50">
            {query
              ? "No tasks match."
              : "No tasks yet. Turn on Tasks in the composer, or use Send as task."}
          </p>
        ) : nothing ? (
          <p className="px-2 py-3 text-[12px] leading-[18px] text-content/50">
            The Status filter hides every task here.{" "}
            <button
              type="button"
              onClick={() => changeView({ ...view, hidden: DEFAULT_SESSION_TASKS_VIEW.hidden })}
              className="rounded text-accent hover:underline focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
            >
              Show all
            </button>
          </p>
        ) : (
          <>
            <OverviewGroupLabel count={groups.thisChat.length}>This chat</OverviewGroupLabel>
            {groups.thisChat.length ? (
              renderGroup(groups.thisChat)
            ) : (
              emptyGroup(matched.thisChat.length, "None in this chat.")
            )}
            {session.cwd ? (
              <>
                <OverviewGroupLabel divided count={groups.project.length}>
                  Project
                </OverviewGroupLabel>
                {groups.project.length ? (
                  renderGroup(groups.project)
                ) : (
                  emptyGroup(matched.project.length, "None from other chats.")
                )}
              </>
            ) : null}
          </>
        )}
      </div>
    </div>
  );

  return (
    <ZenSplit
      name="session-tasks"
      label="Resize task editor"
      top={list}
      bottom={
        selected ? (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <OpenItemBar
              icon={<TaskStatusIcon status={selected.status} />}
              title={selected.title || "Untitled"}
              noun="task"
              onCollapse={() => open(null)}
            />
            {spec ? (
              <button
                type="button"
                onClick={() => onOpenFile(resolveSpecPath(spec, session.cwd))}
                title={`Open ${spec}`}
                className="mx-2 mt-1.5 flex h-6 shrink-0 items-center gap-1.5 rounded-md px-1.5 text-left text-[12px] text-accent transition-colors duration-100 hover:bg-content/10 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
              >
                <File aria-hidden className="size-3.5 shrink-0" strokeWidth={1.75} />
                <span className="truncate">{spec}</span>
              </button>
            ) : null}
            <TaskPeekPane
              task={selected}
              placement="below"
              showBar={false}
              recents={recents}
              cwd={session.cwd}
              onClose={() => open(null)}
              onDelete={remove}
              onOpenSource={(sessionId, blockId) => {
                if (sessionId === session.id && blockId) void onNavigate(blockId);
              }}
              // Hidden in the bottom half; the panel already sits beside the chat.
              onOpenBeside={noop}
            />
          </div>
        ) : null
      }
    />
  );
}

const JUST_COMPLETED_MS = 1600;

/**
 * Fork (L-443, Finish moments): ids of tasks that turned Completed since the
 * last list, held for a moment so their row can glow. Empty when the
 * experiment is off; the first list never counts.
 */
function useJustCompleted(tasks: readonly Task[]): ReadonlySet<string> {
  const enabled = useLookExperiment("finishMoments");
  const previous = useRef<Map<string, TaskStatus> | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    const before = previous.current;
    previous.current = new Map(tasks.map((task) => [task.id, task.status]));
    if (!enabled || !before) return;
    const done = tasks
      .filter(
        (task) =>
          task.status === "completed" &&
          before.has(task.id) &&
          before.get(task.id) !== "completed",
      )
      .map((task) => task.id);
    if (done.length === 0) return;
    setIds(new Set(done));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setIds(new Set()), JUST_COMPLETED_MS);
  }, [tasks, enabled]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return ids;
}
