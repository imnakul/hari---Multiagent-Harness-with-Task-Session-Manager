import { invoke, isTauri } from "@tauri-apps/api/core";
import { hasHeadlessChildBackend, resolveClaudeBinary } from "../../core/child";
import { claudeMcpGeneration } from "./claudeMcpGeneration";
import {
  HarnessNeedsAttentionError,
  NativeForkError,
  NativeResumeError,
  PromptNotSentError,
  TurnNotReadyError,
  type ApprovalDecision,
  type HarnessEvent,
  type SendTurnInput,
  type CompactContextInput,
} from "../../core/types";
import {
  claudeThinkingDisplay,
  nativeModelId,
} from "../../../../features/sessions/model/models";
import {
  loadInteractiveFolderTrust,
  loadInteractiveIdleMinutes,
} from "../../../../features/settings/model/interactiveIdleSettings";
import {
  questionsFromUnknown,
  type UserQuestionReply,
} from "../../../../features/sessions/model/userQuestion";
import {
  asRecord,
  askUserQuestionAllowInput,
  normalizeClaudeCliEffort,
  previewFromTool,
  resolveClaudeApiModelId,
  runtimeModeToPermission,
  toolKindFromName,
  toolTitle,
} from "./claudeProtocol";
import {
  canLaunchWithPrompt,
  composerShowsPaste,
  draftTailShowsPaste,
  interactiveTranscriptEvents,
  interactiveTaskEnded,
  interactiveTaskNotification,
  newTranscriptState,
  type TranscriptState,
} from "./claudeInteractiveProtocol";
import {
  agentStepEvent,
  dropLiveText,
  isKnownText,
  liveTextEvents,
  liveToolEndEvents,
  liveToolEvents,
} from "./claudeInteractiveLive";
import {
  createInteractiveTerminal,
  type InteractiveTerminal,
  type InteractiveReadiness,
} from "./claudeInteractiveTerminal";
import { sameNativeMenu, type NativeMenu } from "./claudeInteractiveMenu";
import {
  CONTROL_CHARS,
  INTERACTIVE_ATTACHMENTS_HEADER,
  interactiveNotesText,
  interactivePromptMatches,
  interactivePromptNearlyMatches,
  interactivePromptRewritten,
  withoutControlChars,
} from "./claudeInteractivePrompt";

type Binding = { nativeId: string; cwd: string; accountId?: string };
type Pending = {
  text: string;
  accepted: boolean;
  /** A Stop seen after this prompt was queued; earlier Stops cannot end it. */
  sawStop?: boolean;
  compact?: boolean;
  resolve: () => void;
  reject: (error: Error) => void;
  onAccepted?: () => void;
  timer?: ReturnType<typeof setTimeout>;
};
type Poll = {
  phase: string;
  terminalOwner: boolean;
  sequence: number;
  events: Record<string, unknown>[];
  lines: string[];
  more: boolean;
};
type ReadinessSnapshot = {
  revision: "2026-10-17-no-native-suggestions";
  phase: string;
  pendingTurn: boolean;
  externalTurn: boolean;
  terminal: InteractiveReadiness;
};
type InteractiveDiagnostics = {
  status: "live" | "exited" | "stopped";
  current: ReadinessSnapshot;
  lastBlocked?: ReadinessSnapshot;
};
type Live = {
  id: string;
  binding: Binding;
  key: string;
  /** Fork (L-517): the MCP change count this Claude started on. */
  mcpGeneration: number;
  terminal: InteractiveTerminal;
  stopped: boolean;
  fault?: string;
  /** The fault left our own pasted message in the prompt, never submitted. */
  unsentDraft?: boolean;
  phase: string;
  sequence: number;
  transcript: TranscriptState;
  pending?: Pending;
  onEvent: (event: HarnessEvent) => void;
  timer?: ReturnType<typeof setTimeout>;
  approvals: Map<number, Record<string, unknown>>;
  /** Fork (L-563): Claude's own menu the chat is asking about. */
  menu?: OpenMenu;
  external?: string;
  stopping: number;
  lastBlocked?: ReadinessSnapshot;
  lastActivity: number;
  fastUntil: number;
  polling: boolean;
  wake: boolean;
  background: Set<string>;
  uncertainBackground: boolean;
  /** Shell/monitor tasks to show as running in the chat, with their labels (L-265). */
  shownBackground: Map<string, string>;
  shownBackgroundKey: string | undefined;
  /** The command each shown task runs, to stop it directly (L-490). */
  backgroundCommands: Map<string, string>;
  /** Fork (L-560): the call that started each subagent, and which ones the chat shows working. */
  agentCalls: Map<string, string>;
  shownAgents: Set<string>;
  /** Fork (L-561): the context size Claude reports for this chat's model. */
  contextWindow?: number;
  seenMessages: Set<string>;
  lastParkCheck: number;
  continuation?: string;
  /** Fork (L-572): Claude answers a background note before our waiting prompt. */
  noteFirst?: boolean;
  /** Fork (L-554): live rows of the next autonomous reply, until its turn opens. */
  held: Record<string, unknown>[];
  /**
   * Fork (L-556): the open turn was interrupted. `settling` waits for its last
   * records; `confirmed` once the transcript says so; `doubted` when Claude
   * seemed to go on, until the transcript says otherwise.
   */
  interrupted?: "settling" | "confirmed" | "doubted";
  stopText?: string;
  lastReply?: string[];
};
type MenuOutcome = "answered" | "skipped" | "gone";
type OpenMenu = {
  requestId: number;
  menu: NativeMenu;
  /** The chosen answer is being entered in Claude's terminal. */
  answering: boolean;
  settle: (outcome: MenuOutcome) => void;
};
const bindings = new Map<string, Binding>();
const RECLAIM_AFTER_INPUT_MS = 1500;
/** How long a send with attachments waits for a redraw to settle after saving them. */
const ATTACHMENT_SETTLE_MS = 4000;
const lives = new Map<string, Live>();
// Metadata only, bounded per window. Explicit Forget clears the session's report.
const stoppedDiagnostics = new Map<string, InteractiveDiagnostics>();
const MAX_STOPPED_DIAGNOSTICS = 50;
const epochs = new Map<string, number>();
const parking = new Map<string, Promise<boolean>>();
/**
 * Fork (L-271): hidden helper sessions whose own saved attachments Claude may
 * Read without a prompt, so a Whiteboard image reaches Interactive Claude.
 * Holds the normalised paths saved for that session; nothing else is allowed.
 */
const attachmentReads = new Map<string, Set<string>>();
const readKey = (path: string) => path.replace(/\\/g, "/").toLowerCase();

/** Lets `id` Read the attachments it is sent from now on; `false` ends it. */
export function allowInteractiveAttachmentReads(id: string, allow: boolean): void {
  if (allow) attachmentReads.set(id, attachmentReads.get(id) ?? new Set());
  else attachmentReads.delete(id);
}

function wakePoll(live: Live): void {
  live.lastActivity = Date.now();
  live.fastUntil = Date.now() + 2000;
  clearTimeout(live.timer);
  if (live.polling) live.wake = true;
  else void poll(live);
}

/** Manual monitor bulk-stop uses the same conservative policy as parking. */
export function interactiveClaudeIdleSafe(id: string): boolean {
  const live = lives.get(id);
  return (
    !!live &&
    !live.stopped &&
    !live.fault &&
    !live.pending &&
    !live.external &&
    !live.stopping &&
    live.phase === "ready" &&
    !live.approvals.size &&
    !live.background.size &&
    !live.uncertainBackground &&
    !live.terminal.owner &&
    live.terminal.ready()
  );
}

export async function parkInteractiveClaude(
  id: string,
  minutes = loadInteractiveIdleMinutes(),
  explicitIdleStop = false,
): Promise<boolean> {
  if (parking.has(id)) return parking.get(id)!;
  const live = lives.get(id);
  if (
    !live ||
    !interactiveClaudeIdleSafe(id) ||
    Date.now() - live.lastActivity < minutes * 60000
  )
    return false;
  const work = (async (): Promise<boolean> => {
    const stopped = await invoke<boolean>("claude_interactive_park", {
      sessionId: id,
      after: live.sequence,
      minutes,
      explicitIdleStop,
    });
    if (stopped) {
      // Backend already used the ordinary owned-process teardown. Keep binding
      // and epoch: a send waiting on this promise resumes that exact session.
      live.stopped = true;
      clearTimeout(live.timer);
      live.terminal.dispose();
      lives.delete(id);
    }
    return stopped;
  })();
  parking.set(id, work);
  try {
    return await work;
  } finally {
    parking.delete(id);
  }
}

export function interactiveClaudeEpoch(id: string): number {
  return epochs.get(id) ?? 0;
}
function checkEpoch(id: string, epoch: number): void {
  if (interactiveClaudeEpoch(id) !== epoch)
    throw new Error(
      "Interactive Claude launch was cancelled. No prompt was sent.",
    );
}

export function bindInteractiveClaude(
  id: string,
  nativeId: string,
  cwd: string,
  accountId?: string,
): void {
  bindings.set(id, { nativeId, cwd, accountId });
}
export function interactiveClaudeBinding(id: string): Binding | undefined {
  return bindings.get(id);
}
export function hasInteractiveClaude(id: string): boolean {
  return lives.has(id);
}
/** The turn Claude is working on that MonoCode did not send, if any (L-186). */
export function interactiveClaudeExternalTurn(id: string): string | undefined {
  return lives.get(id)?.external;
}

/**
 * Request ids of Claude's own menus, above any id the hook bridge gives out.
 * Positive because phone notifications carry them as plain digits.
 */
let nextMenuRequest = 2_000_000_000;
const MENU_CHECK_MS = 200;
/** How long Claude may take to redraw its menu after a key. */
const MENU_KEY_MS = 3000;
/** A menu missing this long was answered in the terminal. */
const MENU_GONE_MS = 1500;
const MENU_QUESTION = "menu";

const pause = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Fork (L-563): asks in the chat what Claude is asking in its terminal, such
 * as how to resume a long, old conversation, and waits for the answer. The
 * answer can come from the chat, the phone or the terminal itself.
 */
async function askNativeMenu(
  live: Live,
  menu: NativeMenu,
): Promise<MenuOutcome> {
  const requestId = nextMenuRequest++;
  let outcome: MenuOutcome | undefined;
  const open: OpenMenu = {
    requestId,
    menu,
    answering: false,
    settle: (result) => {
      outcome ??= result;
    },
  };
  live.menu = open;
  emit(live, {
    type: "question.asked",
    requestId,
    title: "Claude Code question",
    questions: [
      {
        id: MENU_QUESTION,
        prompt: menu.prompt,
        multiSelect: false,
        allowCustom: false,
        options: menu.options.map((option, index) => ({
          id: String(index),
          ...option,
        })),
      },
    ],
  });
  let seen = Date.now();
  while (!outcome) {
    await pause(MENU_CHECK_MS);
    if (live.stopped || live.fault || live.terminal.stopped) open.settle("gone");
    else if (open.answering || sameNativeMenu(menu, live.terminal.menu()))
      seen = Date.now();
    else if (Date.now() - seen >= MENU_GONE_MS) open.settle("gone");
  }
  live.menu = undefined;
  // Calls `onEvent` directly: a stopped Claude must not leave its question open.
  live.onEvent({
    type: "question.resolved",
    requestId,
    decision: outcome === "gone" ? "cancelled" : outcome,
  });
  return outcome;
}

/** Wait until the menu's pointer satisfies `done`, or the menu closed. */
async function awaitMenu(
  live: Live,
  menu: NativeMenu,
  done: (current: NativeMenu | null) => boolean,
): Promise<boolean> {
  const until = Date.now() + MENU_KEY_MS;
  while (Date.now() < until && !live.stopped && !live.terminal.stopped) {
    const current = live.terminal.menu();
    if (done(sameNativeMenu(menu, current) ? current : null)) return true;
    await pause(50);
  }
  return false;
}

/**
 * Moves Claude's pointer to the chosen option one key at a time, reading the
 * screen after each, and presses Enter only while it is on that option.
 */
async function answerNativeMenu(
  live: Live,
  open: OpenMenu,
  reply: UserQuestionReply | undefined,
): Promise<void> {
  if (open.answering) return;
  const choice =
    reply?.kind === "answered"
      ? Number(reply.answers[MENU_QUESTION]?.[0] ?? NaN)
      : NaN;
  if (!open.menu.options[choice]) {
    open.settle("skipped");
    return;
  }
  open.answering = true;
  try {
    for (let step = 0; step <= open.menu.options.length; step++) {
      let at = -1;
      if (
        !(await awaitMenu(live, open.menu, (current) => {
          at = current?.selected ?? -1;
          return !!current;
        }))
      )
        break;
      if (at === choice) {
        await live.terminal.pressMenuKey("enter");
        if (await awaitMenu(live, open.menu, (current) => !current))
          open.settle("answered");
        break;
      }
      await live.terminal.pressMenuKey(at < choice ? "down" : "up");
      const before = at;
      await awaitMenu(
        live,
        open.menu,
        (current) => !!current && current.selected !== before,
      );
    }
  } catch {
    /* reported as unanswered below */
  } finally {
    open.answering = false;
    // Still open: the terminal is the way to answer it.
    open.settle("skipped");
  }
}

/** Screen states that clear on their own once Claude's terminal output settles. */
const TRANSIENT_READINESS = new Set(["settling", "parsing", "prompt-mismatch"]);

/**
 * Polls until Claude shows its empty, idle prompt or `deadline` passes,
 * repainting a stale screen that does not match. Returns early if Claude
 * stops, faults, leaves the ready phase or the native terminal takes input;
 * with `transientOnly`, also on a non-transient state such as a native dialog,
 * so a real change is reported at once instead of after the deadline.
 */
async function waitForIdlePrompt(
  live: Live,
  deadline: number,
  transientOnly = false,
): Promise<void> {
  const answered: NativeMenu[] = [];
  while (
    !live.stopped &&
    !live.fault &&
    !live.terminal.stopped &&
    live.phase === "ready" &&
    !live.terminal.ready() &&
    !live.terminal.owner &&
    Date.now() < deadline
  ) {
    const menu = live.menu ? null : live.terminal.menu();
    if (menu) {
      // Asked before and still there: only the terminal can answer it.
      if (answered.some((seen) => sameNativeMenu(seen, menu))) return;
      answered.push(menu);
      const asked = Date.now();
      if ((await askNativeMenu(live, menu)) === "skipped") return;
      deadline += Date.now() - asked;
      continue;
    }
    const screen = live.terminal.inspect();
    if (transientOnly && !TRANSIENT_READINESS.has(screen.reason)) return;
    if (
      screen.reason === "prompt-mismatch" &&
      screen.outputAgeMs != null &&
      screen.outputAgeMs >= 750 &&
      !screen.pendingParses
    )
      await live.terminal.repaint?.().catch(() => undefined);
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
  }
}

function readinessSnapshot(live: Live): ReadinessSnapshot {
  return {
    revision: "2026-10-17-no-native-suggestions",
    phase: live.phase,
    pendingTurn: !!live.pending,
    externalTurn: !!live.external,
    terminal: live.terminal.inspect(),
  };
}
export function hasInteractiveClaudeDiagnostics(id: string): boolean {
  return lives.has(id) || stoppedDiagnostics.has(id);
}
export function interactiveClaudeDiagnostics(
  id: string,
): InteractiveDiagnostics | undefined {
  const live = lives.get(id);
  return live
    ? {
        status: live.terminal.stopped ? "exited" : "live",
        current: readinessSnapshot(live),
        lastBlocked: live.lastBlocked,
      }
    : stoppedDiagnostics.get(id);
}

function emit(live: Live, event: HarnessEvent): void {
  if (live.stopped) return;
  live.onEvent(
    live.external
      ? { type: "externalTurn.event", turnId: live.external, event }
      : event,
  );
}
function faultError(live: Live): Error {
  const message = live.fault ?? "Interactive Claude needs attention.";
  return live.terminal.stopped
    ? new Error(message)
    : new HarnessNeedsAttentionError(message);
}
/** `unsent`: Enter was never pressed, so the message can safely go again. */
function fail(live: Live, message: string, unsent = false): void {
  live.fault = message;
  live.unsentDraft = unsent && !live.terminal.stopped;
  live.terminal.owner = true;
  clearTimeout(live.pending?.timer);
  const hadPending = !!live.pending;
  live.pending?.reject(
    live.unsentDraft ? new PromptNotSentError(message) : faultError(live),
  );
  live.pending = undefined;
  if (!hadPending) emit(live, { type: "session.error", message });
  finishExternal(live);
}

/**
 * Ends the turn MonoCode did not send (L-124). Calls `onEvent` directly, not
 * `emit`: Stop marks the live stopped first, and the chat must still leave
 * Working.
 */
function finishExternal(live: Live): void {
  if (!live.external) return;
  live.onEvent({ type: "externalTurn.finished", turnId: live.external });
  live.external = undefined;
}

/**
 * Claude reported an API error (StopFailure) for the running turn. The turn is
 * over and Claude is idle again, so end it with the error but leave no fault:
 * the next send is a fresh prompt, as a Structured retry would be.
 */
function failTurn(live: Live, message: string): void {
  // Acceptance precedes the API call, so an unaccepted prompt cannot have failed.
  if (live.pending && !live.pending.accepted) return;
  live.stopping = 0;
  const pending = live.pending;
  live.pending = undefined;
  clearTimeout(pending?.timer);
  if (pending) pending.reject(new HarnessNeedsAttentionError(message));
  else emit(live, { type: "session.error", message });
  finishExternal(live);
}

function complete(live: Live): void {
  if (live.pending && !live.pending.accepted) {
    fail(
      live,
      "Claude stopped without confirming this prompt. Review its terminal before resending.",
    );
    return;
  }
  // Only a reply Claude reported as finished is known to be saved in full.
  if (live.stopText)
    for (const event of dropLiveText(live.transcript.live)) emit(live, event);
  live.interrupted = undefined;
  emit(live, { type: "message.completed" });
  emit(live, { type: "reasoning.completed" });
  finishExternal(live);
  clearTimeout(live.pending?.timer);
  live.pending?.resolve();
  live.pending = undefined;
}

/** Opens a turn MonoCode did not send, for a reply Claude started by itself. */
function startExternal(live: Live, key: string): void {
  live.interrupted = undefined;
  live.external = `interactive:${live.binding.nativeId}:${key}`;
  live.onEvent({
    type: "externalTurn.started",
    turnId: live.external,
    text: "",
    nativeId: live.binding.nativeId,
  });
}

/** Live rows kept while Claude switches to an autonomous reply. */
const MAX_HELD = 500;

/**
 * Fork (L-554): shows reply text and tool calls as Claude produces them. The
 * saved transcript takes over each one, so a row that belongs to no open turn
 * is left to it.
 */
function liveRow(live: Live, row: Record<string, unknown>): void {
  const ending = isToolEnd(row);
  // The end of a call the old turn shows belongs there, not with the held rows.
  if (
    live.continuation &&
    (!ending || live.held.some((held) => held.tool_use_id === row.tool_use_id))
  ) {
    // The old turn stays open until its notification reaches the transcript.
    if (live.held.length < MAX_HELD) live.held.push(row);
    return;
  }
  if (!live.pending?.accepted && !live.external) return;
  const { transcript } = live;
  if (ending) {
    // Not new work, so it says nothing about an interrupted turn going on.
    for (const event of liveToolEndEvents(row, transcript.live, transcript.tools))
      emit(live, event);
    return;
  }
  if (live.interrupted && !isKnownText(row, transcript.live)) {
    if (live.interrupted === "confirmed") return;
    // New work: the interrupt was an earlier turn's, reported late. A hook that
    // was already on its way looks the same, so the transcript has the last word.
    live.interrupted = "doubted";
    live.stopping = 0;
    if (live.pending) live.pending.sawStop = false;
  }
  const events =
    row.hook_event_name === "MessageDisplay"
      ? liveTextEvents(row, transcript.live)
      : liveToolEvents(row, transcript.live, transcript.tools);
  for (const event of events) emit(live, event);
}

function isToolEnd(row: Record<string, unknown>): boolean {
  return (
    row.hook_event_name === "PostToolUse" ||
    row.hook_event_name === "PostToolUseFailure"
  );
}

/**
 * Fork (L-560): shows what a subagent is doing inside the row of the call that
 * started it. Sent past the open turn, because a subagent can outlive it.
 */
function agentRow(live: Live, agent: string, row: Record<string, unknown>): void {
  if (typeof row.parent_tool_use_id === "string")
    live.agentCalls.set(agent, row.parent_tool_use_id);
  const callId = live.agentCalls.get(agent);
  if (live.stopped || !callId) return;
  if (row.hook_event_name !== "PreToolUse" && !isToolEnd(row)) return;
  const step = agentStepEvent(row, callId);
  if (!step) return;
  // Repeated with each step: the first could be ahead of the call's own row.
  if (live.background.has(`agent:${agent}`)) {
    live.shownAgents.add(agent);
    live.onEvent({ type: "agent.running", callId, running: true });
  }
  live.onEvent(step);
}

/** Fork (L-560): tells the chat which subagents started or stopped working. */
function syncAgents(live: Live, resend = false): void {
  if (live.stopped) return;
  for (const [agent, callId] of live.agentCalls) {
    const running = live.background.has(`agent:${agent}`);
    if (!resend && running === live.shownAgents.has(agent)) continue;
    if (running) live.shownAgents.add(agent);
    else live.shownAgents.delete(agent);
    live.onEvent({ type: "agent.running", callId, running });
  }
}

/** Fork (L-561): the main chat's own context size, 200k or 1M. */
function noteContextWindow(live: Live, row: Record<string, unknown>): void {
  if (row.hook_event_name === "PostModelSwitch") live.contextWindow = undefined;
  const size = asRecord(row.context_window)?.context_window_size;
  if (typeof size !== "number" || size <= 0 || size === live.contextWindow)
    return;
  live.contextWindow = size;
  emit(live, { type: "context", window: size });
}

/** Replays the rows of an autonomous reply once the turn before it has ended. */
function releaseHeld(live: Live): void {
  const held = live.held.splice(0);
  if (!held.length || live.pending) return;
  if (!live.external) {
    startExternal(live, String(held[0].message_id ?? held[0].tool_use_id));
    // A Stop from before this reply must not end it.
    if (live.phase !== "ready") live.stopping = 0;
  }
  for (const row of held) liveRow(live, row);
}

/** Fork (L-556): the open turn ends once its last records are in. */
function settleInterrupt(
  live: Live,
  state: "settling" | "confirmed",
): void {
  live.interrupted = state;
  live.stopping = 1;
  live.stopText = undefined;
  if (live.pending) live.pending.sawStop = true;
}

/** Claude's own transcript note for a turn stopped by Esc. */
function isInterruptNote(row: Record<string, unknown>): boolean {
  if (row.type !== "user" || row.isSidechain === true) return false;
  const content = asRecord(row.message)?.content;
  const texts = Array.isArray(content)
    ? content.map((part) => asRecord(part)?.text)
    : [content];
  return texts.some(
    (text) =>
      typeof text === "string" &&
      text.startsWith("[Request interrupted by user"),
  );
}

/** Why Claude stopped, for a turn that ended without a reply. */
function interruptText(row: Record<string, unknown>): string {
  if (row.reason === "permission_denied")
    return "Stopped: a permission was denied";
  if (row.source === "session") return "Stopped by another Claude session";
  if (row.source === "system") return "Claude Code stopped this reply";
  return row.via === "client"
    ? "Stopped from another app"
    : "Stopped in the terminal";
}

/** "claude-opus-5-6" → "Opus 5.6"; anything unfamiliar stays as it is. */
function modelName(id: unknown): string | undefined {
  if (typeof id !== "string" || !id) return undefined;
  const match =
    /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?(?:\[\w+\])?$/.exec(id);
  if (!match) return id;
  const [, family, major, minor] = match;
  return `${family[0].toUpperCase()}${family.slice(1)} ${major}${minor ? `.${minor}` : ""}`;
}

/** Marks a shell or monitor task Claude runs in the background for the chat. */
function showBackground(live: Live, key: string, label: unknown): void {
  const text = typeof label === "string" ? label.trim().split("\n")[0] : "";
  live.shownBackground.set(
    key,
    text ? text.slice(0, 120) : (live.shownBackground.get(key) ?? "Background task"),
  );
}

/**
 * Fork (L-265): tells the chat which background tasks are still running, so
 * a finished turn with a monitor or server left going does not look idle
 * until Claude wakes up. Todo-list tasks and subagents are not shown.
 */
function syncBackground(live: Live): void {
  syncAgents(live);
  for (const key of live.shownBackground.keys())
    if (!live.background.has(key)) live.shownBackground.delete(key);
  for (const key of live.backgroundCommands.keys())
    if (!live.background.has(key)) live.backgroundCommands.delete(key);
  const tasks = [...live.shownBackground.values()];
  const key = tasks.join("\n");
  if (key === live.shownBackgroundKey || live.stopped) return;
  live.shownBackgroundKey = key;
  live.onEvent({ type: "background.updated", tasks });
}

/**
 * Fork (L-489): hands the current list to a new listener. A send that failed
 * before taking over left the old one in place, so an "all done" update could
 * be lost and the chat kept showing a finished task.
 */
function resendBackground(live: Live): void {
  live.shownBackgroundKey = undefined;
  syncAgents(live, true);
  syncBackground(live);
}

function hookEvent(live: Live, row: Record<string, unknown>): void {
  const event = row.hook_event_name;
  const agent = typeof row.agent_id === "string" ? row.agent_id : undefined;
  if (event === "SubagentStart" && agent) live.background.add(`agent:${agent}`);
  if (event === "SubagentStop" && agent)
    live.background.delete(`agent:${agent}`);
  const task = typeof row.task_id === "string" ? row.task_id : undefined;
  if (event === "TaskCreated" && task) live.background.add(`task:${task}`);
  if (event === "TaskCompleted" && task) live.background.delete(`task:${task}`);
  const toolInput = asRecord(row.tool_input);
  if (event === "PreToolUse" && toolInput?.run_in_background === true)
    live.uncertainBackground = true;
  const response = asRecord(row.tool_response);
  if (
    event === "PostToolUse" &&
    !agent &&
    typeof response?.agentId === "string" &&
    typeof row.tool_use_id === "string"
  )
    live.agentCalls.set(response.agentId, row.tool_use_id);
  const backgroundId = response?.backgroundTaskId;
  if (event === "PostToolUse" && typeof backgroundId === "string") {
    live.background.add(`task:${backgroundId}`);
    if (typeof toolInput?.command === "string")
      live.backgroundCommands.set(`task:${backgroundId}`, toolInput.command);
    showBackground(
      live,
      `task:${backgroundId}`,
      toolInput?.description ?? toolInput?.command,
    );
  }
  if (event === "Stop" && !row.agent_id) {
    if (
      Array.isArray(row.background_tasks) &&
      Array.isArray(row.session_crons)
    ) {
      // Fork (L-516): the snapshot lists subagents too (`type: "subagent"`,
      // its id the SubagentStart `agent_id`), so it is the whole truth about
      // background work and replaces every key, not only the `task:` ones.
      // A stopped subagent never gets its SubagentStop, so keeping its key
      // left the session pinned to its launch model and effort for good.
      live.background.clear();
      live.uncertainBackground = row.session_crons.length > 0;
      for (const raw of row.background_tasks) {
        const entry = asRecord(raw);
        if (
          !entry ||
          typeof entry.id !== "string" ||
          typeof entry.status !== "string"
        )
          live.uncertainBackground = true;
        else if (
          !["completed", "failed", "killed", "stopped"].includes(entry.status)
        ) {
          const key = `${entry.type === "subagent" ? "agent" : "task"}:${entry.id}`;
          live.background.add(key);
          showBackground(live, key, entry.description);
        }
      }
    } else live.uncertainBackground = true;
  }
  syncBackground(live);
  if (agent) agentRow(live, agent, row);
  if (row.agent_id && event !== "PermissionRequest") return;
  if (!agent) noteContextWindow(live, row);
  if (event === "UserPromptSubmit") {
    const taskId = interactiveTaskNotification(row.prompt);
    // Fork (L-572): never asks whether the task is still in `background`. The
    // Stop just before the note may already have left it out, and the note then
    // locked the chat as "different input".
    if (taskId && row.prompt !== live.pending?.text) {
      // Keep old-turn transcript lines attached to their turn. The native JSONL
      // user notification is the boundary for the next autonomous response.
      live.continuation = taskId;
      // Our own prompt waits behind the note's reply.
      live.noteFirst = !!live.pending && !live.pending.accepted;
      return;
    }
    // A new prompt means Claude finished whatever it was doing. End a turn
    // MonoCode did not send before starting the next one, or the chat would
    // keep waiting on it and never send its queue (L-186).
    finishExternal(live);
    // Native acceptance, rather than process creation, establishes resumable history.
    if (!bindings.has(live.id)) {
      bindings.set(live.id, live.binding);
      emit(live, {
        type: "session.providerBound",
        providerSessionId: live.binding.nativeId,
      });
    }
    live.stopping = 0;
    live.interrupted = undefined;
    live.continuation = undefined;
    live.noteFirst = false;
    live.held = [];
    live.transcript = newTranscriptState(live.transcript);
    live.stopText = undefined;
    live.lastReply = undefined;
    // A doubled or missing first letter is our own repaste, not other input:
    // count it as delivered instead of locking the chat (L-187).
    if (
      live.pending &&
      (interactivePromptMatches(live.pending.text, row.prompt) ||
        interactivePromptNearlyMatches(live.pending.text, row.prompt) ||
        interactivePromptRewritten(live.pending.text, row.prompt))
    ) {
      if (!live.pending.accepted) {
        live.pending.accepted = true;
        clearTimeout(live.pending.timer);
        live.pending.onAccepted?.();
        emit(live, {
          type: "turn.started",
          providerTurnId: String(row.bridgeId),
        });
      }
    } else {
      // Fork (L-572): our message was already accepted, so a new prompt only
      // means that its turn is over. Nothing was lost; don't lock the chat.
      if (live.pending?.accepted) complete(live);
      else if (live.pending)
        fail(
          live,
          "The CLI accepted different input. Review the terminal before resending.",
        );
      live.external = `interactive:${live.binding.nativeId}:${String(row.bridgeId)}`;
      live.onEvent({
        type: "externalTurn.started",
        turnId: live.external,
        text: typeof row.prompt === "string" ? row.prompt : "",
        nativeId: live.binding.nativeId,
      });
    }
  }
  if (event === "MessageDisplay" || event === "PreToolUse" || isToolEnd(row))
    liveRow(live, row);
  if (event === "PostModelSwitch" && row.source === "auto") {
    const from = modelName(row.from_model);
    const to = modelName(row.to_model);
    if (to)
      emit(live, {
        type: "status",
        key: "claude-model-switch",
        text: from
          ? `Claude Code switched models by itself: ${from} → ${to}`
          : `Claude Code switched models by itself, to ${to}`,
      });
  }
  if (
    (event === "PermissionRequest" ||
      (event === "PreToolUse" && row.tool_name === "AskUserQuestion")) &&
    typeof row.bridgeId === "number"
  ) {
    const requestId = row.bridgeId;
    const input = asRecord(row.tool_input) ?? {};
    const name =
      typeof row.tool_name === "string" ? row.tool_name : "Claude tool";
    live.approvals.set(requestId, row);
    const questions =
      name === "AskUserQuestion" ? questionsFromUnknown(input) : [];
    const ownAttachment =
      event === "PermissionRequest" &&
      name === "Read" &&
      typeof input.file_path === "string" &&
      attachmentReads.get(live.id)?.has(readKey(input.file_path)) === true;
    if (ownAttachment) {
      void replyInteractiveClaude(live.id, requestId, "allow");
    } else if (questions.length) {
      emit(live, {
        type: "question.asked",
        requestId,
        questions,
        title: "Claude Code question",
      });
    } else {
      emit(live, {
        type: "approval.requested",
        requestId,
        title: toolTitle(name, input),
        kind: toolKindFromName(name),
        callId:
          typeof row.tool_use_id === "string" ? row.tool_use_id : undefined,
        preview: previewFromTool(name, input),
      });
    }
  }
  if (
    event === "Notification" &&
    row.notification_type !== "idle_prompt" &&
    !(
      typeof row.message === "string" &&
      /^Claude is waiting for your input[.!]?$/i.test(row.message.trim())
    )
  ) {
    emit(live, {
      type: "status",
      text:
        typeof row.message === "string"
          ? row.message
          : "Claude needs attention in the terminal",
    });
  }
  if (event === "PreToolUse" && row.tool_name === "AskUserQuestion") {
    emit(live, {
      type: "status",
      text: "Claude has a question. Answer in the native terminal if no form appears.",
    });
  }
  if (
    event === "BridgePermissionResolved" &&
    typeof row.request_id === "number" &&
    live.approvals.has(row.request_id)
  ) {
    const request = live.approvals.get(row.request_id);
    live.approvals.delete(row.request_id);
    if (request?.tool_name === "AskUserQuestion")
      emit(live, {
        type: "question.resolved",
        requestId: row.request_id,
        decision: "cancelled",
      });
    else
      emit(live, {
        type: "approval.resolved",
        requestId: row.request_id,
        decision: "cancelled",
      });
  }
  if (event === "PreCompact" && live.pending?.compact) {
    live.pending.accepted = true;
    clearTimeout(live.pending.timer);
    live.pending.onAccepted?.();
  }
  // Fork (L-265): an auto-compact can take a minute with no transcript
  // output, so the chat says so instead of looking stuck. The Compact button
  // already shows its own status.
  if (event === "PreCompact" && !live.pending?.compact)
    emit(live, {
      type: "status",
      key: "claude-compaction",
      text: "Compacting context…",
    });
  if (event === "PostCompact" && !live.pending?.compact) {
    emit(live, {
      type: "status",
      key: "claude-compaction",
      text: "Compacted context",
    });
    emit(live, { type: "context.stale" });
  }
  // PostCompact ends only a /compact turn. An auto-compact fires it mid-turn,
  // and Claude keeps working after it (fork, L-121).
  if (event === "Stop" && live.noteFirst) {
    // The reply to a background note ended; ours has not started yet.
    live.noteFirst = false;
  } else if (
    event === "Stop" ||
    (event === "PostCompact" && live.pending?.compact)
  ) {
    live.stopping = 1;
    if (live.pending) live.pending.sawStop = true;
    live.stopText =
      event === "Stop" && typeof row.last_assistant_message === "string"
        ? row.last_assistant_message.trim() || undefined
        : undefined;
  }
  // Fork (L-556): an interrupted turn has no Stop hook, so the chat waited
  // forever. Its last records still reach the transcript, so it settles like a
  // stopped one. After a Stop the turn has already ended.
  if (
    event === "Interrupt" &&
    !live.stopping &&
    (live.pending?.accepted || live.external)
  ) {
    settleInterrupt(live, "settling");
    emit(live, { type: "status", text: interruptText(row) });
  }
  if (event === "StopFailure")
    failTurn(
      live,
      `Claude stopped with an error: ${typeof row.error === "string" ? row.error : "review the native terminal"}`,
    );
  if (event === "SessionEnd") {
    if (live.pending)
      fail(
        live,
        "Claude ended the interactive session. Review its terminal before retrying.",
      );
    emit(live, { type: "session.ended" });
    finishExternal(live);
    live.background.clear();
    syncBackground(live);
  }
}

async function poll(live: Live): Promise<void> {
  if (live.stopped || live.polling) return;
  live.polling = true;
  live.wake = false;
  let more = false;
  try {
    const result = await invoke<Poll>("claude_interactive_poll", {
      sessionId: live.id,
      after: live.sequence,
    });
    if (live.stopped) return;
    live.phase = result.phase;
    more = result.more;
    if (result.events.length || result.lines.length) {
      live.lastActivity = Date.now();
      live.fastUntil = Date.now() + 2000;
    }
    // Prompt acceptance must be processed before its transcript activity.
    for (const row of result.events) hookEvent(live, row);
    for (const line of result.lines) {
      // Background completions can trigger a root assistant without another
      // UserPromptSubmit. Establish its GUI turn before rendering any deltas.
      let row: Record<string, unknown> | undefined;
      try {
        row = asRecord(JSON.parse(line)) ?? undefined;
      } catch {
        /* parser handles malformed records */
      }
      if (row?.type === "user" && live.continuation) {
        const content = asRecord(row.message)?.content;
        const text =
          typeof content === "string"
            ? content
            : Array.isArray(content)
              ? content.map((part) => asRecord(part)?.text ?? "").join("\n")
              : "";
        if (interactiveTaskNotification(text) === live.continuation) {
          if (live.pending?.accepted) complete(live);
          if (interactiveTaskEnded(text)) {
            live.background.delete(`task:${live.continuation}`);
            syncBackground(live);
          }
          live.continuation = undefined;
          live.transcript = newTranscriptState();
          releaseHeld(live);
        }
      }
      if (row && live.interrupted && isInterruptNote(row))
        settleInterrupt(live, "confirmed");
      // Claude's own notice after a failed request (usage limit, overload):
      // model "<synthetic>", no Stop hook follows. StopFailure has already
      // ended the turn, so show it as an error, not as a new turn (L-124).
      if (
        row?.type === "assistant" &&
        row.isApiErrorMessage === true &&
        !row.isSidechain &&
        !live.pending &&
        !live.external
      ) {
        if (typeof row.uuid === "string") {
          if (live.seenMessages.has(row.uuid)) continue;
          live.seenMessages.add(row.uuid);
        }
        const content = asRecord(row.message)?.content;
        const text = Array.isArray(content)
          ? content
              .flatMap((part) => {
                const block = asRecord(part);
                return block?.type === "text" && typeof block.text === "string"
                  ? [block.text]
                  : [];
              })
              .join("\n")
              .trim()
          : "";
        if (text) emit(live, { type: "session.error", message: text });
        continue;
      }
      if (
        row?.type === "assistant" &&
        !row.isSidechain &&
        typeof row.uuid === "string" &&
        !live.seenMessages.has(row.uuid)
      ) {
        live.seenMessages.add(row.uuid);
        if (!live.pending && !live.external) startExternal(live, row.uuid);
      }
      if (row?.type === "assistant" && !row.isSidechain) {
        const content = asRecord(row.message)?.content;
        if (Array.isArray(content))
          live.lastReply = content.flatMap((part) => {
            const block = asRecord(part);
            return block?.type === "text" && typeof block.text === "string"
              ? [block.text]
              : [];
          });
      }
      for (const event of interactiveTranscriptEvents(line, live.transcript))
        emit(
          live,
          event.type === "context" && live.contextWindow
            ? { ...event, window: live.contextWindow }
            : event,
        );
    }
    live.sequence = result.sequence;
    // Let final JSONL writes settle after Stop, including multi-page tool results.
    if (live.stopping && !result.more) {
      live.stopping = result.lines.length ? 1 : live.stopping + 1;
      const finalReplyRendered =
        live.pending?.compact ||
        !live.stopText ||
        ["", "\n"].some(
          (separator) =>
            live.lastReply?.join(separator).trim() === live.stopText,
        );
      if (
        live.stopping >= 3 &&
        live.phase === "ready" &&
        (live.pending ? live.pending.sawStop : live.external) &&
        finalReplyRendered
      ) {
        live.stopping = 0;
        complete(live);
      }
    }
  } catch (error) {
    if (!live.stopped)
      fail(
        live,
        `Interactive observation stopped: ${String(error)}. Use the native terminal or stop this session.`,
      );
    return;
  } finally {
    live.polling = false;
  }
  if (!live.stopped) {
    if (
      interactiveClaudeIdleSafe(live.id) &&
      Date.now() - live.lastParkCheck > 60000 &&
      Date.now() - live.lastActivity >= loadInteractiveIdleMinutes() * 60000
    ) {
      live.lastParkCheck = Date.now();
      try {
        if (await parkInteractiveClaude(live.id)) return;
      } catch {
        /* unavailable observation never authorizes a shutdown */
      }
    }
    const active =
      live.wake ||
      more ||
      live.pending ||
      live.external ||
      live.stopping ||
      live.approvals.size ||
      live.background.size ||
      live.phase !== "ready" ||
      Date.now() < live.fastUntil;
    live.timer = setTimeout(
      () => {
        void poll(live);
      },
      active ? 200 : 1500,
    );
  }
}

/** "Claude is still running a background task (coderabbit review…)." */
function backgroundBlocker(live: Live): string {
  const names = [...live.shownBackground.values()];
  if (!names.length) return "Claude still has work running in the background,";
  const list = names.map((name) => (name.length > 60 ? `${name.slice(0, 59)}…` : name)).join(", ");
  return names.length === 1
    ? `Claude is still running a background task (${list}),`
    : `Claude is still running ${names.length} background tasks (${list}),`;
}

/** The model and effort a running Claude was started with, e.g. "claude-opus-5-5 · high". */
function launchSummary(key: string): string {
  try {
    const [, , model, effort] = JSON.parse(key) as unknown[];
    const name = typeof model === "string" ? model.replace(/^[a-z]+:/, "") : model;
    return [name, effort].filter((part) => typeof part === "string" && part).join(" · ") || "its current settings";
  } catch {
    return "its current settings";
  }
}

function sameProjectAndAccount(a: string, b: string): boolean {
  try {
    const [cwdA, accountA] = JSON.parse(a) as unknown[];
    const [cwdB, accountB] = JSON.parse(b) as unknown[];
    return cwdA === cwdB && accountA === accountB;
  } catch {
    return false;
  }
}

function launchKey(input: SendTurnInput): string {
  return JSON.stringify([
    input.cwd,
    input.providerAccountId ?? "default",
    input.model,
    input.modelSettings?.effort,
    input.modelSettings?.fast,
    input.modelSettings?.context,
    claudeThinkingDisplay(input.modelSettings),
    input.runtimeMode,
    input.intent === "plan",
  ]);
}

/** A send that starts Claude: its prompt rides the launch command instead of a paste. */
type LaunchPrompt = { text: string; submissionId: string; pending: Pending };

/**
 * Reuse or start the session's Claude. When this call starts Claude and a
 * `launch` prompt is given, it becomes Claude's prompt argument and
 * `live.pending` before any hook can arrive; `launched` says the send is
 * already in flight and must not be pasted as well.
 */
async function ensureLive(
  input: SendTurnInput,
  epoch: number,
  launch?: LaunchPrompt,
): Promise<{ live: Live; launched: boolean }> {
  await parking.get(input.sessionId);
  checkEpoch(input.sessionId, epoch);
  let live = lives.get(input.sessionId);
  const key = launchKey(input);
  if (live && live.key !== key) {
    const otherwiseIdle =
      !live.pending &&
      !live.external &&
      !live.approvals.size &&
      live.phase === "ready" &&
      !live.terminal.owner &&
      live.terminal.ready();
    const waitingOnBackground =
      live.background.size > 0 || live.uncertainBackground;
    // Fork (L-365): new settings mean restarting Claude, which would end the
    // tasks it left running. Send on the settings it already has; the next
    // send after the tasks end restarts with the new ones.
    if (
      otherwiseIdle &&
      waitingOnBackground &&
      sameProjectAndAccount(live.key, key)
    ) {
      live.onEvent = input.onEvent;
      resendBackground(live);
      emit(live, {
        type: "status",
        text: `${backgroundBlocker(live)} so this message was sent with the settings it is running on (${launchSummary(live.key)}). Your new model, effort or permission settings apply to the first message after it finishes.`,
      });
      return { live, launched: false };
    }
    if (!otherwiseIdle || waitingOnBackground) {
      throw new PromptNotSentError(
        waitingOnBackground
          ? `${backgroundBlocker(live)} and changing the project or account restarts Claude, which would end it. Wait for it to finish, or stop it first. No prompt was sent.`
          : "Claude is still busy (a reply, a question or the native terminal), and changing the model, effort or permissions restarts it. Wait until it is idle, or send without changing them. No prompt was sent.",
      );
    }
    await stopInteractiveClaude(input.sessionId, true);
    checkEpoch(input.sessionId, epoch);
    live = undefined;
  }
  if (live?.terminal.stopped) {
    await stopInteractiveClaude(input.sessionId, true);
    checkEpoch(input.sessionId, epoch);
    live = undefined;
  }
  // Fork (L-517): MCP servers changed in Settings since this Claude started.
  // Restart it on the same conversation when it is fully idle; while it is
  // busy or has background tasks, send on the running Claude instead and
  // restart at the first idle message.
  if (live && live.mcpGeneration !== claudeMcpGeneration()) {
    const idle =
      !live.pending &&
      !live.external &&
      !live.approvals.size &&
      live.phase === "ready" &&
      !live.terminal.owner &&
      live.terminal.ready() &&
      live.background.size === 0 &&
      !live.uncertainBackground;
    if (idle) {
      await stopInteractiveClaude(input.sessionId, true);
      checkEpoch(input.sessionId, epoch);
      live = undefined;
    }
  }
  if (live) {
    live.onEvent = input.onEvent;
    resendBackground(live);
    return { live, launched: false };
  }
  if (hasHeadlessChildBackend() || !isTauri())
    throw new Error(
      "Claude Interactive currently requires the local desktop app. Use Structured for remote hosts.",
    );
  const binding = bindings.get(input.sessionId);
  if (
    binding &&
    (binding.cwd !== input.cwd ||
      (binding.accountId ?? "default") !==
        (input.providerAccountId ?? "default"))
  ) {
    throw new NativeResumeError(
      "Interactive Claude is bound to a different project or account.",
    );
  }
  const nativeId =
    (input.fork ? crypto.randomUUID() : undefined) ??
    input.nativeResume?.providerSessionId ??
    binding?.nativeId ??
    crypto.randomUUID();
  if (binding && input.nativeResume && binding.nativeId !== nativeId)
    throw new NativeResumeError("Native Claude session identity changed.");
  const nextBinding = {
    nativeId,
    cwd: input.cwd,
    accountId: input.providerAccountId,
  };
  const { path: binary } = await resolveClaudeBinary();
  checkEpoch(input.sessionId, epoch);
  const terminal = await createInteractiveTerminal(input.sessionId, (code) => {
    const current = lives.get(input.sessionId);
    if (current && !current.stopped && !parking.has(input.sessionId)) {
      fail(
        current,
        `Claude's native terminal exited${code == null ? "" : ` (code ${code})`}. Check the Claude installation and sign-in before starting another turn.`,
      );
      clearTimeout(current.timer);
    }
  });
  try {
    checkEpoch(input.sessionId, epoch);
  } catch (error) {
    terminal.dispose();
    throw error;
  }
  live = {
    id: input.sessionId,
    binding: nextBinding,
    key,
    mcpGeneration: claudeMcpGeneration(),
    terminal,
    stopped: false,
    phase: "starting",
    sequence: 0,
    transcript: newTranscriptState(),
    onEvent: input.onEvent,
    approvals: new Map(),
    stopping: 0,
    lastActivity: Date.now(),
    fastUntil: Date.now() + 2000,
    polling: false,
    wake: false,
    background: new Set(),
    uncertainBackground: false,
    shownBackground: new Map(),
    shownBackgroundKey: "",
    backgroundCommands: new Map(),
    agentCalls: new Map(),
    shownAgents: new Set(),
    seenMessages: new Set(),
    lastParkCheck: 0,
    held: [],
  };
  lives.set(input.sessionId, live);
  stoppedDiagnostics.delete(input.sessionId);
  // Set before Claude starts: its UserPromptSubmit hook can be the first event.
  if (launch) live.pending = launch.pending;
  try {
    const effort = input.modelSettings?.effort;
    if (
      effort === "ultracode" ||
      effort === "ultrathink" ||
      input.modelSettings?.thinking === "true"
    ) {
      throw new Error(
        "Configure Ultracode, Ultrathink or legacy Thinking in the native terminal; GUI interactive launch supports standard effort levels.",
      );
    }
    await invoke("claude_interactive_start", {
      input: {
        sessionId: input.sessionId,
        nativeId,
        resume: !input.fork && (!!binding || !!input.nativeResume),
        fork: input.fork,
        cwd: input.cwd,
        binary,
        accountId: input.providerAccountId,
        model: resolveClaudeApiModelId(
          nativeModelId(input.model),
          input.modelSettings?.context,
        ),
        effort: normalizeClaudeCliEffort(effort, nativeModelId(input.model)),
        fast: input.modelSettings?.fast === "true",
        thinkingDisplay: claudeThinkingDisplay(input.modelSettings),
        permissionMode:
          input.intent === "plan"
            ? "plan"
            : runtimeModeToPermission(input.runtimeMode),
        prompt: launch
          ? { submissionId: launch.submissionId, text: launch.text }
          : undefined,
        trustFolder: loadInteractiveFolderTrust(),
      },
    });
    checkEpoch(input.sessionId, epoch);
    await terminal.started();
    checkEpoch(input.sessionId, epoch);
    emit(live, { type: "session.started" });
    emit(live, {
      type: "diagnostic.lifecycle",
      operation: "transport",
      identity: nativeId,
      state: "interactive-pty-cli",
    });
    void poll(live);
    return { live, launched: !!launch };
  } catch (error) {
    await stopInteractiveClaude(input.sessionId);
    throw error;
  }
}

export async function sendInteractiveClaude(
  input: SendTurnInput,
  epoch = interactiveClaudeEpoch(input.sessionId),
): Promise<void> {
  // Text read from Windows files (skills, notes) can carry CRLF; a line
  // break is not a control character the terminal must refuse.
  if (input.text.includes("\r"))
    return sendInteractiveClaude(
      { ...input, text: input.text.replace(/\r\n?/g, "\n") },
      epoch,
    );
  // Fork (L-489): pasted errors can carry a stray control byte (SQLite's
  // busy code printed raw). It would act as a key press in the terminal, so
  // drop it and send the rest instead of refusing the whole message.
  if (CONTROL_CHARS.test(input.text))
    return sendInteractiveClaude(
      { ...input, text: withoutControlChars(input.text) },
      epoch,
    );
  if (input.fork?.forkPoint)
    throw new NativeForkError(
      "Interactive Claude only forks full native history. Use copied context for a selected earlier turn. No prompt was sent.",
    );
  // Fork (L-467): Tasks mode and Operator work here (the terminal gets the
  // app CLI key); orchestration leads and private chats still need Structured.
  // L-543: say which of the two it is. A private chat can't be Interactive
  // because the claude CLI always saves the conversation to disk (it only
  // skips that in print mode). An orchestration lead needs the run's control
  // key and hidden worker-result turns, which the terminal does not have yet.
  if (input.ephemeral) {
    throw new Error(
      "Private chats can't run Interactive: Claude's terminal always saves the conversation to disk. Switch this chat to Structured. No prompt was sent.",
    );
  }
  if (input.leadsAgents) {
    throw new Error(
      "An orchestration lead can't run Interactive yet. Switch this chat to Structured to lead the run; the agents it starts can still use any provider. No prompt was sent.",
    );
  }
  if (!input.text.trim())
    throw new Error("There's nothing to send. No prompt was sent.");
  if (
    (input.text.trimStart().startsWith("/") &&
      input.text.trim() !== "/compact")
  ) {
    throw new Error(
      "Use the native terminal for slash commands. No prompt was sent.",
    );
  }
  const submissionId = input.diagnostic?.submissionId ?? crypto.randomUUID();
  // Claude discards input typed while it starts, so a send that starts Claude
  // hands it the prompt as a launch argument (as Orca does) when it can.
  // Fork (L-410): notes go in the prompt as text; only real files are saved.
  const notesText = interactiveNotesText(input.attachments ?? []);
  const files = (input.attachments ?? []).filter((file) => file.text == null);
  const launchText = input.text.replace(/	/g, "    ") + notesText;
  const launch =
    !files.length &&
    input.text.trim() !== "/compact" &&
    canLaunchWithPrompt(launchText)
      ? newTurn(launchText, false, input.onAccepted)
      : undefined;
  await clearFault(input.sessionId);
  checkEpoch(input.sessionId, epoch);
  const { live, launched } = await ensureLive(
    input,
    epoch,
    launch && { text: launchText, submissionId, pending: launch.pending },
  ).catch((error: unknown) => {
    if (input.fork)
      throw new NativeForkError(
        `Native Interactive fork failed before sending: ${String(error)}`,
      );
    throw error;
  });
  if (launched && launch) {
    const { pending } = launch;
    wakePoll(live);
    void watchLaunch(live, pending);
    await launch.done;
    return;
  }
  checkEpoch(input.sessionId, epoch);
  if (live.fault)
    throw live.terminal.stopped
      ? faultError(live)
      : new PromptNotSentError(
          `${live.fault} Open the model picker → Open native terminal, check it, then use Return to chat once its prompt is empty (or Stop Claude). No prompt was sent.`,
        );
  const deadline = Date.now() + 20000;
  while (
    !live.stopped &&
    !live.fault &&
    !live.terminal.stopped &&
    live.phase === "starting" &&
    Date.now() < deadline
  ) {
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
  }
  // SessionStart alone is insufficient: trust/model dialogs can still own input.
  await waitForIdlePrompt(live, deadline);
  if (live.fault) throw faultError(live);
  checkEpoch(input.sessionId, epoch);
  // Answering a native dialog (such as folder trust) leaves the terminal owning
  // input. An idle, empty prompt holds no draft to clobber, so take input back.
  // A fresh keystroke may not have echoed yet; only trust a screen drawn after it.
  const screen = live.terminal.owner ? live.terminal.inspect() : undefined;
  if (
    screen?.reason === "ready" &&
    (screen.inputAgeMs ?? Infinity) >= RECLAIM_AFTER_INPUT_MS &&
    (screen.outputAgeMs ?? Infinity) < (screen.inputAgeMs ?? Infinity) &&
    !live.pending &&
    !live.external &&
    !live.stopped &&
    live.phase === "ready"
  ) {
    await live.terminal.reclaim();
    checkEpoch(input.sessionId, epoch);
  }
  if (
    live.pending ||
    live.external ||
    live.stopped ||
    live.phase !== "ready" ||
    live.terminal.owner ||
    !live.terminal.ready()
  ) {
    const snapshot = readinessSnapshot(live);
    live.lastBlocked = snapshot;
    emit(live, {
      type: "diagnostic.lifecycle",
      operation: "interactive-readiness",
      identity: live.binding.nativeId,
      state: JSON.stringify(snapshot),
    });
    const reason = snapshot.terminal.reason;
    const explanation = live.terminal.owner
      ? "The native terminal currently has input."
      : live.pending || live.external || live.phase !== "ready"
        ? "Claude has not reached an idle conversation state."
        : reason === "no-output" || reason === "starting"
          ? "Claude started, but no terminal output reached MonoCode."
          : reason === "settling" || reason === "parsing"
            ? "Claude's terminal output did not settle before the startup timeout."
            : reason === "native-dialog" || snapshot.terminal.dialogOnScreen
              ? "Claude is showing a native menu or setup dialog (a new account first asks whether to trust this folder)."
              : "MonoCode could not recognize Claude's empty input prompt.";
    throw new PromptNotSentError(
      `${explanation} Open the model picker → Open native terminal. Use Return to chat once its prompt is empty; if it is already empty, Copy diagnostics there. No prompt was sent.`,
    );
  }
  const compact = input.text.trim() === "/compact";
  if (compact && (live.background.size || live.uncertainBackground))
    throw new PromptNotSentError(
      "Wait for background work to finish before compacting. No command was sent.",
    );
  // The native input editor expands pasted tabs to four spaces before its hook.
  // Match that verified representation so indentation is not mistaken for a
  // different prompt and delivery can still be confirmed exactly.
  let text = compact
    ? "/compact"
    : input.text.replace(/\t/g, "    ") + notesText;
  if (compact && notesText)
    throw new Error("Compact cannot include attachments. No prompt was sent.");
  if (files.length) {
    if (compact)
      throw new Error(
        "Compact cannot include attachments. No prompt was sent.",
      );
    const paths = await invoke<string[]>("claude_interactive_attachments", {
      nativeId: live.binding.nativeId,
      attachments: files,
    });
    const readable = attachmentReads.get(input.sessionId);
    if (readable) for (const path of paths) readable.add(readKey(path));
    checkEpoch(input.sessionId, epoch);
    // A redraw (often the repaint above, after a long idle) can still be
    // arriving once the files are saved; wait for it instead of failing.
    if (!live.pending && !live.external)
      await waitForIdlePrompt(live, Date.now() + ATTACHMENT_SETTLE_MS, true);
    checkEpoch(input.sessionId, epoch);
    if (
      live.pending ||
      live.external ||
      live.stopped ||
      live.phase !== "ready" ||
      live.terminal.owner ||
      !live.terminal.ready()
    ) {
      const snapshot = readinessSnapshot(live);
      live.lastBlocked = snapshot;
      emit(live, {
        type: "diagnostic.lifecycle",
        operation: "interactive-readiness-attachments",
        identity: live.binding.nativeId,
        state: JSON.stringify(snapshot),
      });
      throw new PromptNotSentError(
        "Claude changed state while saving attachments. No prompt was sent.",
      );
    }
    text +=
      INTERACTIVE_ATTACHMENTS_HEADER +
      paths
        .map(
          (path, index) =>
            `${JSON.stringify(files[index].name)}: ${JSON.stringify(path)}`,
        )
        .join("\n");
  }
  live.terminal.writing = true;
  const { pending, done } = newTurn(text, compact, input.onAccepted);
  live.pending = pending;
  wakePoll(live);
  const submit = (
    action: "enter" | "repaste" | "abort",
  ): Promise<PasteSettle | null | undefined> =>
    invoke("claude_interactive_submit", {
      sessionId: input.sessionId,
      submissionId,
      action,
    });
  let outcome: PasteOutcome = "unknown";
  const paste: PasteWatch = { noisy: false };
  try {
    const pastedAt = Date.now();
    const settle = await invoke<PasteSettle | null | undefined>(
      "claude_interactive_send",
      { sessionId: input.sessionId, submissionId, text },
    );
    paste.noisy = settle === "noisy";
    outcome = await awaitPasteShown(live, pending, text, pastedAt, paste, () =>
      submit("repaste"),
    );
    if (outcome === "dropped") {
      await submit("abort");
      live.pending = undefined;
      pending.reject(
        new PromptNotSentError(
          "Claude did not receive this message: its prompt stayed empty, so nothing was sent. Send it again.",
        ),
      );
    } else if (outcome === "unknown") {
      fail(
        live,
        "Prompt delivery is unconfirmed: Claude's prompt never showed the message, so Enter was not pressed and nothing was sent. Send it again.",
        true,
      );
    } else if (outcome === "shown") {
      await submit("enter");
      if (!pending.accepted && live.pending === pending) {
        watchDelivery(live, pending);
      }
    }
  } catch (error) {
    outcome = "unknown";
    fail(
      live,
      `Prompt delivery is unconfirmed: ${String(error)}. Review the native terminal before resending.`,
    );
  } finally {
    live.terminal.writing = false;
  }
  if (outcome === "shown")
    await retryEnter(live, pending, text, paste, () => submit("enter"));
  await done;
}

/**
 * Fork (L-584): an earlier send's fault no longer blocks the next one when
 * nothing can go wrong. With Claude idle at an empty prompt this is what Return
 * to chat does (the backend checks its own phase too). A message that was pasted
 * but never submitted still sits in the prompt: restart Claude on the same
 * conversation to drop it, unless that would end running work or someone has
 * typed there. Anything else stays blocked for a look at the terminal.
 */
async function clearFault(id: string): Promise<void> {
  const live = lives.get(id);
  if (!live?.fault || live.stopped || live.terminal.stopped) return;
  if (live.pending || live.terminal.writing) return;
  if (live.terminal.ready()) {
    await returnInteractiveClaudeToChat(id).catch(() => undefined);
    return;
  }
  if (
    live.unsentDraft &&
    !live.background.size &&
    !live.uncertainBackground &&
    !live.approvals.size &&
    live.terminal.inspect().inputAgeMs == null
  )
    await stopInteractiveClaude(id, true);
}

/** Reports a submitted prompt that Claude never confirmed. */
function watchDelivery(live: Live, pending: Pending): void {
  pending.timer = setTimeout(() => {
    if (live.pending !== pending || pending.accepted) return;
    // Queued behind Claude's reply to a background note (L-572): wait on.
    if (live.noteFirst) watchDelivery(live, pending);
    else
      fail(
        live,
        "Prompt delivery is unconfirmed. Review the native terminal; this message will not be resent automatically.",
      );
  }, 15000);
}

/**
 * Waits for Claude to submit its launch prompt. A menu of its own can hold the
 * prompt back; the chat asks it, and the time to answer does not count.
 */
async function watchLaunch(live: Live, pending: Pending): Promise<void> {
  const waiting = (): boolean =>
    live.pending === pending && !pending.accepted && !live.stopped;
  const asked: NativeMenu[] = [];
  let deadline = Date.now() + LAUNCH_ACCEPT_TIMEOUT_MS;
  while (waiting() && Date.now() < deadline) {
    await pause(MENU_CHECK_MS);
    if (!waiting()) return;
    // Someone typing in the terminal is already answering there.
    const menu = live.terminal.owner ? null : live.terminal.menu();
    if (!menu || asked.some((seen) => sameNativeMenu(seen, menu))) continue;
    asked.push(menu);
    if ((await askNativeMenu(live, menu)) === "skipped") break;
    deadline = Date.now() + LAUNCH_AFTER_MENU_MS;
  }
  if (waiting())
    fail(
      live,
      "Claude has not picked up this message yet. Open the model picker → Open native terminal: a dialog may be waiting (a new account first asks whether to trust this folder). Once it is answered Claude sends the message itself, so do not resend it.",
    );
}

/** A prompt in flight and the promise its turn settles. */
function newTurn(
  text: string,
  compact: boolean,
  onAccepted: (() => void) | undefined,
): { pending: Pending; done: Promise<void> } {
  let resolveTurn: () => void = () => undefined;
  let rejectTurn: (error: Error) => void = () => undefined;
  const done = new Promise<void>((resolve, reject) => {
    resolveTurn = resolve;
    rejectTurn = reject;
  });
  // Attach a rejection handler before IPC: hook polling can fail while it awaits.
  void done.catch(() => undefined);
  return {
    pending: {
      text,
      compact,
      accepted: false,
      resolve: resolveTurn,
      reject: rejectTurn,
      onAccepted,
    },
    done,
  };
}

/** How long a launch prompt may wait for Claude to submit it (a startup dialog holds it). */
const LAUNCH_ACCEPT_TIMEOUT_MS = 45_000;
/** After an answer Claude may first summarize the whole conversation. */
const LAUNCH_AFTER_MENU_MS = 5 * 60_000;
/** Longest wait for Claude to draw a paste; a resumed chat can stall seconds after it mounts. */
const PASTE_SHOWN_TIMEOUT_MS = 20_000;
/** Output this long after a paste is Claude's own drawing, not ConPTY's instant echo. */
const PASTE_ECHO_MS = 500;
/** A screen quiet this long has finished drawing what Claude received. */
const SCREEN_QUIET_MS = 1500;
/** Press Enter again while the paste still sits in the prompt this long after a press. */
const ENTER_RETRY_MS = 3000;

type PasteOutcome = "shown" | "accepted" | "dropped" | "unknown";

/**
 * How the backend saw native output after a paste: it went quiet, or it kept
 * drawing (an animated status line) past the ingest floor (L-133).
 */
type PasteSettle = "quiet" | "noisy";

/** Whether the latest paste's native output stayed noisy; repaste updates it. */
type PasteWatch = { noisy: boolean };

/**
 * What Claude's prompt box holds, and whether that is the pasted `text`. A
 * draft taller than the screen has no box to read, so its rows are compared
 * with the text instead (L-584).
 */
function readDraft(
  live: Live,
  text: string,
): { draft: string | null; showsPaste: boolean } {
  const draft = live.terminal.composer();
  if (draft != null)
    return { draft, showsPaste: composerShowsPaste(draft, text) };
  const tail = live.terminal.draftTail();
  return tail && draftTailShowsPaste(tail, text)
    ? { draft: tail.join("\n"), showsPaste: true }
    : { draft: null, showsPaste: false };
}

/** Track how long the prompt's draft text has stayed the same. */
function draftHold(): (draft: string | null) => number {
  let held: string | null = null;
  let since = Date.now();
  return (draft) => {
    if (draft !== held) {
      held = draft;
      since = Date.now();
    }
    return Date.now() - since;
  };
}

/**
 * Wait until Claude's prompt box shows the paste. Output bytes prove nothing:
 * ConPTY echoes at once, and Claude 2.1.303 discards input that arrives while
 * its startup screen takes over the terminal. A prompt Claude redrew empty after
 * the paste means nothing reached it, so paste once more, then report "dropped".
 * A prompt that is not redrawn (Claude stalled) is never repasted.
 *
 * When the backend reports noisy output, the screen never goes quiet, so the
 * output-age check cannot pass; instead the prompt must show the paste with its
 * text unchanged for SCREEN_QUIET_MS (L-133).
 */
async function awaitPasteShown(
  live: Live,
  pending: Pending,
  text: string,
  pastedAt: number,
  paste: PasteWatch,
  repaste: () => Promise<PasteSettle | null | undefined>,
): Promise<PasteOutcome> {
  let repasted = false;
  const heldFor = draftHold();
  for (;;) {
    if (live.pending !== pending || pending.accepted) return "accepted";
    if (live.stopped || live.terminal.stopped || live.terminal.owner)
      return "unknown";
    const screen = live.terminal.inspect();
    const { draft, showsPaste } = readDraft(live, text);
    const age = screen.pendingParses ? 0 : (screen.outputAgeMs ?? 0);
    const redrawn =
      screen.outputAgeMs != null &&
      Date.now() - screen.outputAgeMs >= pastedAt + PASTE_ECHO_MS;
    const held = heldFor(draft);
    if (showsPaste && age >= 300) return "shown";
    if (showsPaste && paste.noisy && held >= SCREEN_QUIET_MS) return "shown";
    if (draft === "" && redrawn && age >= SCREEN_QUIET_MS) {
      if (repasted) return "dropped";
      repasted = true;
      pastedAt = Date.now();
      paste.noisy = (await repaste()) === "noisy";
      continue;
    }
    if (Date.now() - pastedAt >= PASTE_SHOWN_TIMEOUT_MS) return "unknown";
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
  }
}

/**
 * Claude can miss an Enter during a post-startup stall and keep the paste as a
 * draft. While it still shows the paste unsubmitted, press Enter again (twice at
 * most); once submitted the prompt is empty and a stray Enter does nothing.
 */
async function retryEnter(
  live: Live,
  pending: Pending,
  text: string,
  paste: PasteWatch,
  enter: () => Promise<unknown>,
): Promise<void> {
  let enteredAt = Date.now();
  const heldFor = draftHold();
  for (let enters = 1; enters < 3; ) {
    await new Promise<void>((resolve) => setTimeout(resolve, 250));
    if (
      live.pending !== pending ||
      pending.accepted ||
      live.stopped ||
      live.terminal.stopped ||
      live.terminal.owner
    )
      return;
    const screen = live.terminal.inspect();
    const { draft, showsPaste } = readDraft(live, text);
    const held = heldFor(draft);
    // Noisy output never goes quiet: a draft that holds still stands in (L-133).
    const settled = paste.noisy
      ? held >= 1000
      : !screen.pendingParses && (screen.outputAgeMs ?? 0) >= 1000;
    if (
      Date.now() - enteredAt < ENTER_RETRY_MS ||
      !settled ||
      !showsPaste
    )
      continue;
    try {
      await enter();
    } catch {
      return; // Claude acknowledged meanwhile, or the user took the terminal.
    }
    enters++;
    enteredAt = Date.now();
  }
}

export async function replyInteractiveClaude(
  id: string,
  requestId: number,
  decision: ApprovalDecision | "terminal",
  reply?: UserQuestionReply,
): Promise<void> {
  const live = lives.get(id);
  if (live?.menu?.requestId === requestId) {
    if (decision !== "terminal") await answerNativeMenu(live, live.menu, reply);
    return;
  }
  const row = live?.approvals.get(requestId);
  if (!live || !row) return;
  wakePoll(live);
  const input = asRecord(row.tool_input) ?? {};
  const questions = questionsFromUnknown(input);
  const updatedInput =
    reply?.kind === "answered"
      ? askUserQuestionAllowInput(input, reply)
      : undefined;
  try {
    await invoke("claude_interactive_reply", {
      sessionId: id,
      requestId,
      behavior: reply?.kind === "skipped" ? "deny" : decision,
      updatedInput,
    });
    live.approvals.delete(requestId);
    if (questions.length)
      emit(live, {
        type: "question.resolved",
        requestId,
        decision: reply?.kind === "answered" ? "answered" : "skipped",
      });
    else
      emit(live, {
        type: "approval.resolved",
        requestId,
        decision: decision === "terminal" ? "cancelled" : decision,
      });
  } catch (error) {
    emit(live, {
      type: "status",
      text: `Approval reply failed: ${String(error)}. Review the native terminal.`,
    });
  }
}

/**
 * Return to chat is the user's confirmation that they reviewed the native
 * terminal, so it also clears a fault left by an earlier send. Claude must be
 * idle with no tracked turn and an empty prompt (`reclaim` checks the screen,
 * the backend checks its phase). A pasted draft or a turn still running keeps
 * it blocked, so an unconfirmed prompt is never resent without that review.
 * After a faulted send the backend phase can stay "sending" (Claude never
 * acknowledged the prompt) or "unconfirmed"; the backend accepts those here.
 */
export async function returnInteractiveClaudeToChat(id: string): Promise<void> {
  const live = lives.get(id);
  if (!live || live.stopped) throw new Error("Interactive Claude is not running.");
  // A fault stops polling, so live.phase and live.external are frozen at the
  // moment of the fault. The backend checks its current phase in reclaim().
  if (
    live.pending ||
    live.terminal.writing ||
    (!live.fault && (live.external || live.phase !== "ready"))
  )
    throw new Error(
      "Wait for the native conversation to finish before returning to chat.",
    );
  await live.terminal.reclaim();
  live.phase = "ready";
  live.fault = undefined;
  live.unsentDraft = false;
  // Observation stops after a poll failure; returning restarts it.
  wakePoll(live);
}

export async function releaseInteractiveApprovals(id: string): Promise<void> {
  const live = lives.get(id);
  if (!live) return;
  live.terminal.owner = true;
  for (const requestId of live.approvals.keys())
    await replyInteractiveClaude(id, requestId, "terminal");
}

export async function cancelInteractiveClaude(id: string): Promise<void> {
  // Killing the owner is unambiguous even if a native menu owns input.
  await stopInteractiveClaude(id);
}

export async function stopInteractiveClaude(
  id: string,
  preserveEpoch = false,
): Promise<void> {
  if (!preserveEpoch) epochs.set(id, interactiveClaudeEpoch(id) + 1);
  const live = lives.get(id);
  if (live) {
    // Its background tasks end with the CLI (L-265).
    live.background.clear();
    syncBackground(live);
    live.stopped = true;
    clearTimeout(live.timer);
    finishExternal(live);
    clearTimeout(live.pending?.timer);
    live.pending?.reject(
      new Error(
        "Interactive Claude stopped. Review any unconfirmed prompt before resending.",
      ),
    );
    live.pending = undefined;
  }
  await invoke("claude_interactive_stop", { sessionId: id });
  if (live) {
    live.phase = "stopped";
    live.terminal.stopped = true;
    stoppedDiagnostics.delete(id);
    stoppedDiagnostics.set(id, {
      status: "stopped",
      current: readinessSnapshot(live),
      lastBlocked: live.lastBlocked,
    });
    while (stoppedDiagnostics.size > MAX_STOPPED_DIAGNOSTICS)
      stoppedDiagnostics.delete(stoppedDiagnostics.keys().next().value!);
  }
  lives.delete(id);
  live?.terminal.dispose();
}

export async function forgetInteractiveClaude(id: string): Promise<void> {
  epochs.set(id, interactiveClaudeEpoch(id) + 1);
  if (lives.has(id)) await stopInteractiveClaude(id);
  bindings.delete(id);
  stoppedDiagnostics.delete(id);
}

/**
 * Fork (L-490): ends a background task's process on this computer, like
 * Claude desktop's stop, with no prompt and no tokens. False when it can't be
 * matched to exactly one process under this chat's Claude; the caller then
 * asks Claude as before.
 */
export async function stopInteractiveBackgroundTask(
  id: string,
  task: string,
): Promise<boolean> {
  const live = lives.get(id);
  if (!live || live.stopped || !isTauri()) return false;
  const key = [...live.shownBackground].find(([, label]) => label === task)?.[0];
  const command = key ? live.backgroundCommands.get(key) : undefined;
  if (!key || !command) return false;
  const stopped = await invoke<boolean>("claude_interactive_stop_background", {
    sessionId: id,
    command,
  }).catch(() => false);
  if (!stopped) return false;
  live.background.delete(key);
  syncBackground(live);
  return true;
}

export function rejectInteractiveSteer(): never {
  throw new TurnNotReadyError(
    "Interactive Claude accepts one composer turn at a time. Queue it or use the native terminal.",
  );
}

/** The existing Compact button uses the same terminal owner and hook drain. */
export async function compactInteractiveClaude(
  input: CompactContextInput,
): Promise<void> {
  await sendInteractiveClaude({ ...input, text: "/compact" });
}
