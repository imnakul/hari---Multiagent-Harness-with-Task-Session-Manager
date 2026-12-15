import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { createPortal } from "react-dom";
import { usePresence } from "../../../shared/hooks/usePresence";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { LAYER } from "../../../shared/lib/layers";
import { formatFinishedAt, formatLiveElapsed, type LiveAgent } from "../model/liveAgents";
import { projectKey, projectName } from "../../../shared/lib/paths";
import {
  loadTabGroupColors,
  loadTabGroupCustomColors,
  loadTabGroupLabels,
  loadTabGroupMascots,
  resolveTabGroupColor,
  resolveTabGroupLabel,
  resolveTabGroupMascot,
} from "../../workspace/model/tabGroups";
import { Activity, Check, CircleAlert, Clean, Minimize2, X } from "../../../shared/ui/icons";
import { BoardCountPills } from "../../session-board/ui/BoardCountPills";
import { GlassBackdrop } from "../../../app/shell/GlassBackdrop";
import { HarnessIcon } from "./HarnessIcon";
import { ProjectMascot } from "../../projects/ui/ProjectMascot";
import { TerminalSpinner } from "./TerminalSpinner";
import { useSessionLabel } from "./useSessionMetadata";
import { useSessionAccountLabel } from "./useCompactModelLabels";

/** Fork (L-482): one agent is enough to show the Working card. */
const LIVE_AGENT_MIN = 1;
/** How long the Working panel takes to grow out of the card (and back). */
const OVERLAY_MS = 260;

type Props = {
  agents: LiveAgent[];
  activeSessionId?: string;
  onSelect?: (sessionId: string, intent?: { altKey?: boolean }) => void;
  /** Fork (L-150): hides this card's run; a later run shows again. */
  onDismiss?: (agent: LiveAgent) => void;
  bottomSpacing?: boolean;
  groupLabels?: Record<string, string>;
  groupColors?: Record<string, number>;
  groupCustomColors?: Record<string, string>;
  groupMascots?: Record<string, string>;
};

type Groups = {
  running: LiveAgent[];
  waiting: LiveAgent[];
  /** Finished runs: ones not opened yet first, then opened ones (L-485, L-495). */
  done: LiveAgent[];
};

function groupAgents(agents: LiveAgent[]): Groups {
  const groups: Groups = { running: [], waiting: [], done: [] };
  const opened: LiveAgent[] = [];
  for (const agent of agents) {
    if (agent.needsApproval) groups.waiting.push(agent);
    else if (agent.done && agent.seen) opened.push(agent);
    else if (agent.done) groups.done.push(agent);
    else groups.running.push(agent);
  }
  groups.done.push(...opened);
  return groups;
}

function countsLabel({ running, waiting, done }: Groups): string {
  return [
    running.length ? `${running.length} running` : "",
    waiting.length ? `${waiting.length} needs you` : "",
    done.length ? `${done.length} done` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Fork (L-482): the sidebar's Working row. Styled like Session Manager (icon,
 * label, coloured counts); pressing it grows a Working panel upward from the
 * row, over the sidebar, with Running, Needs attention and Done columns.
 * Done lists finished runs not opened yet (green) above opened ones, which
 * stay for this app run (L-485; one Done column since L-495).
 */
export function LiveAgentsPreview({
  agents,
  activeSessionId,
  onSelect,
  onDismiss,
  bottomSpacing = false,
  groupLabels: groupLabelsProp,
  groupColors: groupColorsProp,
  groupCustomColors: groupCustomColorsProp,
  groupMascots: groupMascotsProp,
}: Props) {
  const [loadedGroupLabels] = useState(loadTabGroupLabels);
  const [loadedGroupColors] = useState(loadTabGroupColors);
  const [loadedGroupCustomColors] = useState(loadTabGroupCustomColors);
  const [loadedGroupMascots] = useState(loadTabGroupMascots);
  const groupLabels = groupLabelsProp ?? loadedGroupLabels;
  const groupColors = groupColorsProp ?? loadedGroupColors;
  const groupCustomColors = groupCustomColorsProp ?? loadedGroupCustomColors;
  const groupMascots = groupMascotsProp ?? loadedGroupMascots;
  const [origin, setOrigin] = useState<DOMRect | null>(null);
  const open = origin !== null;
  const trigger = useRef<HTMLButtonElement>(null);
  const empty = agents.length < LIVE_AGENT_MIN;

  // Nothing left to show: fold the panel away.
  useEffect(() => {
    if (empty) setOrigin(null);
  }, [empty]);

  if (empty) return null;

  const groups = groupAgents(agents);
  const counts = countsLabel(groups);
  const dismissDone = onDismiss && groups.done.length
    ? () => groups.done.forEach((agent) => onDismiss(agent))
    : undefined;
  const close = () => {
    setOrigin(null);
    trigger.current?.focus();
  };

  return (
    <section
      aria-label="Working agents"
      className={`shrink-0 px-2 ${bottomSpacing ? "pb-2" : ""}`}
      data-live-agents-preview="full"
    >
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {agents.length} working agents
      </span>
      {/* Fork (L-482): one row like Session Manager; the whole row opens Working. */}
      <button
        ref={trigger}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Open Working: ${counts}`}
        title={counts}
        data-live-agents-open
        onClick={(event) =>
          open ? close() : setOrigin(event.currentTarget.getBoundingClientRect())
        }
        className={`flex h-8 w-full items-center gap-2 rounded-md px-2 text-left transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
          open
            ? "bg-selection text-content"
            : "text-content/50 hover:bg-content/10 hover:text-content"
        }`}
      >
        <Activity aria-hidden className="size-4 shrink-0 opacity-70" strokeWidth={1.75} />
        <span className="min-w-0 flex-1 truncate text-sm font-medium leading-tight">
          Working
        </span>
        <span data-live-agents-counts className="sr-only">
          {counts}
        </span>
        <BoardCountPills
          counts={{
            inProgress: groups.running.length,
            needsAttention: groups.waiting.length,
            // The row's green count: finished runs not opened yet.
            done: groups.done.filter((agent) => !agent.seen).length,
          }}
        />
      </button>
      <WorkingOverlay
        origin={origin}
        trigger={trigger}
        groups={groups}
        activeSessionId={activeSessionId}
        onClose={close}
        onSelect={(id, intent) => {
          setOrigin(null);
          onSelect?.(id, intent);
        }}
        onDismiss={onDismiss}
        onDismissDone={dismissDone}
        groupLabels={groupLabels}
        groupColors={groupColors}
        groupCustomColors={groupCustomColors}
        groupMascots={groupMascots}
      />
    </section>
  );
}

/** Space between the card and the panel, and the panel and the window's edges. */
const PANEL_GAP = 6;
/** Narrower than this, the three columns' cards cut their titles short (L-495). */
const PANEL_MIN_WIDTH = 1140;
const PANEL_MAX_HEIGHT = 720;
/** Keeps the panel below the title bar. */
const PANEL_TOP_INSET = 52;

/**
 * Fork (L-482): the panel sits just above the card and grows upward over the
 * sidebar it lives in, plus the chats column right beside it when there is
 * one (the rail and its chats list are separate columns).
 */
function panelBox(
  card: DOMRect,
  trigger: HTMLElement | null,
): { left: number; bottom: number; width: number; height: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const host = trigger?.closest("nav, aside")?.getBoundingClientRect();
  let left = host?.left ?? card.left;
  let right = host?.right ?? card.right;
  for (const column of Array.from(document.querySelectorAll("aside"))) {
    const rect = column.getBoundingClientRect();
    if (rect.width > 0 && Math.abs(rect.left - right) <= 8) right = rect.right;
  }
  left = Math.max(PANEL_GAP, left + PANEL_GAP);
  const room = Math.max(0, vw - left - PANEL_GAP);
  const width = Math.min(Math.max(right - PANEL_GAP - left, PANEL_MIN_WIDTH), room);
  const bottom = Math.max(PANEL_GAP, vh - card.top + PANEL_GAP);
  const height = Math.max(
    Math.min(card.top - PANEL_GAP - PANEL_TOP_INSET, PANEL_MAX_HEIGHT),
    Math.min(280, vh - bottom - PANEL_GAP),
  );
  return { left, bottom, width, height };
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

const COLUMNS = [
  { key: "running", title: "Running", empty: "Nothing running" },
  { key: "waiting", title: "Needs attention", empty: "Nothing waiting" },
  { key: "done", title: "Done", empty: "Nothing finished" },
] as const;

function WorkingOverlay({
  origin,
  trigger,
  groups,
  activeSessionId,
  onClose,
  onSelect,
  onDismiss,
  onDismissDone,
  groupLabels,
  groupColors,
  groupCustomColors,
  groupMascots,
}: {
  origin: DOMRect | null;
  trigger: RefObject<HTMLButtonElement | null>;
  groups: Groups;
  activeSessionId?: string;
  onClose: () => void;
  onSelect: (sessionId: string, intent?: { altKey?: boolean }) => void;
  onDismiss?: (agent: LiveAgent) => void;
  onDismissDone?: () => void;
  groupLabels: Record<string, string>;
  groupColors: Record<string, number>;
  groupCustomColors: Record<string, string>;
  groupMascots: Record<string, string>;
}) {
  const open = origin !== null;
  const { mounted, shown } = usePresence(open, OVERLAY_MS);
  // Keep the card's place while the panel folds back into it.
  const lastOrigin = useRef<DOMRect | null>(origin);
  if (origin) lastOrigin.current = origin;
  const collapseRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(() => Date.now());
  const ticking = open && groups.running.some((agent) => agent.startedAt != null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!ticking) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [ticking]);

  useEffect(() => {
    if (!open) return;
    collapseRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current();
    };
    // Not a modal: a press anywhere outside the panel and its card folds it away.
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target) || trigger.current?.contains(target)) return;
      onCloseRef.current();
    };
    // Its place comes from the card's spot when it opened; a resize moves that.
    const onResize = () => onCloseRef.current();
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open, trigger]);

  if (!mounted) return null;

  const from = lastOrigin.current;
  if (!from) return null;
  const box = panelBox(from, trigger.current);
  const reduced = prefersReducedMotion();
  // Fork (L-495): the whole frame grows out of the Working row and folds back
  // into it. A transform, not opacity: opacity under 1 would drop the glass's
  // blur mid-animation, which is why the frame used to vanish at once on close.
  // Fork (L-514): folded, the frame is moved and scaled onto the row's own
  // rectangle, every edge onto the row's edge, so it lands on the button. A
  // scale around the row's middle left a flat strip above it and to its right.
  const frameTop = window.innerHeight - box.bottom - box.height;
  const frameStyle: CSSProperties = {
    left: box.left,
    bottom: box.bottom,
    width: box.width,
    height: box.height,
    zIndex: LAYER.popover,
    transformOrigin: "0 0",
    transform:
      shown || reduced
        ? "none"
        : `translate(${from.left - box.left}px, ${from.top - frameTop}px) scale(${Math.max(0.01, from.width / box.width)}, ${Math.max(0.01, from.height / box.height)})`,
    transition: `transform ${OVERLAY_MS}ms var(--motion-ease-out)`,
  };
  // The content fades faster than the frame folds, so it never shows squashed.
  const style: CSSProperties = {
    opacity: shown ? 1 : 0,
    transition: `opacity ${Math.round(OVERLAY_MS * (shown ? 0.8 : 0.45))}ms var(--motion-ease-out)`,
  };

  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Working"
      style={frameStyle}
      data-working-overlay
      className="popover-surface fixed isolate overflow-hidden rounded-2xl border border-content/10 shadow-2xl"
    >
      {/* Fork (L-482): the menus' glass on a frame that never moves, so the
          blur holds; only the content below grows in. */}
      <GlassBackdrop />
      <div style={style} className="relative z-[1] flex h-full flex-col">
      <header className="relative z-[1] flex shrink-0 items-center gap-2 px-4 pb-2 pt-3">
        <h2 className="min-w-0 flex-1 truncate text-md font-semibold tracking-tight text-content">
          Working
          <span className="ml-2 text-[12px] font-normal tabular-nums text-content/45">
            {countsLabel(groups)}
          </span>
        </h2>
        {onDismissDone ? (
          <button
            type="button"
            onClick={onDismissDone}
            className="flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-[12px] text-content/60 transition-[background-color,color,scale] duration-100 hover:bg-content/8 hover:text-content active:scale-96 motion-reduce:active:scale-100"
          >
            <Clean aria-hidden className="size-3.5" strokeWidth={1.75} />
            Clear finished
          </button>
        ) : null}
        <button
          ref={collapseRef}
          type="button"
          aria-label="Collapse Working"
          title="Collapse (Esc)"
          onClick={onClose}
          className="grid size-7 shrink-0 place-items-center rounded-md text-content/45 hover:bg-content/8 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Minimize2 className="size-3.5" strokeWidth={1.75} />
        </button>
      </header>
      <div className="relative z-[1] grid min-h-0 flex-1 grid-cols-1 gap-2 overflow-y-auto px-3 pb-3 sm:grid-cols-3 sm:overflow-hidden">
        {COLUMNS.map((column) => (
          <WorkingColumn
            key={column.key}
            columnKey={column.key}
            title={column.title}
            emptyText={column.empty}
            agents={groups[column.key]}
            now={now}
            activeSessionId={activeSessionId}
            onSelect={onSelect}
            onDismiss={onDismiss}
            groupLabels={groupLabels}
            groupColors={groupColors}
            groupCustomColors={groupCustomColors}
            groupMascots={groupMascots}
          />
        ))}
      </div>
      </div>
    </div>,
    document.body,
  );
}

function WorkingColumn({
  columnKey,
  title,
  emptyText,
  agents,
  now,
  activeSessionId,
  onSelect,
  onDismiss,
  groupLabels,
  groupColors,
  groupCustomColors,
  groupMascots,
}: {
  columnKey: keyof Groups;
  title: string;
  emptyText: string;
  agents: LiveAgent[];
  now: number;
  activeSessionId?: string;
  onSelect: (sessionId: string, intent?: { altKey?: boolean }) => void;
  onDismiss?: (agent: LiveAgent) => void;
  groupLabels: Record<string, string>;
  groupColors: Record<string, number>;
  groupCustomColors: Record<string, string>;
  groupMascots: Record<string, string>;
}) {
  const lockList = useLockOverscroll<HTMLDivElement>();
  const tone =
    columnKey === "waiting"
      ? "bg-amber-400"
      : columnKey === "done"
        ? "bg-emerald-400"
        : "bg-accent";
  return (
    <section
      aria-label={title}
      data-working-column={columnKey}
      className="flex min-h-0 flex-col rounded-xl bg-content/4"
    >
      <h3 className="flex shrink-0 items-center gap-2 px-3 pb-1 pt-2.5 text-[12px] font-medium text-content/60">
        <span aria-hidden className={`size-1.5 rounded-full ${tone}`} />
        <span className="min-w-0 flex-1 truncate">{title}</span>
        <span className="tabular-nums text-content/40">{agents.length}</span>
      </h3>
      <div
        ref={lockList}
        className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overscroll-none p-1.5"
      >
        {agents.length ? (
          agents.map((agent) => (
            <div key={agent.id} className="rounded-lg bg-content/5">
              <LiveAgentCard
                agent={agent}
                now={now}
                selected={agent.id === activeSessionId}
                onSelect={onSelect}
                onDismiss={onDismiss}
                groupLabels={groupLabels}
                groupColors={groupColors}
                groupCustomColors={groupCustomColors}
                groupMascots={groupMascots}
              />
            </div>
          ))
        ) : (
          <p className="px-2 py-3 text-center text-[12px] text-content/35">{emptyText}</p>
        )}
      </div>
    </section>
  );
}

function LiveAgentCard({
  agent,
  now,
  selected,
  onSelect,
  onDismiss,
  groupLabels,
  groupColors,
  groupCustomColors,
  groupMascots,
}: {
  agent: LiveAgent;
  now: number;
  selected: boolean;
  onSelect?: (sessionId: string, intent?: { altKey?: boolean }) => void;
  onDismiss?: (agent: LiveAgent) => void;
  groupLabels: Record<string, string>;
  groupColors: Record<string, number>;
  groupCustomColors: Record<string, string>;
  groupMascots: Record<string, string>;
}) {
  // Fork (L-454): a saved label stands in for the title, in accent, as in the chat list.
  const label = useSessionLabel(agent.id);
  const name = label ?? agent.title;
  const nameTone = label ? " session-label-text" : "";
  const seed = projectName(agent.cwd);
  const key = projectKey(agent.cwd);
  const project = resolveTabGroupLabel(key, groupLabels, seed);
  const color = resolveTabGroupColor(key, groupColors, groupCustomColors, seed);
  const elapsed = agent.done
    ? agent.durationMs != null
      ? formatLiveElapsed(0, agent.durationMs)
      : ""
    : agent.startedAt != null
      ? formatLiveElapsed(agent.startedAt, now)
      : "";
  const activity = agent.needsApproval
    ? "Need approval"
    : agent.done
      ? agent.seen
        ? "Opened"
        : "Done"
      : agent.activity;
  const live = !agent.needsApproval && !agent.done;
  const finished =
    agent.done && agent.finishedAt != null ? formatFinishedAt(agent.finishedAt, now) : "";
  const finishedLabel = finished ? `Finished ${finished}` : "";
  // Fork (L-514): what the run uses: model, effort, and the account when the
  // provider has more than one (L-196).
  const account = useSessionAccountLabel(agent);
  const runWith = [agent.model, agent.effort, account].filter(Boolean).join(" · ");
  const details = [name, project, runWith, activity, finishedLabel, elapsed].filter(Boolean);
  const title = details.join("\n");

  return (
    // A wrapper, so the dismiss button sits beside the card's button
    // instead of inside it.
    <div className="group relative">
      <button
        type="button"
        title={title}
        aria-label={details.join(", ")}
        aria-current={selected ? "true" : undefined}
        data-live-agent-card={agent.id}
        onClick={(event) => event.altKey ? onSelect?.(agent.id, { altKey: true }) : onSelect?.(agent.id)}
        className={`relative flex w-full flex-col rounded-md px-2 py-1.5 text-left ${
          selected ? "bg-selection" : "hover:bg-content/8"
        }`}
      >
        <span
          className={`flex min-w-0 items-center gap-2${onDismiss ? " pr-5" : ""}`}
        >
          <ProjectMascot
            project={seed}
            color={color}
            name={resolveTabGroupMascot(key, groupMascots)}
            className="size-2 shrink-0"
            active={live}
          />
          {live ? (
            <p className={`min-w-0 flex-1 truncate text-[13px] font-semibold leading-snug${nameTone}`}>
              {name}
            </p>
          ) : (
            <span className={`min-w-0 flex-1 truncate text-[13px] font-semibold leading-snug${nameTone}`}>
              {name}
            </span>
          )}
        </span>
        <span
          className={`mt-1 flex min-w-0 items-center gap-1.5 pl-4 text-[11px] leading-tight ${
            agent.needsApproval
              ? "text-amber-400"
              : agent.done && !agent.seen
                ? "text-emerald-400"
                : "text-content/50"
          }`}
        >
          {agent.needsApproval ? (
            <CircleAlert className="size-3 shrink-0" strokeWidth={1.75} />
          ) : agent.done ? (
            <Check className="size-3 shrink-0" strokeWidth={2.25} />
          ) : (
            <TerminalSpinner className="inline-block w-3 select-none text-center text-[11px] leading-none" />
          )}
          <span className="min-w-0 flex-1 truncate">{activity}</span>
          {/* Fork (L-514): the time sits in the status line's free end, so the
              line below has room for what the run uses. */}
          {finished ? (
            <span className="shrink-0 tabular-nums text-content/45">{finished}</span>
          ) : null}
          {finished && elapsed ? (
            <span aria-hidden className="shrink-0 text-content/30">
              ·
            </span>
          ) : null}
          {elapsed ? (
            <span className="shrink-0 tabular-nums text-content/45">{elapsed}</span>
          ) : null}
        </span>
        <span className="mt-1 flex min-w-0 items-center gap-1.5 pl-4 text-[11px] leading-tight text-content/45">
          <HarnessIcon harness={agent.harness} className="size-3 shrink-0" />
          <span data-live-agent-run className="min-w-0 flex-1 truncate">
            {runWith}
          </span>
          <span className="min-w-0 max-w-[45%] shrink truncate">{project}</span>
        </span>
      </button>
      {onDismiss ? (
        <button
          type="button"
          aria-label={`Dismiss ${name} from Working`}
          title="Dismiss"
          onClick={() => onDismiss(agent)}
          className="absolute right-1 top-1 grid size-5 place-items-center rounded-md text-content/45 opacity-0 transition-[opacity,background-color,color,scale] duration-100 hover:bg-content/10 hover:text-content focus-visible:opacity-100 group-hover:opacity-100 active:scale-96 motion-reduce:active:scale-100"
        >
          <X className="size-3" strokeWidth={1.75} />
        </button>
      ) : null}
    </div>
  );
}
