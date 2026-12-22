import type { ToolPreview } from "../../../../features/sessions/model/session";
import type { HarnessEvent } from "../../core/types";
import { previewFromPatch } from "../../core/preview";
import {
  asRecord,
  previewFromTool,
  toolKindFromName,
  toolTitle,
} from "./claudeProtocol";

/**
 * Fork (L-554): what the chat shows before Claude saves it.
 *
 * Claude writes a finished block to its session file only once the whole block
 * is done, often seconds after the terminal showed it. Its `MessageDisplay` and
 * `PreToolUse` hooks report the same text and tool calls as they happen, so the
 * chat shows those first. The saved file stays authoritative: each saved block
 * takes over the live one it matches, and anything live never saved is removed
 * when the turn ends normally.
 */
type LiveText = {
  kind: "text";
  /** Block id in the chat, which the saved text takes over. */
  id: string;
  messageId: string;
  text: string;
  /** Shown in the chat; whitespace alone is not. */
  visible: boolean;
  done: boolean;
};
type LiveTool = {
  kind: "tool";
  id: string;
  /** Fork (L-559): a hook already reported its end. */
  done?: boolean;
};

export type LiveState = {
  /** Shown but not saved yet, in the order Claude produced them. */
  waiting: (LiveText | LiveTool)[];
  /** Messages already saved whose last hooks may still arrive. */
  closed: Set<string>;
  /** Saved texts whose hooks had not arrived, so those hooks are ignored. */
  saved: string[];
  /** Texts the previous turn showed before Claude saved them. */
  shown: string[];
};

/** `previous` is the turn before, whose last records can still be on their way. */
export function newLiveState(previous?: LiveState): LiveState {
  const shown = (previous?.waiting ?? []).flatMap((entry) =>
    entry.kind === "text" && entry.visible ? [squash(entry.text)] : [],
  );
  return { waiting: [], closed: new Set(), saved: [], shown };
}

/** Whether something on screen is not saved yet. */
export function hasLive(state: LiveState): boolean {
  return state.waiting.some(isShown);
}

/** Whether this hook continues text the chat already knows. */
export function isKnownText(
  row: Record<string, unknown>,
  state: LiveState,
): boolean {
  const id = row.message_id;
  return (
    typeof id === "string" &&
    (state.closed.has(id) ||
      state.waiting.some(
        (entry) => entry.kind === "text" && entry.messageId === id,
      ))
  );
}

/** Text without whitespace: the hook sends whole lines, the file the raw block. */
const squash = (text: string): string => text.replace(/\s+/g, "");
const LOOSE_MATCH = 24;

const isShown = (entry: LiveText | LiveTool): boolean =>
  entry.kind === "tool" || entry.visible;

/** The first thing on screen Claude has not saved yet; earlier blocks go above it. */
function firstWaiting(state: LiveState): string | undefined {
  return state.waiting.find(isShown)?.id;
}

/** A `MessageDisplay` hook: the next lines of the reply being written. */
export function liveTextEvents(
  row: Record<string, unknown>,
  state: LiveState,
): HarnessEvent[] {
  const { message_id: messageId, delta } = row;
  const done = row.final === true;
  if (typeof messageId !== "string" || typeof delta !== "string") return [];
  if (state.closed.has(messageId)) {
    if (done) state.closed.delete(messageId);
    return [];
  }
  let entry = state.waiting.find(
    (item): item is LiveText =>
      item.kind === "text" && item.messageId === messageId && !item.done,
  );
  if (!entry) {
    entry = {
      kind: "text",
      id: crypto.randomUUID(),
      messageId,
      text: "",
      visible: false,
      done: false,
    };
    state.waiting.push(entry);
  }
  entry.text += delta;
  entry.done = done;
  if (!entry.visible) {
    const start = squash(entry.text);
    const early = start
      ? state.saved.findIndex((text) => text.startsWith(start))
      : -1;
    if (early >= 0 || (!start && done)) {
      state.waiting.splice(state.waiting.indexOf(entry), 1);
      if (early >= 0) state.saved.splice(early, 1);
      if (early >= 0 && !done) state.closed.add(messageId);
      return [];
    }
    if (!start) return [];
    entry.visible = true;
  }
  return [
    {
      type: "message.preview",
      previewId: entry.id,
      text: entry.text,
      ...(done ? { done } : {}),
    },
  ];
}

/** A `PreToolUse` hook: the tool row, before Claude saves the call. */
export function liveToolEvents(
  row: Record<string, unknown>,
  state: LiveState,
  savedTools: ReadonlySet<string>,
): HarnessEvent[] {
  const { tool_use_id: id, tool_name: name } = row;
  if (typeof id !== "string" || typeof name !== "string") return [];
  // The question form stands for this call until it is answered.
  if (name === "AskUserQuestion" || savedTools.has(id)) return [];
  if (state.waiting.some((entry) => entry.kind === "tool" && entry.id === id))
    return [];
  state.waiting.push({ kind: "tool", id });
  const input = asRecord(row.tool_input) ?? {};
  return [
    {
      type: "tool.started",
      callId: id,
      title: toolTitle(name, input),
      kind: toolKindFromName(name),
      preview: previewFromTool(name, input),
      startedAt: Date.now(),
    },
  ];
}

/**
 * Fork (L-559): how a tool call ended, from its `PostToolUse` or
 * `PostToolUseFailure` hook: how long it ran, and the edit as applied. The
 * saved result follows and stays the authority on the output.
 */
function toolEnd(row: Record<string, unknown>): {
  status: "completed" | "failed";
  durationMs?: number;
  preview?: ToolPreview;
  detail?: string;
} {
  const response = asRecord(row.tool_response);
  // Work handed to the background: this only measured how long starting it took.
  const handedOff =
    response?.status === "async_launched" ||
    typeof response?.backgroundTaskId === "string";
  const { duration_ms: durationMs, error } = row;
  const preview = appliedEdit(response);
  return {
    status: row.hook_event_name === "PostToolUse" ? "completed" : "failed",
    ...(typeof durationMs === "number" && !handedOff ? { durationMs } : {}),
    ...(preview ? { preview } : {}),
    ...(typeof error === "string" && error ? { detail: error } : {}),
  };
}

/** The change an Edit or Write made, with the file's own line numbers (L-559). */
export function appliedEdit(result: unknown): ToolPreview | undefined {
  const record = asRecord(result);
  return previewFromPatch(
    typeof record?.filePath === "string" ? record.filePath : undefined,
    record?.structuredPatch,
  );
}

/** The end of a call the chat shows; one it does not know is left alone. */
export function liveToolEndEvents(
  row: Record<string, unknown>,
  state: LiveState,
  savedTools: ReadonlySet<string>,
): HarnessEvent[] {
  const { tool_use_id: id } = row;
  if (typeof id !== "string") return [];
  const entry = state.waiting.find(
    (item): item is LiveTool => item.kind === "tool" && item.id === id,
  );
  if (entry) entry.done = true;
  else if (!savedTools.has(id)) return [];
  return [{ type: "tool.updated", callId: id, ...toolEnd(row) }];
}

/** Fork (L-560): a tool hook from inside a subagent, as a step of its run. */
export function agentStepEvent(
  row: Record<string, unknown>,
  callId: string,
): HarnessEvent | undefined {
  const { tool_use_id: stepId, tool_name: name, agent_type: agentType } = row;
  if (typeof stepId !== "string" || typeof name !== "string") return undefined;
  const input = asRecord(row.tool_input) ?? {};
  const preview = previewFromTool(name, input);
  return {
    type: "agent.step",
    callId,
    stepId,
    kind: "tool",
    text: toolTitle(name, input),
    toolKind: toolKindFromName(name),
    detached: true,
    ...(typeof agentType === "string" && agentType ? { agentType } : {}),
    ...(preview ? { preview } : {}),
    ...(row.hook_event_name === "PreToolUse"
      ? { status: "in_progress", startedAt: Date.now() }
      : toolEnd(row)),
  };
}

/**
 * Where a saved text goes: over its live copy, or above what is still live.
 * Undefined when the previous turn already showed it.
 */
export function placeSavedText(
  text: string,
  state: LiveState,
): { previewId?: string; before?: string } | undefined {
  const saved = squash(text);
  if (!saved) return {};
  const earlier = state.shown.findIndex((shown) => saved.startsWith(shown));
  if (earlier >= 0) {
    state.shown.splice(earlier, 1);
    return undefined;
  }
  const live = state.waiting.filter(
    (entry): entry is LiveText => entry.kind === "text" && entry.visible,
  );
  const match =
    live.find((entry) => {
      const shown = squash(entry.text);
      return saved.startsWith(shown) || shown.startsWith(saved);
    }) ??
    // A lost hook leaves a gap in the live copy, but not at its start.
    live.find(
      (entry) =>
        squash(entry.text).slice(0, LOOSE_MATCH) ===
        saved.slice(0, LOOSE_MATCH),
    );
  if (!match) {
    state.saved.push(saved);
    return placeSavedThinking(state);
  }
  state.waiting.splice(state.waiting.indexOf(match), 1);
  if (!match.done) state.closed.add(match.messageId);
  return { previewId: match.id };
}

/** Claude has no hook for thinking, so it can be saved after the text below it. */
export function placeSavedThinking(state: LiveState): { before?: string } {
  const before = firstWaiting(state);
  return before ? { before } : {};
}

/**
 * The saved call now stands for its live row, which has the same id. True when
 * that row already shows how the call ended, so it must not start again.
 */
export function settleLiveTool(id: string, state: LiveState): boolean {
  const entry = state.waiting.find(
    (item): item is LiveTool => item.kind === "tool" && item.id === id,
  );
  if (!entry) return false;
  state.waiting.splice(state.waiting.indexOf(entry), 1);
  return entry.done === true;
}

/** Removes live text the finished turn never saved. */
export function dropLiveText(state: LiveState): HarnessEvent[] {
  const events: HarnessEvent[] = state.waiting.flatMap((entry) =>
    entry.kind === "text" && entry.visible
      ? [{ type: "message.preview", previewId: entry.id, text: "" }]
      : [],
  );
  state.waiting = [];
  return events;
}
