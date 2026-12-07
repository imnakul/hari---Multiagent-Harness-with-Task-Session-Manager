import { useEffect, useRef, useState, type CSSProperties } from "react";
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
import { Check, CircleAlert, Clean, Maximize2, Minimize2, X } from "../../../shared/ui/icons";
import { GlassBackdrop } from "../../../app/shell/GlassBackdrop";
import { HarnessIcon } from "./HarnessIcon";
import { ProjectMascot } from "../../projects/ui/ProjectMascot";
import { TerminalSpinner } from "./TerminalSpinner";
import { useSessionLabel } from "./useSessionMetadata";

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
  done: LiveAgent[];
};

function groupAgents(agents: LiveAgent[]): Groups {
  const groups: Groups = { running: [], waiting: [], done: [] };
  for (const agent of agents) {
    if (agent.needsApproval) groups.waiting.push(agent);
    else if (agent.done) groups.done.push(agent);
    else groups.running.push(agent);
  }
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
 * Fork (L-482): the sidebar's Working card. One summary card (counts, a
 * "Needs you" line when a chat waits); opening it grows a Working panel with
 * Running, Needs attention and Done columns over the app.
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
  const firstWaiting = groups.waiting[0];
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
      <div className="relative rounded-lg bg-content/5 transition-colors duration-100 hover:bg-content/8">
        <button
          ref={trigger}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={`Open Working: ${counts}`}
          title={counts}
          data-live-agents-open
          onClick={(event) => setOrigin(event.currentTarget.getBoundingClientRect())}
          className="absolute inset-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        />
        <div className="pointer-events-none relative flex items-center gap-2 px-3.5 py-2">
          <span
            aria-hidden
            className={`size-1.5 shrink-0 rounded-full motion-safe:animate-pulse ${
              firstWaiting
                ? "bg-amber-400 shadow-[0_0_8px_var(--color-amber-400)]"
                : "bg-accent shadow-[0_0_8px_var(--color-accent)]"
            }`}
          />
          <span className="shrink-0 text-xs text-content/50">Working</span>
          <span className="min-w-0 flex-1" />
          {dismissDone ? (
            <button
              type="button"
              aria-label={`Dismiss ${groups.done.length} done from Working`}
              title="Dismiss all done"
              onClick={dismissDone}
              className="pointer-events-auto relative z-[1] grid size-5 shrink-0 place-items-center rounded-md text-content/45 transition-[background-color,color,scale] duration-100 hover:bg-content/10 hover:text-content active:scale-96 motion-reduce:active:scale-100"
            >
              <Clean className="size-3" strokeWidth={1.75} />
            </button>
          ) : null}
          <span
            data-live-agents-counts
            className="min-w-0 truncate text-[11px] tabular-nums text-content/40"
          >
            {counts}
          </span>
          <Maximize2 aria-hidden className="size-3 shrink-0 text-content/40" strokeWidth={1.75} />
        </div>
        {firstWaiting ? (
          <NeedsYouLine agent={firstWaiting} onSelect={onSelect} />
        ) : null}
      </div>
      <WorkingOverlay
        origin={origin}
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

function NeedsYouLine({
  agent,
  onSelect,
}: {
  agent: LiveAgent;
  onSelect?: (sessionId: string, intent?: { altKey?: boolean }) => void;
}) {
  const label = useSessionLabel(agent.id);
  const name = label ?? agent.title;
  return (
    <button
      type="button"
      data-live-agents-needs-you={agent.id}
      title={`Needs you: ${name}`}
      onClick={() => onSelect?.(agent.id)}
      className="relative z-[1] -mt-1 flex w-full min-w-0 items-center gap-1.5 rounded-b-lg px-3.5 pb-2 pt-0.5 text-left text-[11px] leading-tight text-amber-400 hover:text-amber-300"
    >
      <CircleAlert aria-hidden className="size-3 shrink-0" strokeWidth={1.75} />
      <span className="min-w-0 truncate">Needs you: {name}</span>
    </button>
  );
}

/** Where the panel sits once open: centred, as its CSS sizes it. */
function panelBox(): { left: number; top: number; width: number; height: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(900, vw - 32);
  const height = Math.min(Math.max(vh * 0.6, 360), vh - 32);
  return { left: (vw - width) / 2, top: (vh - height) / 2, width, height };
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
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);

  if (!mounted) return null;

  const from = lastOrigin.current;
  const box = panelBox();
  const reduced = prefersReducedMotion();
  // Grow out of the card: scale around the card's centre, as seen from the panel.
  const style: CSSProperties = {
    transformOrigin: from
      ? `${from.left + from.width / 2 - box.left}px ${from.top + from.height / 2 - box.top}px`
      : "center",
    transform: shown || reduced ? "none" : "scale(0.2)",
    opacity: shown ? 1 : 0,
    transition: `transform ${OVERLAY_MS}ms var(--motion-ease-out), opacity ${Math.round(OVERLAY_MS * 0.7)}ms var(--motion-ease-out)`,
  };

  return createPortal(
    <div
      className="fixed inset-0 flex items-center justify-center p-4"
      style={{ zIndex: LAYER.dialog }}
      data-working-overlay
    >
      <div
        aria-hidden
        onMouseDown={onClose}
        className={`absolute inset-0 bg-black/20 transition-opacity duration-200 ${shown ? "opacity-100" : "opacity-0"}`}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Working"
        style={style}
        className="relative isolate flex h-[clamp(360px,60vh,calc(100vh-32px))] w-[min(900px,calc(100vw-32px))] flex-col overflow-hidden rounded-2xl border border-content/7 shadow-2xl"
      >
        <GlassBackdrop className="modal-surface bg-background-base dark:bg-background-base/55" />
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
              Dismiss all done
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
      ? "Done"
      : agent.activity;
  const live = !agent.needsApproval && !agent.done;
  const finished =
    agent.done && agent.finishedAt != null ? formatFinishedAt(agent.finishedAt, now) : "";
  const finishedLabel = finished ? `Finished ${finished}` : "";
  const title = [name, project, activity, finishedLabel, elapsed]
    .filter(Boolean)
    .join("\n");

  return (
    // A wrapper, so the dismiss button sits beside the card's button
    // instead of inside it.
    <div className="group relative">
      <button
        type="button"
        title={title}
        aria-label={[name, project, activity, finishedLabel, elapsed]
          .filter(Boolean)
          .join(", ")}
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
              : agent.done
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
          <span className="min-w-0 truncate">{activity}</span>
        </span>
        <span className="mt-1 flex min-w-0 items-center gap-1.5 pl-4 text-[11px] leading-tight text-content/45">
          <HarnessIcon harness={agent.harness} className="size-3 shrink-0" />
          <span className="min-w-0 flex-1 truncate">{project}</span>
          {finished ? (
            <span className="shrink-0 tabular-nums">{finished}</span>
          ) : null}
          {finished && elapsed ? (
            <span aria-hidden className="shrink-0 text-content/30">
              ·
            </span>
          ) : null}
          {elapsed ? (
            <span className="shrink-0 tabular-nums">{elapsed}</span>
          ) : null}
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
