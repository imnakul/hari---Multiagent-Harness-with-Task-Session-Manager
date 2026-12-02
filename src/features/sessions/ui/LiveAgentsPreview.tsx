import { useEffect, useState } from "react";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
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
import { Check, ChevronDown, ChevronUp, CircleAlert, X } from "../../../shared/ui/icons";
import { HarnessIcon } from "./HarnessIcon";
import { ProjectMascot } from "../../projects/ui/ProjectMascot";
import { TerminalSpinner } from "./TerminalSpinner";
import { useSessionLabel } from "./useSessionMetadata";

const LIVE_AGENT_MIN = 2;
const LIVE_AGENT_CAP = 4;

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
  const [expanded, setExpanded] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const lockList = useLockOverscroll<HTMLDivElement>();
  const ticking =
    agents.length >= LIVE_AGENT_MIN &&
    agents.some((agent) => !agent.done && agent.startedAt != null);

  useEffect(() => {
    if (!ticking) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [ticking]);

  if (agents.length < LIVE_AGENT_MIN) return null;

  const extra = agents.length - LIVE_AGENT_CAP;
  const visible =
    expanded || extra <= 0 ? agents : agents.slice(0, LIVE_AGENT_CAP);

  return (
    <section
      aria-label="Working agents"
      className={`shrink-0 px-2 ${bottomSpacing ? "pb-2" : ""}`}
      data-live-agents-preview="full"
    >
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {agents.length} working agents
      </span>
      <div className="overflow-hidden rounded-lg bg-content/5">
        <div className="flex items-center gap-2 px-3.5 py-1.5">
          <span
            aria-hidden
            className="size-1.5 shrink-0 rounded-full bg-accent shadow-[0_0_8px_var(--color-accent)] motion-safe:animate-pulse"
          />
          <span className="min-w-0 flex-1 truncate text-xs text-content/50">
            Working
          </span>
          <span className="text-[11px] tabular-nums text-content/40">
            {agents.length}
          </span>
        </div>
        <div
          ref={expanded ? lockList : undefined}
          className={`flex flex-col gap-px px-1 ${
            extra > 0 ? "" : "pb-1"
          } ${expanded ? "max-h-[45vh] overflow-y-auto overscroll-none" : ""}`}
        >
          {visible.map((agent) => (
            <LiveAgentCard
              key={agent.id}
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
          ))}
        </div>
        {extra > 0 ? (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((open) => !open)}
            className="flex w-full items-center justify-center gap-1 px-2 py-1.5 text-[11px] text-content/50 hover:bg-content/8 hover:text-content"
          >
            {expanded ? (
              <ChevronUp className="size-3" strokeWidth={1.75} />
            ) : (
              <ChevronDown className="size-3" strokeWidth={1.75} />
            )}
            {expanded ? "Show less" : `${extra} more`}
          </button>
        ) : null}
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
