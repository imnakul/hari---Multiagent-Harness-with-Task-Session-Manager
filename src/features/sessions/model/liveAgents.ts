import { composeToolTitle } from "../../../integrations/harness/core/preview";
import { isInFlightSession } from "./inFlight";
import { modelEffortLabel, resolveModel } from "./models";
import { displayPath } from "../../../shared/lib/paths";
import {
  sessionDisplayTitle,
  type Block,
  type HarnessId,
  type Session,
  type TurnModel,
} from "./session";

export type LiveAgent = {
  id: string;
  cwd: string;
  title: string;
  harness: HarnessId;
  activity: string;
  startedAt?: number;
  durationMs?: number;
  /** Fork (L-378): when a finished run ended (its start plus its duration). */
  finishedAt?: number;
  needsApproval: boolean;
  /** Finished: in Done until the chat is opened, then in Completed. */
  done: boolean;
  /** Fork (L-485): a finished run the user has opened since (Completed). */
  seen: boolean;
  /** Fork (L-514): the model the run used, by name ("Opus 5.5"). */
  model?: string;
  /** Fork (L-514): its effort ("High"), for models that have one. */
  effort?: string;
  /** Fork (L-514): the provider account it ran on; the card names it. */
  providerAccountId?: string;
};

/** Fork (L-514): what the latest turn ran with, as recorded when it started;
 * none when it recorded nothing, and the chat's current choice stands in. */
function latestTurnModel(blocks: Block[]): TurnModel | undefined {
  for (let index = blocks.length - 1; index >= 0; index -= 1) {
    const block = blocks[index];
    if (block.role === "user" && !block.draft) return block.turnModel;
  }
  return undefined;
}

/** Inbox discussions and orchestration workers have their own panels and
 * never appear as live agents. */
export function isLiveAgentSession(
  session: Pick<Session, "inboxAsk" | "orchestrationLeadId">,
): boolean {
  return !session.inboxAsk && !session.orchestrationLeadId;
}

export function liveAgentsFromSessions(
  sessions: Session[],
  unseenFinishedIds: ReadonlySet<string> = new Set(),
  excludedIds: ReadonlySet<string> = new Set(),
  /** Fork (L-485): chats seen working in this app run, kept once finished and read. */
  completedIds: ReadonlySet<string> = new Set(),
): LiveAgent[] {
  return sessions
    .filter(
      (session) =>
        !excludedIds.has(session.id) &&
        isLiveAgentSession(session) &&
        (isInFlightSession(session) ||
          unseenFinishedIds.has(session.id) ||
          completedIds.has(session.id)),
    )
    .map((session) =>
      toLiveAgent(
        session,
        unseenFinishedIds.has(session.id),
        completedIds.has(session.id),
      ),
    )
    .sort(compareLiveAgents);
}

export function formatLiveElapsed(startedAt: number, now: number): string {
  const seconds = Math.max(1, Math.round((now - startedAt) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes < 60) return rest ? `${minutes}m ${rest}s` : `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const minRest = minutes % 60;
  return minRest ? `${hours}h ${minRest}m` : `${hours}h`;
}

function clockLabel(date: Date): string {
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const hour = hours % 12 || 12;
  const suffix = hours < 12 ? "am" : "pm";
  return minutes ? `${hour}:${String(minutes).padStart(2, "0")}${suffix}` : `${hour}${suffix}`;
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/**
 * Fork (L-378): when a run finished, in local time: "Today, 5am",
 * "Yesterday, 8:15pm", then "Nov 18, 9:40pm" (with the year when it isn't
 * this year's).
 */
export function formatFinishedAt(finishedAt: number, now: number): string {
  const date = new Date(finishedAt);
  const today = new Date(now);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const day = sameDay(date, today)
    ? "Today"
    : sameDay(date, yesterday)
      ? "Yesterday"
      : date.toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
          ...(date.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }),
        });
  return `${day}, ${clockLabel(date)}`;
}

function toLiveAgent(
  session: Session,
  unseenFinished: boolean,
  completed = false,
): LiveAgent {
  const pending = session.blocks.find(
    (block) => block.approval && !block.approval.decided,
  );
  const pendingQuestion = session.pendingQuestion;
  const done = (unseenFinished || completed) && !isInFlightSession(session);
  const activityBlock = pending ?? lastActivityBlock(session.blocks);
  const turn = latestTurnModel(session.blocks);
  const model = turn
    ? resolveModel(turn.harness, turn.id)
    : resolveModel(session.harness, session.model);
  return {
    id: session.id,
    cwd: session.cwd,
    title: sessionDisplayTitle(session.title, session.harness),
    harness: session.harness,
    activity: done
      ? "Done"
      : pendingQuestion
        ? pendingQuestion.title ||
          pendingQuestion.questions[0]?.prompt ||
          "Question"
        : activityLabel(activityBlock, session.cwd),
    startedAt: turnStartedAt(session.blocks),
    durationMs: done ? turnDurationMs(session.blocks) : undefined,
    finishedAt: done ? turnFinishedAt(session.blocks) : undefined,
    needsApproval: Boolean(pending) || Boolean(pendingQuestion),
    done,
    seen: done && !unseenFinished,
    model: turn?.name || model.name,
    effort: modelEffortLabel(model, turn?.settings ?? session.modelSettings),
    ...(session.providerAccountId
      ? { providerAccountId: session.providerAccountId }
      : {}),
  };
}

function compareLiveAgents(a: LiveAgent, b: LiveAgent): number {
  if (a.needsApproval !== b.needsApproval) return a.needsApproval ? -1 : 1;
  if (a.done !== b.done) return a.done ? 1 : -1;
  if (a.seen !== b.seen) return a.seen ? 1 : -1;
  return (
    (a.startedAt ?? Number.MAX_SAFE_INTEGER) -
    (b.startedAt ?? Number.MAX_SAFE_INTEGER)
  );
}

function lastActivityBlock(blocks: Block[]): Block | undefined {
  for (let i = blocks.length - 1; i >= 0; i--) {
    const block = blocks[i];
    if (block.role === "tool" || block.role === "approval") return block;
    if (block.role === "handoff" && block.handoff?.status === "preparing") {
      return block;
    }
  }
  return undefined;
}

function turnStartedAt(blocks: Block[]): number | undefined {
  for (let i = blocks.length - 1; i >= 0; i--) {
    if (blocks[i].role === "user") return blocks[i].startedAt;
  }
  return undefined;
}

function turnFinishedAt(blocks: Block[]): number | undefined {
  const startedAt = turnStartedAt(blocks);
  const durationMs = turnDurationMs(blocks);
  return startedAt != null && durationMs != null ? startedAt + durationMs : undefined;
}

function turnDurationMs(blocks: Block[]): number | undefined {
  for (let i = blocks.length - 1; i >= 0; i--) {
    if (blocks[i].role === "user") return blocks[i].durationMs;
  }
  return undefined;
}

function activityLabel(block: Block | undefined, cwd: string): string {
  if (!block) return "Working";
  if (block.role === "handoff" && block.handoff?.status === "preparing") {
    return "Preparing a handoff";
  }
  const preview = block.tool?.preview;
  const path = preview?.path
    ? displayPath(preview.path, cwd)
    : preview?.fileName;
  return (
    composeToolTitle({
      kind: block.tool?.kind,
      title: block.text || block.tool?.title,
      path,
      query: preview?.query,
      previewKind: preview?.kind,
      cwd,
    }) || "Working"
  );
}
