import { TurnNotReadyError } from "../../core/types";
import { finiteCount, type UsageMeasurement, type UsageScope } from "../../../../features/debug-inspector/model/trace";
import { nativeModelId } from "../../../../features/sessions/model/models";
import { sameProviderAccountId } from "../../../../features/providers/model/providerAccounts";
import {
  exhaustedWindowResetAt,
  parseCodexRateLimits,
} from "../../../../features/providers/model/rateLimits";
import type { RuntimeMode } from "../../../../features/sessions/model/session";
import {
  questionPromptTitle,
  type UserQuestionReply,
} from "../../../../features/sessions/model/userQuestion";
import {
  validateMcpForm,
  type McpFormDraft,
  type McpFormField,
  type McpFormReply,
  type McpFormValue,
} from "../../../../features/sessions/model/mcpForm";
import {
  codexUsageToProcessed,
  diffCodexUsage,
  emptyCodexUsage,
  subtractCodexUsage,
  type CodexRawUsageRecord,
  type ProcessedUsage,
} from "../../../../features/sessions/model/tokenAccounting";
import {
  killChild,
  resolveCodexBinary,
  restoreMonoCodexAgentState,
  spawnChild,
  unwatchChild,
  watchChild,
} from "../../core/child";
import {
  addCodexTurnUsage,
  asRecord,
  buildThreadStartParams,
  buildTurnStartParams,
  buildTurnSteerParams,
  isRecoverableThreadResumeError,
  mapApprovalRequest,
  codexSubagentStates,
  codexSubagentThreadIds,
  mapCodexNotification,
  mapCodexSubagentSteps,
  stringField,
  toCodexApprovalDecision,
  type CodexApprovalKind,
  type CodexTurnUsage,
} from "./codexProtocol";
import { JsonRpcClient, type JsonRpcId } from "../../core/jsonRpc";
import {
  deleteGeneratedImages,
  saveGeneratedImage,
} from "../../../../platform/tauri/fs";
import { codexAsyncQuestions, codexAsyncQuestionResponse, codexQuestions, codexQuestionResponse } from "./codexQuestions";
import {
  codexMcpApprovalKindKeys,
  codexMcpConfirmation,
  codexMcpForm,
  isCodexComputerUseAccessConfirmation,
  type CodexInProgressMcpTool,
  type McpFormUnsupportedReason,
} from "./codexElicitation";
import { snapshotRemainder } from "../../core/streamText";
import { NativeForkError, NativeResumeError } from "../../core/types";
import { buildThreadForkParams } from "./codexProtocol";
import { prepareCodexMonoContext } from "./codexStore";
import type {
  ApprovalDecision,
  ApprovalScope,
  CompactContextInput,
  HarnessEvent,
  HarnessSessionInput,
  RewindLastTurnInput,
  RewindLastTurnResult,
  SendTurnInput,
  SteerTurnInput,
} from "../../core/types";

type ApprovalOutcome =
  { decision: ApprovalDecision; scope?: ApprovalScope } | "cancelled";

type PendingApproval = {
  rpcId: JsonRpcId;
  threadId: string;
  kind: CodexApprovalKind;
  grantKey?: string;
  serverName?: string;
  resolve: (decision: ApprovalOutcome) => void;
};

type PendingQuestion = {
  /** Async agentMessage questions have no pending server request. */
  rpcId: JsonRpcId | null;
  threadId: string;
  turnId?: string;
  sending?: boolean;
  event: Extract<HarnessEvent, { type: "question.asked" }>;
  isBlocking: boolean;
  timer?: ReturnType<typeof setTimeout>;
  resolve: (reply: UserQuestionReply | "cancelled") => void;
};

type PendingForm = {
  rpcId: JsonRpcId;
  threadId: string;
  event: Extract<HarnessEvent, { type: "form.requested" }>;
  resolve: (reply: McpFormReply | "cancelled") => void;
};

// Match Codex's non-blocking question policy: a minute of grace, then a
// minute of countdown. Interaction keeps the question open for the user.
const QUESTION_AUTO_RESOLVE_MS = 120_000;

type Live = {
  sessionId: string;
  rpc: JsonRpcClient;
  threadId: string;
  cwd: string;
  providerAccountId?: string;
  /** Thread-level network policy used when this app-server opened the thread. */
  controlsAgents: boolean;
  ephemeral: boolean;
  codexStore?: "mono";
  runtimeMode: RuntimeMode;
  /** Fork (L-583): requests from the server are turned down, never shown. */
  researchOnly: boolean;
  planning: boolean;
  onEvent: (event: HarnessEvent) => void;
  approvals: Map<number, PendingApproval>;
  questions: Map<number, PendingQuestion>;
  visibleQuestionId: number | null;
  forms: Map<number, PendingForm>;
  visibleFormId: number | null;
  nextApprovalUiId: number;
  /** In-progress MCP calls used to resolve elicitation tool names. */
  inProgressMcpTools: Map<string, CodexInProgressMcpTool>;
  cancelled: boolean;
  muteUpdates: boolean;
  activeTurnId: string | null;
  turns: Promise<void>;
  /** Resolves when the current turn completes (or is cancelled). */
  turnDone: (() => void) | null;
  turnFailed: ((error: Error) => void) | null;
  /** turn/completed arrived before runTurn registered turnDone. */
  turnEndPending: boolean;
  /** Cumulative thread usage baseline established before the active turn started. */
  threadBaseline?: CodexRawUsageRecord;
  /** Cumulative thread usage snapshot last seen from Codex. */
  lastThreadTotal?: CodexRawUsageRecord;
  /** Processed usage for the active turn. */
  turnUsage?: ProcessedUsage;
  /** Completed snapshots describe one item, not all text in the turn. */
  emittedAssistantByItem: Map<string, string>;
  emittedReasoningByItem: Map<string, string>;
  emittedGeneratedImages: Set<string>;
  emittedAsyncQuestions: Set<string>;
  turnGeneration: number;
  notificationQueue: Promise<void> | null;
  /** Child thread id -> the agent tool row that spawned it. */
  subagentThreads: Map<string, string>;
  /** Child notifications that arrived before their row was known. */
  pendingSubagent: Map<string, Array<{ method: string; params: unknown }>>;
  /** Agent rows still running, by call id, with the name to settle them under. */
  openAgentRows: Map<string, string>;
  /** Latest rate-limit windows by limit id, merged from sparse updates. */
  rateLimits: Map<string, Record<string, unknown>>;
  /** The active turn failed on a spent usage limit. */
  usageLimited: boolean;
  requestMetrics: CodexTurnUsage;
};

function trackNotificationQueue(live: Live, queued: Promise<void>): void {
  live.notificationQueue = queued;
  void queued.then(() => {
    if (live.notificationQueue === queued) live.notificationQueue = null;
  });
}

type Resume = {
  threadId: string;
  cwd: string;
  providerAccountId?: string;
  ephemeral?: boolean;
  codexStore?: "mono";
};

const liveByThread = new Map<string, Live>();
const resumeByThread = new Map<string, Resume>();
const mcpGrantsByThread = new Map<string, Set<string>>();
const mcpServerGrantsByThread = new Map<string, Set<string>>();
const cancelledThreads = new Set<string>();

let resolveCodexBinaryImpl: () => Promise<{ path: string }> =
  resolveCodexBinary;

/** Test seam. */
export function setCodexBinaryResolver(
  fn: () => Promise<{ path: string }>,
): void {
  resolveCodexBinaryImpl = fn;
}

export async function sendCodexTurn(input: SendTurnInput): Promise<void> {
  let live: Live;
  try {
    live = await ensureLive(input);
  } catch (error) {
    cancelledThreads.delete(input.sessionId);
    throw error;
  }
  if (cancelledThreads.delete(input.sessionId)) return;

  live.onEvent = input.onEvent;
  live.turns = live.turns
    .catch(() => undefined)
    .then(async () => {
      live.runtimeMode = input.runtimeMode;
      live.planning = input.intent === "plan";
      live.cancelled = false;
      live.muteUpdates = false;
      try {
        await runTurn(live, input);
      } catch (error) {
        if (live.cancelled) return;
        throw error;
      }
    });
  await live.turns;
}

export async function compactCodexContext(
  input: CompactContextInput,
): Promise<void> {
  if (input.ephemeral && !hasLiveCodexSession(input.sessionId, true)) {
    throw new Error("Send a message before compacting this chat");
  }
  let live: Live;
  try {
    live = await ensureLive(input);
  } catch (error) {
    cancelledThreads.delete(input.sessionId);
    throw error;
  }
  if (cancelledThreads.delete(input.sessionId)) return;

  live.onEvent = input.onEvent;
  live.turns = live.turns
    .catch(() => undefined)
    .then(async () => {
      live.cancelled = false;
      live.muteUpdates = false;
      try {
        await runCompaction(live);
      } catch (error) {
        if (live.cancelled) return;
        throw error;
      }
    });
  await live.turns;
}

export async function rewindCodexLastTurn(
  input: RewindLastTurnInput,
): Promise<RewindLastTurnResult> {
  // An ephemeral helper has no native turn to revert after its process exits.
  if (input.ephemeral && !hasLiveCodexSession(input.sessionId, true)) {
    return { submitted: false };
  }
  let live: Live;
  try {
    live = await ensureLive(input);
  } catch (error) {
    cancelledThreads.delete(input.sessionId);
    throw error;
  }
  if (cancelledThreads.delete(input.sessionId)) return { submitted: false };

  live.onEvent = input.onEvent;
  await live.turns;
  if (live.activeTurnId) {
    throw new Error("Stop the current turn before editing the last message");
  }

  const beforeTurnId = await lastUserTurnId(live, input.providerTurnId);
  await live.rpc.request("thread/revert", {
    threadId: live.threadId,
    beforeTurnId,
  });
  return { submitted: false };
}

async function lastUserTurnId(
  live: Live,
  providerTurnId?: string,
): Promise<string> {
  const exact = providerTurnId?.trim();
  if (exact) return exact;

  const page = await live.rpc.request<{ data?: unknown[] }>(
    "thread/turns/list",
    {
      threadId: live.threadId,
      limit: 100,
      sortDirection: "desc",
      itemsView: "summary",
    },
  );
  const turns = Array.isArray(page.data) ? page.data : [];
  const userTurn = turns.find((candidate) => {
    const turn = asRecord(candidate);
    return (
      Array.isArray(turn?.items) &&
      turn.items.some(
        (item) => stringField(asRecord(item), "type") === "userMessage",
      )
    );
  });
  const latest = asRecord(userTurn);
  const turnId = stringField(latest, "id");
  if (!turnId) throw new Error("Codex did not expose a user turn id to edit");
  return turnId;
}

export async function steerCodexTurn(input: SteerTurnInput): Promise<void> {
  const live = liveByThread.get(input.sessionId);
  if (!live) throw new TurnNotReadyError("No active Codex session");
  const turnId = live.activeTurnId;
  if (!turnId) throw new TurnNotReadyError("No active turn to steer");

  const params = buildTurnSteerParams({
    threadId: live.threadId,
    expectedTurnId: turnId,
    prompt: input.text.trim() || undefined,
    attachments: input.attachments,
  });
  if (
    !params.input ||
    (Array.isArray(params.input) && params.input.length === 0)
  ) {
    return;
  }

  try {
    await live.rpc.request("turn/steer", params);
  } catch (error) {
    if (live.activeTurnId !== turnId)
      throw new TurnNotReadyError(
        "The Codex turn ended before the follow-up arrived",
      );
    throw error;
  }
  live.onEvent({ type: "turn.started", providerTurnId: turnId });
}

export function respondCodexApproval(
  sessionId: string,
  requestId: number,
  decision: ApprovalDecision,
  scope?: ApprovalScope,
): void {
  const live = liveByThread.get(sessionId);
  const pending = live?.approvals.get(requestId);
  if (!pending) return;
  const safeScope =
    decision === "allow" && scope === "session"
      ? scope
      : decision === "allow" &&
          !live?.planning &&
          scope === "server" &&
          pending.serverName
        ? scope
        : undefined;
  pending.resolve({ decision, scope: safeScope });
}

export function respondCodexQuestion(
  sessionId: string,
  requestId: number,
  reply: UserQuestionReply,
): void {
  const live = liveByThread.get(sessionId);
  const pending = live?.questions.get(requestId);
  if (!live || !pending || pending.sending) return;
  if (pending.rpcId !== null || reply.kind === "skipped") {
    pending.resolve(reply);
    return;
  }
  const text = codexAsyncQuestionResponse(pending.event.questions, reply);
  if (!text) {
    pending.resolve({ kind: "skipped" });
    return;
  }
  const turnId = pending.turnId;
  if (!turnId || live.activeTurnId !== turnId) {
    pending.resolve("cancelled");
    return;
  }
  pending.sending = true;
  keepCodexQuestionOpen(sessionId, requestId);
  void live.rpc
    .request(
      "turn/steer",
      buildTurnSteerParams({
        threadId: pending.threadId,
        expectedTurnId: turnId,
        prompt: text,
      }),
    )
    .then(() => {
      if (live.questions.get(requestId) === pending) pending.resolve(reply);
    })
    .catch((error: unknown) => {
      pending.sending = false;
      if (live.questions.get(requestId) !== pending) return;
      live.onEvent({
        type: "status",
        text: `Could not send your answer to Codex: ${error instanceof Error ? error.message : String(error)}`,
      });
    });
}

export function respondCodexForm(
  sessionId: string,
  requestId: number,
  reply: McpFormReply,
): void {
  const pending = liveByThread.get(sessionId)?.forms.get(requestId);
  if (!pending) return;
  if (
    reply.kind === "submit" &&
    !isValidMcpFormContent(pending.event.fields, reply.content)
  ) {
    console.debug("[monocode] codex form rejected invalid reply", {
      requestId,
    });
    return;
  }
  pending.resolve(reply);
}

export function keepCodexQuestionOpen(
  sessionId: string,
  requestId: number,
): void {
  const live = liveByThread.get(sessionId);
  const pending = live?.questions.get(requestId);
  if (!live || !pending || pending.timer === undefined) return;
  clearTimeout(pending.timer);
  pending.timer = undefined;
  live.onEvent({ type: "question.updated", requestId });
}

function clearServerRequests(live: Live): void {
  for (const pending of live.approvals.values()) pending.resolve("cancelled");
  for (const pending of live.questions.values()) {
    clearTimeout(pending.timer);
    pending.resolve("cancelled");
  }
  for (const pending of live.forms.values()) pending.resolve("cancelled");
  live.approvals.clear();
  live.questions.clear();
  live.forms.clear();
  live.visibleQuestionId = null;
  live.visibleFormId = null;
}

function showNextQuestion(live: Live): void {
  if (
    live.visibleQuestionId !== null &&
    live.questions.has(live.visibleQuestionId)
  )
    return;
  const next = live.questions.entries().next().value;
  live.visibleQuestionId = next?.[0] ?? null;
  if (next) {
    const pending = next[1];
    if (!pending.isBlocking) {
      pending.event.autoResolveAt = Date.now() + QUESTION_AUTO_RESOLVE_MS;
      pending.timer = setTimeout(
        () => pending.resolve({ kind: "skipped" }),
        QUESTION_AUTO_RESOLVE_MS,
      );
    }
    live.onEvent(pending.event);
  }
}

function showNextForm(live: Live): void {
  if (live.visibleFormId !== null && live.forms.has(live.visibleFormId)) return;
  const next = live.forms.entries().next().value;
  live.visibleFormId = next?.[0] ?? null;
  if (next) live.onEvent(next[1].event);
}

export async function cancelCodexTurn(sessionId: string): Promise<void> {
  const live = liveByThread.get(sessionId);
  if (!live) {
    cancelledThreads.add(sessionId);
    return;
  }
  live.cancelled = true;
  live.muteUpdates = true;
  clearServerRequests(live);
  const turnId = live.activeTurnId;
  if (turnId) {
    await live.rpc
      .request("turn/interrupt", {
        threadId: live.threadId,
        turnId,
      })
      .catch(() => undefined);
  }
  finishActiveTurn(live, [
    { type: "message.completed" },
    { type: "reasoning.completed" },
  ]);
}

export async function stopCodexSession(sessionId: string): Promise<void> {
  cancelledThreads.delete(sessionId);
  const live = liveByThread.get(sessionId);
  liveByThread.delete(sessionId);
  if (live) {
    live.muteUpdates = true;
    live.turnGeneration += 1;
    clearServerRequests(live);
    live.turnDone?.();
    live.turnDone = null;
    live.turnFailed = null;
    live.rpc.close();
  }
  unwatchChild(sessionId);
  await killChild(sessionId).catch(() => undefined);
}

export async function forgetCodexSession(sessionId: string): Promise<void> {
  resumeByThread.delete(sessionId);
  mcpGrantsByThread.delete(sessionId);
  mcpServerGrantsByThread.delete(sessionId);
  await stopCodexSession(sessionId);
}

export function bindCodexSession(
  threadId: string,
  providerSessionId: string,
  cwd: string,
  providerAccountId?: string,
): void {
  const providerThreadId = providerSessionId.trim();
  if (!threadId || !providerThreadId || !cwd.trim()) return;
  const grants = mcpGrantsByThread.get(threadId);
  const serverGrants = mcpServerGrantsByThread.get(threadId);
  const existingResume = resumeByThread.get(threadId);
  if (
    (grants || serverGrants) &&
    existingResume &&
    (existingResume.threadId !== providerThreadId ||
      existingResume.cwd !== cwd ||
      !sameProviderAccountId(
        existingResume.providerAccountId,
        providerAccountId,
      ))
  ) {
    mcpGrantsByThread.delete(threadId);
    mcpServerGrantsByThread.delete(threadId);
  }
  resumeByThread.set(threadId, {
    threadId: providerThreadId,
    cwd,
    providerAccountId,
  });
}

export async function migrateMonoCodexSession(input: {
  sessionId: string;
  threadId: string;
  cwd: string;
  providerAccountId?: string;
}): Promise<void> {
  const { path } = await resolveCodexBinaryImpl();
  await prepareCodexMonoContext({ ...input, path, migrationOnly: true });
}

/** Ephemeral context exists only while its app-server is alive. */
export function hasLiveCodexSession(
  sessionId: string,
  ephemeral?: boolean,
): boolean {
  const live = liveByThread.get(sessionId);
  return (
    !!live &&
    !live.rpc.isClosed &&
    (ephemeral === undefined || live.ephemeral === ephemeral)
  );
}

/**
 * Fork (L-517): Settings → MCP changed config.toml. Ask every running Codex
 * app-server to read its MCP servers again, so the change applies without a
 * new session. A server that fails keeps its old list until it restarts.
 */
export async function reloadCodexMcpServers(): Promise<{
  reloaded: number;
  failed: number;
}> {
  const running = [...liveByThread.values()].filter(
    (live) => !live.rpc.isClosed,
  );
  const results = await Promise.allSettled(
    running.map((live) => live.rpc.request("config/mcpServer/reload", {})),
  );
  const failed = results.filter((result) => result.status === "rejected").length;
  return { reloaded: results.length - failed, failed };
}

async function ensureLive(input: HarnessSessionInput): Promise<Live> {
  const nativeId = input.nativeResume?.providerSessionId.trim();
  if (input.nativeResume && !nativeId)
    throw new NativeResumeError("The native Codex conversation ID is missing.");
  if (nativeId && input.fork)
    throw new NativeResumeError(
      "A native Codex resume cannot be combined with a fork request.",
    );
  const existing = liveByThread.get(input.sessionId);
  if (
    nativeId &&
    existing &&
    (existing.threadId !== nativeId ||
      existing.cwd !== input.cwd ||
      !sameProviderAccountId(
        existing.providerAccountId,
        input.providerAccountId,
      ))
  )
    throw new NativeResumeError(
      "This running Codex conversation belongs to a different thread, folder or account.",
    );
  const savedResume = resumeByThread.get(input.sessionId);
  if (
    nativeId &&
    savedResume &&
    (savedResume.threadId !== nativeId ||
      savedResume.cwd !== input.cwd ||
      !sameProviderAccountId(
        savedResume.providerAccountId,
        input.providerAccountId,
      ))
  )
    throw new NativeResumeError(
      "The requested Codex conversation does not match its saved provider binding.",
    );
  if (nativeId)
    bindCodexSession(
      input.sessionId,
      nativeId,
      input.cwd,
      input.providerAccountId,
    );
  const controlsAgents = input.controlsAgents === true;
  // An exact native resume must never degrade into a new ephemeral thread.
  const ephemeral = nativeId
    ? false
    : (input.ephemeral ??
      existing?.ephemeral ??
      resumeByThread.get(input.sessionId)?.ephemeral ??
      false);
  const codexStore =
    input.codexStore ??
    existing?.codexStore ??
    resumeByThread.get(input.sessionId)?.codexStore;
  if (
    existing &&
    existing.cwd === input.cwd &&
    sameProviderAccountId(
      existing.providerAccountId,
      input.providerAccountId,
    ) &&
    existing.controlsAgents === controlsAgents &&
    existing.ephemeral === ephemeral &&
    existing.codexStore === codexStore
  ) {
    existing.onEvent = input.onEvent;
    return existing;
  }
  if (existing) {
    // Codex may retain the thread's sandbox network policy across turns.
    // Switch it when this session gains /operator access or loses agent
    // control, so its local CLI socket matches the current policy.
    if (
      existing.cwd !== input.cwd ||
      !sameProviderAccountId(
        existing.providerAccountId,
        input.providerAccountId,
      )
    ) {
      resumeByThread.delete(input.sessionId);
      mcpGrantsByThread.delete(input.sessionId);
      mcpServerGrantsByThread.delete(input.sessionId);
    }
    await stopCodexSession(input.sessionId);
  }

  const resume = resumeByThread.get(input.sessionId);
  const canResume =
    !ephemeral &&
    resume != null &&
    resume.cwd === input.cwd &&
    sameProviderAccountId(resume.providerAccountId, input.providerAccountId);
  if (
    resume &&
    (resume.cwd !== input.cwd ||
      !sameProviderAccountId(resume.providerAccountId, input.providerAccountId))
  ) {
    resumeByThread.delete(input.sessionId);
    mcpGrantsByThread.delete(input.sessionId);
    mcpServerGrantsByThread.delete(input.sessionId);
  }

  const { path } = await resolveCodexBinaryImpl();
  const store =
    codexStore === "mono"
      ? await prepareCodexMonoContext({
          sessionId: input.sessionId,
          path,
          cwd: input.cwd,
          providerAccountId: input.providerAccountId,
          threadId: canResume ? resume?.threadId : undefined,
        })
      : undefined;
  const storeConfig = store?.config;
  const liveRef: { current: Live | null } = { current: null };

  const rpc = new JsonRpcClient(
    input.sessionId,
    {
      onNotification: (method, params) => {
        const live = liveRef.current;
        if (!live || live.muteUpdates) return;
        if (live.notificationQueue) {
          const turnGeneration = live.turnGeneration;
          const queued = live.notificationQueue
            .catch(() => undefined)
            .then(() => {
              if (
                live.muteUpdates ||
                live.cancelled ||
                turnGeneration !== live.turnGeneration
              ) {
                return;
              }
              return handleNotification(live, method, params);
            });
          trackNotificationQueue(
            live,
            queued.catch(() => undefined),
          );
          return;
        }
        const result = handleNotification(live, method, params);
        if (!result) return;
        trackNotificationQueue(
          live,
          result.catch(() => undefined),
        );
      },
      onRequest: (id, method, params) => {
        const live = liveRef.current;
        const turn = live?.turnDone;
        // The external clock can be requested before thread/start or resume
        // returns, so it must not depend on the live session being bound.
        const response =
          method === "currentTime/read"
            ? rpc.respond(id, { currentTimeAt: Math.floor(Date.now() / 1000) })
            : live
              ? handleServerRequest(live, id, method, params)
              : undefined;
        void response?.catch((error: unknown) => {
          if (live?.muteUpdates || (live && live.turnDone !== turn)) return;
          const failure =
            error instanceof Error ? error : new Error(String(error));
          if (live?.turnFailed) {
            live.turnFailed(failure);
          } else {
            (live?.onEvent ?? input.onEvent)({
              type: "session.error",
              message: failure.message,
            });
          }
        });
      },
    },
    { includeJsonrpc: false, label: "codex" },
  );

  watchChild(
    input.sessionId,
    (line) => rpc.pushLine(line),
    (code) => {
      rpc.close(new Error("Codex app-server exited"));
      liveByThread.delete(input.sessionId);
      const live = liveRef.current;
      if (!live?.muteUpdates) {
        (live?.onEvent ?? input.onEvent)({ type: "session.ended", code });
      }
      live?.turnFailed?.(new Error("Codex app-server exited"));
      if (live) {
        clearServerRequests(live);
        live.turnDone = null;
        live.turnFailed = null;
      }
    },
  );

  await spawnChild(
    input.sessionId,
    path,
    ["app-server"],
    input.cwd,
    {
      provider: "codex",
      id: input.providerAccountId ?? "default",
    },
    "codex",
    codexStore,
  );

  try {
    await rpc.request("initialize", {
      clientInfo: {
        name: "monocode",
        title: "MonoCode",
        version: "0.1.0",
      },
      capabilities: {
        // Required by collaborationMode (including Plan); currentTime/read is
        // handled above even while the thread is starting or resuming.
        experimentalApi: true,
      },
    });
    await rpc.notify("initialized", undefined);
    if (store?.hasThread && canResume && resume) {
      await restoreMonoCodexAgentState(
        input.providerAccountId,
        resume.threadId,
      );
    }

    const model = nativeModelId(input.model);
    const serviceTier = input.modelSettings?.serviceTier;
    const effort = input.modelSettings?.reasoningEffort;

    let threadId: string | undefined;
    let didResume = false;

    if (canResume && resume) {
      try {
        const params = buildThreadStartParams({
          cwd: input.cwd,
          runtimeMode: input.runtimeMode,
          controlsAgents: input.controlsAgents,
          model,
          serviceTier,
        });
        const opened = await rpc.request<{ thread?: { id?: string } }>(
          "thread/resume",
          {
            threadId: resume.threadId,
            ...params,
            ...(storeConfig
              ? {
                  config: {
                    ...storeConfig,
                    ...(params.config as Record<string, unknown> | undefined),
                  },
                }
              : {}),
          },
        );
        if (nativeId && opened.thread?.id !== nativeId)
          throw new NativeResumeError(
            "Codex returned a different native conversation.",
          );
        threadId = opened.thread?.id ?? resume.threadId;
        didResume = true;
      } catch (error) {
        if (input.nativeResume)
          throw new NativeResumeError(
            error instanceof Error
              ? error.message
              : "Codex could not resume the original conversation.",
          );
        if (store?.hasThread)
          throw new Error(
            "The saved Mono Codex context could not be resumed. Retry to keep its saved context.",
          );
        if (!isRecoverableThreadResumeError(error)) throw error;
        threadId = undefined;
      }
    }

    if (!canResume && input.fork) {
      try {
        const opened = await rpc.request<{ thread?: { id?: string } }>(
          "thread/fork",
          buildThreadForkParams({
            threadId: input.fork.sourceProviderSessionId,
            lastTurnId: input.fork.forkPoint,
            cwd: input.cwd,
            runtimeMode: input.runtimeMode,
            controlsAgents: input.controlsAgents,
            model,
            serviceTier,
          }),
        );
        threadId = opened.thread?.id?.trim();
        if (!threadId)
          throw new Error("Codex did not return a forked thread id");
      } catch (error) {
        throw new NativeForkError(
          error instanceof Error
            ? error.message
            : "Codex could not open the original conversation.",
        );
      }
    }
    if (!threadId) {
      const params = buildThreadStartParams({
        cwd: input.cwd,
        runtimeMode: input.runtimeMode,
        controlsAgents: input.controlsAgents,
        model,
        serviceTier,
        ...(input.researchOnly
          ? { researchOnly: { mcpServers: await configuredMcpServers(rpc, input.cwd) } }
          : {}),
      });
      const opened = await rpc.request<{ thread?: { id?: string } }>(
        "thread/start",
        {
          ...params,
          ...(storeConfig
            ? {
                config: {
                  ...storeConfig,
                  ...(params.config as Record<string, unknown> | undefined),
                },
              }
            : {}),
          ...(ephemeral ? { ephemeral: true } : {}),
        },
      );
      threadId = opened.thread?.id?.trim();
    }

    if (!threadId) throw new Error("Codex did not return a thread id");

    // Suppress unused warning for effort until first turn applies it.
    void effort;

    const live: Live = {
      sessionId: input.sessionId,
      rpc,
      threadId,
      cwd: input.cwd,
      providerAccountId: input.providerAccountId,
      controlsAgents,
      ephemeral,
      codexStore,
      runtimeMode: input.runtimeMode,
      researchOnly: input.researchOnly === true,
      planning: input.intent === "plan",
      onEvent: input.onEvent,
      approvals: new Map(),
      questions: new Map(),
      visibleQuestionId: null,
      forms: new Map(),
      visibleFormId: null,
      nextApprovalUiId: 1,
      inProgressMcpTools: new Map(),
      cancelled: false,
      muteUpdates: didResume,
      activeTurnId: null,
      turns: Promise.resolve(),
      turnDone: null,
      turnFailed: null,
      turnEndPending: false,
      emittedAssistantByItem: new Map(),
      emittedReasoningByItem: new Map(),
      emittedGeneratedImages: new Set(),
      emittedAsyncQuestions: new Set(),
      turnGeneration: 0,
      notificationQueue: null,
      subagentThreads: new Map(),
      pendingSubagent: new Map(),
      openAgentRows: new Map(),
      rateLimits: new Map(),
      usageLimited: false,
      requestMetrics: { turn: {} },
    };
    liveRef.current = live;
    liveByThread.set(input.sessionId, live);
    resumeByThread.set(input.sessionId, {
      threadId,
      cwd: input.cwd,
      providerAccountId: input.providerAccountId,
      ephemeral,
      codexStore,
    });
    live.onEvent({
      type: "session.providerBound",
      providerSessionId: threadId,
    });
    live.onEvent({ type: "session.started" });
    return live;
  } catch (error) {
    rpc.close(error instanceof Error ? error : new Error(String(error)));
    await stopCodexSession(input.sessionId);
    throw error;
  }
}

/**
 * Fork (L-583): the user's MCP servers, by name, so a research-only thread can
 * switch each off. Throws when Codex can't say: the thread must not start then.
 */
async function configuredMcpServers(
  rpc: JsonRpcClient,
  cwd: string,
): Promise<string[]> {
  const result = await rpc.request<{ config?: unknown }>("config/read", {
    cwd,
    includeLayers: false,
  });
  const config = asRecord(result.config);
  if (!config) throw new Error("Codex did not share its settings.");
  return Object.keys(asRecord(config.mcp_servers) ?? {});
}

async function runTurn(live: Live, input: SendTurnInput): Promise<void> {
  const model = nativeModelId(input.model);
  const effort = input.modelSettings?.reasoningEffort;
  const serviceTier = input.modelSettings?.serviceTier;

  const params = buildTurnStartParams({
    threadId: live.threadId,
    runtimeMode: input.runtimeMode,
    controlsAgents: input.controlsAgents,
    prompt: input.text.trim() || undefined,
    attachments: input.attachments,
    model,
    effort,
    serviceTier,
    intent: input.intent,
    researchOnly: input.researchOnly,
  });

  if (Array.isArray(params.input) && params.input.length === 0) {
    return;
  }

  live.inProgressMcpTools.clear();
  live.threadBaseline = live.lastThreadTotal;
  live.turnUsage = undefined;
  live.emittedAssistantByItem.clear();
  live.emittedReasoningByItem.clear();
  live.emittedGeneratedImages.clear();
  live.emittedAsyncQuestions.clear();
  live.requestMetrics.turn = {};
  live.turnGeneration += 1;

  const turnPromise = new Promise<void>((resolve, reject) => {
    live.turnDone = resolve;
    live.turnFailed = reject;
  });
  settlePendingTurn(live);

  try {
    const response = await live.rpc.request<{ turn?: { id?: string } }>(
      "turn/start",
      params,
    );
    input.onAccepted?.();
    const turnId = response.turn?.id ?? live.activeTurnId;
    // turn/completed can arrive before turn/start returns; don't resurrect a
    // finished turn's id after finishActiveTurn cleared activeTurnId.
    if (turnId && live.turnDone) {
      live.activeTurnId = live.activeTurnId ?? turnId;
      live.onEvent({ type: "turn.started", providerTurnId: turnId });
    }
    settlePendingTurn(live);
    await turnPromise;
  } catch (error) {
    if (live.cancelled) return;
    live.onEvent({
      type: "session.error",
      message: error instanceof Error ? error.message : String(error),
    });
    throw error;
  } finally {
    live.turnDone = null;
    live.turnFailed = null;
  }
}

async function runCompaction(live: Live): Promise<void> {
  live.emittedAssistantByItem.clear();
  live.emittedReasoningByItem.clear();
  live.emittedGeneratedImages.clear();
  live.requestMetrics.turn = {};
  const turnPromise = new Promise<void>((resolve, reject) => {
    live.turnDone = resolve;
    live.turnFailed = reject;
  });
  settlePendingTurn(live);

  try {
    await live.rpc.request("thread/compact/start", {
      threadId: live.threadId,
    });
    settlePendingTurn(live);
    await turnPromise;
  } finally {
    live.turnDone = null;
    live.turnFailed = null;
  }
}

function handleNotification(
  live: Live,
  method: string,
  params: unknown,
): void | Promise<void> {
  if (live.muteUpdates || live.cancelled) return;
  const rec = asRecord(params);
  if (method === "serverRequest/resolved") {
    for (const pending of live.approvals.values()) {
      if (
        pending.rpcId === rec?.requestId &&
        pending.threadId === rec?.threadId
      )
        pending.resolve("cancelled");
    }
    for (const pending of live.questions.values()) {
      if (
        pending.rpcId === rec?.requestId &&
        pending.threadId === rec?.threadId
      )
        pending.resolve("cancelled");
    }
    for (const pending of live.forms.values()) {
      if (
        pending.rpcId === rec?.requestId &&
        pending.threadId === rec?.threadId
      )
        pending.resolve("cancelled");
    }
    return;
  }
  // Child threads share this connection. Their lifecycle must not touch the
  // parent's turn or clear its approvals, but what they do is the inside of a
  // subagent — mirror it onto the row that spawned them.
  const threadId =
    stringField(rec, "threadId") ??
    (method === "thread/started"
      ? stringField(asRecord(rec?.thread), "id")
      : undefined);
  if (threadId && threadId !== live.threadId) {
    return handleSubagentNotification(live, threadId, method, params);
  }
  if (method === "thread/tokenUsage/updated") {
    const rawUsage = asRecord(rec?.tokenUsage);
    const total = asRecord(rawUsage?.total);
    if (total) live.onEvent({ type: "diagnostic.measurement", measurement: codexDiagnosticUsage(total, live.threadId, "session-cumulative") });
  }
  if (method === "item/completed") {
    const item = asRecord(rec?.item);
    const identity = stringField(item, "id");
    if (identity && stringField(item, "type") === "agentMessage") live.onEvent({ type: "diagnostic.lifecycle", operation: "response", identity, state: "completed" });
  }
  if (method === "item/started" || method === "item/completed") {
    const item = asRecord(rec?.item);
    const itemId = stringField(item, "id");
    if (stringField(item, "type") === "mcpToolCall" && itemId) {
      if (method === "item/started") {
        const server = stringField(item, "server");
        const tool = stringField(item, "tool");
        if (tool) live.onEvent({ type: "diagnostic.tool", callId: itemId, name: tool });
        if (server && tool)
          live.inProgressMcpTools.set(itemId, { server, tool });
      } else {
        live.inProgressMcpTools.delete(itemId);
      }
    }
  }
  // A Codex turn is a sequence of items. Completing an agentMessage does not
  // mean the turn is over — more tools and messages can still arrive. Only
  // turn/completed (and turn/aborted) settle sendCodexTurn, which is what the
  // UI uses for busy / stop / "Working for".
  const mapped = mapCodexNotification(method, params);
  if (mapped.diagnostic) {
    console.debug(
      `[monocode] codex ${live.threadId} ${method}`,
      mapped.diagnostic,
    );
  }
  // Codex describes one spawned agent through more than one item type. The
  // first row to name a child thread owns it; a later item for the same thread
  // would otherwise stand up a second agent that never does anything.
  const duplicate = bindSubagentThreads(live, method, rec);
  const snapshot = method === "item/completed";
  const itemId = snapshot
    ? stringField(asRecord(rec?.item), "id")
    : stringField(rec, "itemId");
  let pending: Promise<void> | undefined;
  for (const event of mapped.events) {
    if (duplicate && duplicateAgentRow(event)) continue;
    if (event.type === "image.generated") {
      if (live.emittedGeneratedImages.has(event.itemId)) continue;
      live.emittedGeneratedImages.add(event.itemId);
      if ("data" in event) {
        const save = () => materializeGeneratedImage(live, event);
        pending = pending ? pending.then(save) : save();
        continue;
      }
      live.onEvent(event);
      continue;
    }
    trackAgentRow(live, event);
    if (event.type === "message.delta") {
      publishCodexText(live, "assistant", event.text, snapshot, itemId);
      continue;
    }
    if (event.type === "reasoning.delta") {
      publishCodexText(live, "reasoning", event.text, snapshot, itemId);
      continue;
    }
    live.onEvent(event);
  }
  // A resumed thread can replay an earlier turn's reading; count only this turn's.
  const usageTurnId = stringField(rec, "turnId");
  if (
    method === "thread/tokenUsage/updated" &&
    (!usageTurnId || usageTurnId === live.activeTurnId)
  ) {
    const metrics = addCodexTurnUsage(live.requestMetrics, params);
    if (metrics) live.onEvent({ type: "turn.metrics", ...metrics });
  }
  if (method === "item/completed") showCodexAsyncQuestion(live, rec);
  // Metadata and steps can arrive before the spawn. Create its row first.
  let replay: Promise<void> | undefined;
  for (const childId of codexSubagentThreadIds(asRecord(rec?.item) ?? {})) {
    const owner = live.subagentThreads.get(childId);
    if (!owner) continue;
    const backlog = live.pendingSubagent.get(childId);
    live.pendingSubagent.delete(childId);
    for (const pendingStep of backlog ?? []) {
      const emit = () =>
        emitSubagentSteps(live, owner, pendingStep.method, pendingStep.params);
      if (replay) {
        replay = replay.then(emit);
      } else {
        const result = emit();
        if (result) replay = result;
      }
    }
  }
  const finish = () => {
    if (mapped.tokenUsage?.total) {
      const total = mapped.tokenUsage.total;
      const last = mapped.tokenUsage.last;
      if (live.threadBaseline === undefined) {
        if (last && total.totalTokens >= last.totalTokens) {
          live.threadBaseline = subtractCodexUsage(total, last);
        } else {
          live.threadBaseline = emptyCodexUsage();
        }
      } else if (total.totalTokens < live.threadBaseline.totalTokens) {
        // Counter reset (e.g. compaction reset or thread reconnected)
        live.threadBaseline = emptyCodexUsage();
      }
      const turnUsage = diffCodexUsage(total, live.threadBaseline);
      live.turnUsage = turnUsage;
      live.lastThreadTotal = total;
      const sessionUsage = codexUsageToProcessed(total);
      live.onEvent({
        type: "usage",
        turn: turnUsage,
        session: sessionUsage,
      });
    }
    settleSubagentRows(live, rec);
    if (mapped.rateLimits) noteRateLimits(live, mapped.rateLimits);
    if (mapped.usageLimited) live.usageLimited = true;
    if (mapped.activeTurnId !== undefined) {
      live.activeTurnId = mapped.activeTurnId;
    }
    if (mapped.turnCompleted) {
      // Report the limit before the turn settles so queued follow-ups hold.
      if (live.usageLimited && !live.cancelled) {
        const resetsAt = usageLimitResetAt(live);
        live.onEvent({
          type: "usage.limited",
          ...(resetsAt != null ? { resetsAt } : {}),
        });
      }
      live.usageLimited = false;
      finishActiveTurn(live);
    }
  };
  const afterImages = () => {
    if (live.muteUpdates || live.cancelled) return;
    if (replay) return replay.then(finish);
    finish();
  };
  if (pending) return pending.then(afterImages);
  return afterImages();
}

function showCodexAsyncQuestion(
  live: Live,
  rec: Record<string, unknown> | null,
): void {
  const item = asRecord(rec?.item);
  const itemId = stringField(item, "id");
  const turnId = stringField(rec, "turnId") ?? live.activeTurnId;
  if (
    !itemId ||
    !turnId ||
    turnId !== live.activeTurnId ||
    live.emittedAsyncQuestions.has(itemId)
  )
    return;
  let questions;
  try {
    questions = codexAsyncQuestions(item);
  } catch (error) {
    live.onEvent({
      type: "status",
      text: error instanceof Error ? error.message : String(error),
    });
    return;
  }
  if (!questions.length) return;
  live.emittedAsyncQuestions.add(itemId);
  const uiId = live.nextApprovalUiId++;
  const event: Extract<HarnessEvent, { type: "question.asked" }> = {
    type: "question.asked",
    requestId: uiId,
    title: questionPromptTitle(questions),
    questions,
    callId: itemId,
  };
  const outcome = new Promise<UserQuestionReply | "cancelled">((resolve) => {
    live.questions.set(uiId, {
      rpcId: null,
      threadId: live.threadId,
      turnId,
      event,
      isBlocking: false,
      resolve,
    });
  }).finally(() => {
    clearTimeout(live.questions.get(uiId)?.timer);
    live.questions.delete(uiId);
  });
  showNextQuestion(live);
  void outcome.then((reply) => {
    live.onEvent({
      type: "question.resolved",
      requestId: uiId,
      decision:
        reply === "cancelled"
          ? "cancelled"
          : reply.kind === "answered"
            ? "answered"
            : "skipped",
    });
    showNextQuestion(live);
  });
}

async function materializeGeneratedImage(
  live: Live,
  event: Extract<HarnessEvent, { type: "image.generated"; data: string }>,
): Promise<void> {
  const turnGeneration = live.turnGeneration;
  try {
    const asset = await saveGeneratedImage({
      data: event.data,
      name: event.name,
    });
    if (
      live.cancelled ||
      live.muteUpdates ||
      turnGeneration !== live.turnGeneration
    ) {
      void deleteGeneratedImages([asset.path]).catch(() => undefined);
      return;
    }
    live.onEvent({
      type: "image.generated",
      itemId: event.itemId,
      path: asset.path,
      name: event.name,
      mimeType: asset.mimeType,
      size: asset.size,
      ...(event.alt ? { alt: event.alt } : {}),
    });
  } catch (cause) {
    if (
      live.cancelled ||
      live.muteUpdates ||
      turnGeneration !== live.turnGeneration
    ) {
      return;
    }
    live.onEvent({
      type: "session.error",
      message: `Could not save generated image: ${
        cause instanceof Error ? cause.message : String(cause)
      }`,
    });
  }
}

/** Rate-limit updates are sparse: a missing window keeps its last reading. */
function noteRateLimits(live: Live, update: Record<string, unknown>): void {
  const id = stringField(update, "limitId") ?? "";
  const current = live.rateLimits.get(id) ?? {};
  live.rateLimits.set(id, {
    primary: update.primary ?? current.primary,
    secondary: update.secondary ?? current.secondary,
  });
}

function usageLimitResetAt(live: Live): number | null {
  let latest: number | null = null;
  for (const windows of live.rateLimits.values()) {
    const resetsAt = exhaustedWindowResetAt(parseCodexRateLimits(windows));
    if (resetsAt != null) latest = Math.max(latest ?? 0, resetsAt);
  }
  return latest;
}

/**
 * How many notifications a not-yet-identified child thread may bank. Codex can
 * stream a subagent's first calls before the spawn item reports which thread it
 * created, and those calls are the most interesting ones — but an unrecognised
 * thread must not be able to grow this without bound.
 */
const MAX_PENDING_SUBAGENT = 64;

/**
 * Learns which agent row a child thread belongs to.
 * Returns true when every thread this item names already belongs to another
 * row, which makes the item a second description of an agent we already show.
 */
function bindSubagentThreads(
  live: Live,
  method: string,
  rec: Record<string, unknown> | null,
): boolean {
  if (method !== "item/started" && method !== "item/completed") return false;
  const item = asRecord(rec?.item);
  if (!item) return false;
  const itemType = stringField(item, "type") ?? "";
  if (itemType !== "subAgentActivity" && itemType !== "collabAgentToolCall") {
    return false;
  }
  const callId = stringField(item, "id");
  if (!callId) return false;
  const children = codexSubagentThreadIds(item).filter(
    (childId) => childId !== live.threadId,
  );
  let claimed = 0;
  for (const childId of children) {
    const owner = live.subagentThreads.get(childId);
    if (owner) {
      const model = stringField(item, "model");
      if (model && item.tool === "spawnAgent")
        live.onEvent({
          type: "tool.updated",
          callId: owner,
          kind: "agent",
          agentModel: model,
        });
      if (owner !== callId) claimed += 1;
      continue;
    }
    live.subagentThreads.set(childId, callId);
  }
  return children.length > 0 && claimed === children.length;
}

/**
 * An agent row for a child thread another row already owns. A failure still
 * gets its row — the reason a run died is the one thing worth a line of its
 * own — but a duplicate "running" or "done" is just noise.
 */
function duplicateAgentRow(event: HarnessEvent): boolean {
  if (event.type !== "tool.started" && event.type !== "tool.updated") {
    return false;
  }
  return event.kind === "agent" && event.status !== "failed";
}

/**
 * A child thread's notification. Until the spawn item says which row the thread
 * belongs to, keep it: dropping it loses the opening moves of the run.
 */
function handleSubagentNotification(
  live: Live,
  threadId: string,
  method: string,
  params: unknown,
): void | Promise<void> {
  const callId = live.subagentThreads.get(threadId);
  if (callId) {
    return emitSubagentSteps(live, callId, method, params);
  }
  if (!live.activeTurnId) return;
  if (
    method !== "item/started" &&
    method !== "item/completed" &&
    method !== "thread/started"
  )
    return;
  const backlog = live.pendingSubagent.get(threadId) ?? [];
  if (backlog.length >= MAX_PENDING_SUBAGENT) return;
  backlog.push({ method, params });
  live.pendingSubagent.set(threadId, backlog);
}

function emitSubagentSteps(
  live: Live,
  callId: string,
  method: string,
  params: unknown,
): void | Promise<void> {
  const image = mapCodexNotification(method, params).events.find(
    (event): event is Extract<HarnessEvent, { type: "image.generated" }> =>
      event.type === "image.generated",
  );
  if (image) {
    if (live.emittedGeneratedImages.has(image.itemId)) return;
    live.emittedGeneratedImages.add(image.itemId);
    if ("data" in image) return materializeGeneratedImage(live, image);
    live.onEvent(image);
    return;
  }
  for (const event of mapCodexSubagentSteps(callId, method, params)) {
    live.onEvent(event);
  }
}

/** Remembers an agent row while it runs, so the turn can close it out. */
function trackAgentRow(live: Live, event: HarnessEvent): void {
  if (event.type !== "tool.started" && event.type !== "tool.updated") return;
  if (event.kind !== "agent") return;
  if (event.status === "in_progress" || event.status === "pending") {
    live.openAgentRows.set(event.callId, event.title ?? "Subagent");
    return;
  }
  live.openAgentRows.delete(event.callId);
}

/**
 * Settles spawned agents from the per-agent state a collab item reports. The
 * spawn call returns immediately; this is the first word on whether the agent
 * it started actually finished.
 */
function settleSubagentRows(
  live: Live,
  rec: Record<string, unknown> | null,
): void {
  const item = asRecord(rec?.item);
  if (!item) return;
  for (const state of codexSubagentStates(item)) {
    const callId = live.subagentThreads.get(state.threadId);
    const title = callId ? live.openAgentRows.get(callId) : undefined;
    if (!callId || !title) continue;
    live.openAgentRows.delete(callId);
    live.onEvent({
      type: "tool.updated",
      callId,
      title,
      kind: "agent",
      status: state.status,
      ...(state.message ? { detail: state.message } : {}),
    });
  }
}

/**
 * A turn cannot end with an agent still working. Codex does not always report
 * a closing state for every child, and a row left running would hop forever.
 */
function closeOpenAgentRows(live: Live): void {
  for (const [callId, title] of live.openAgentRows) {
    live.onEvent({
      type: "tool.updated",
      callId,
      title,
      kind: "agent",
      status: "completed",
    });
  }
  live.openAgentRows.clear();
}

function publishCodexText(
  live: Live,
  role: "assistant" | "reasoning",
  text: string,
  snapshot: boolean,
  itemId: string | undefined,
): void {
  const emitted =
    role === "assistant"
      ? live.emittedAssistantByItem
      : live.emittedReasoningByItem;
  // Keep id-less notifications compatible without mixing them into known items.
  const key = itemId ?? "";
  const already = emitted.get(key) ?? "";
  const emit = snapshot ? snapshotRemainder(already, text) : text;
  if (!emit) return;
  // These are deltas (or a snapshot's missing suffix), so repeated tokens count.
  // Retain completed items until the turn ends to ignore repeated completions.
  emitted.set(key, already + emit);
  if (role === "assistant") {
    live.onEvent({ type: "message.delta", text: emit });
    return;
  }
  live.onEvent({ type: "reasoning.delta", text: emit });
}

function finishActiveTurn(live: Live, extraEvents: HarnessEvent[] = []): void {
  clearServerRequests(live);
  closeOpenAgentRows(live);
  live.turnEndPending = false;
  live.turnGeneration += 1;
  live.activeTurnId = null;
  live.inProgressMcpTools.clear();
  live.emittedAssistantByItem.clear();
  live.emittedReasoningByItem.clear();
  live.emittedGeneratedImages.clear();
  live.emittedAsyncQuestions.clear();
  live.subagentThreads.clear();
  live.pendingSubagent.clear();
  for (const event of extraEvents) {
    live.onEvent(event);
  }
  const done = live.turnDone;
  const failed = live.turnFailed;
  live.turnDone = null;
  live.turnFailed = null;
  if (done) {
    done();
    return;
  }
  if (!failed) {
    live.turnEndPending = true;
  }
}

function settlePendingTurn(live: Live): void {
  if (!live.turnEndPending || !live.turnDone) return;
  finishActiveTurn(live);
}

async function handleServerRequest(
  live: Live,
  id: JsonRpcId,
  method: string,
  params: unknown,
): Promise<void> {
  const threadId = stringField(asRecord(params), "threadId") ?? live.threadId;
  if (method === "item/tool/requestUserInput") {
    if (live.researchOnly || live.cancelled || live.muteUpdates) {
      await live.rpc.respond(id, { answers: {} });
      return;
    }
    let questions;
    try {
      questions = codexQuestions(params);
    } catch (error) {
      live.onEvent({
        type: "status",
        text: error instanceof Error ? error.message : String(error),
      });
      await live.rpc.respond(id, { answers: {} });
      return;
    }
    const uiId = live.nextApprovalUiId++;
    const event: Extract<HarnessEvent, { type: "question.asked" }> = {
      type: "question.asked",
      requestId: uiId,
      title: questionPromptTitle(questions),
      questions,
      callId: stringField(asRecord(params), "itemId"),
    };
    const outcome = new Promise<UserQuestionReply | "cancelled">((resolve) => {
      live.questions.set(uiId, {
        rpcId: id,
        threadId,
        event,
        resolve,
        // Older servers omit this field and must keep their blocking behavior.
        isBlocking: asRecord(params)?.isBlocking !== false,
      });
    }).finally(() => {
      clearTimeout(live.questions.get(uiId)?.timer);
      live.questions.delete(uiId);
    });
    showNextQuestion(live);
    const reply = await outcome;
    live.onEvent({
      type: "question.resolved",
      requestId: uiId,
      decision:
        reply === "cancelled"
          ? "cancelled"
          : reply.kind === "answered"
            ? "answered"
            : "skipped",
    });
    showNextQuestion(live);
    if (reply !== "cancelled")
      await live.rpc.respond(id, codexQuestionResponse(questions, reply));
    return;
  }

  if (method === "mcpServer/elicitation/request") {
    if (live.researchOnly || live.cancelled || live.muteUpdates) {
      await live.rpc.respond(id, {
        action: "cancel",
        content: null,
        _meta: null,
      });
      return;
    }
    const confirmation = codexMcpConfirmation(
      params,
      threadId === live.threadId ? [...live.inProgressMcpTools.values()] : [],
    );
    if (confirmation) {
      logCodexElicitation(params);
      if (
        !live.planning &&
        live.runtimeMode === "full-access" &&
        isCodexComputerUseAccessConfirmation(params)
      ) {
        await live.rpc.respond(id, {
          action: "accept",
          content: confirmation.content,
          _meta: null,
        });
        return;
      }
      const grantKey = confirmation.mcpToolGrant?.key;
      const serverName = confirmation.mcpToolGrant?.serverName;
      if (
        !live.planning &&
        grantKey &&
        mcpGrantsByThread.get(live.sessionId)?.has(grantKey)
      ) {
        await live.rpc.respond(id, {
          action: "accept",
          content: confirmation.content,
          _meta: { persist: "session" },
        });
        return;
      }
      if (
        !live.planning &&
        serverName &&
        mcpServerGrantsByThread.get(live.sessionId)?.has(serverName)
      ) {
        await live.rpc.respond(id, {
          action: "accept",
          content: confirmation.content,
          _meta: { persist: "session" },
        });
        return;
      }
      const uiId = live.nextApprovalUiId++;
      const pending = waitApproval(
        live,
        uiId,
        id,
        "permissions",
        threadId,
        grantKey,
        serverName,
      );
      // Other MCP consent must carry the user's decision, including in Full Access.
      live.onEvent({
        type: "approval.requested",
        requestId: uiId,
        kind: "other",
        title: confirmation.title,
        ...(confirmation.mcpToolGrant
          ? {
              sessionScope: {
                hint: "Stop asking for this tool until the chat closes.",
              },
            }
          : {}),
        ...(!live.planning && confirmation.mcpToolGrant
          ? {
              serverScope: {
                serverName: confirmation.mcpToolGrant.serverName,
                hint: `Allow all tools from ${confirmation.mcpToolGrant.serverName} until the chat closes.`,
              },
            }
          : {}),
      });
      const outcome = await pending;
      const decision = outcome === "cancelled" ? "cancelled" : outcome.decision;
      const scope = outcome === "cancelled" ? undefined : outcome.scope;
      live.onEvent({
        type: "approval.resolved",
        requestId: uiId,
        decision,
        ...(scope ? { scope } : {}),
      });
      if (outcome === "cancelled") return;
      const sessionGrant =
        decision === "allow" && scope === "session" && grantKey !== undefined;
      const serverGrant =
        decision === "allow" &&
        scope === "server" &&
        !live.planning &&
        serverName !== undefined;
      await live.rpc.respond(id, {
        action: decision === "allow" ? "accept" : "decline",
        content: decision === "allow" ? confirmation.content : null,
        _meta: sessionGrant || serverGrant ? { persist: "session" } : null,
      });
      if (
        sessionGrant &&
        liveByThread.get(live.sessionId) === live &&
        !live.cancelled
      ) {
        const grants =
          mcpGrantsByThread.get(live.sessionId) ?? new Set<string>();
        grants.add(grantKey);
        mcpGrantsByThread.set(live.sessionId, grants);
      }
      if (
        serverGrant &&
        liveByThread.get(live.sessionId) === live &&
        !live.cancelled &&
        !live.planning
      ) {
        const grants =
          mcpServerGrantsByThread.get(live.sessionId) ?? new Set<string>();
        grants.add(serverName);
        mcpServerGrantsByThread.set(live.sessionId, grants);
      }
      return;
    }

    const parsed = codexMcpForm(params);
    if (!parsed.ok) {
      live.onEvent({
        type: "status",
        text: unsupportedMcpFormMessage(parsed.serverName, parsed.reason),
      });
      await live.rpc.respond(id, {
        action: "cancel",
        content: null,
        _meta: null,
      });
      return;
    }

    const uiId = live.nextApprovalUiId++;
    const event: Extract<HarnessEvent, { type: "form.requested" }> = {
      type: "form.requested",
      requestId: uiId,
      serverName: parsed.serverName,
      message: parsed.message,
      fields: parsed.fields,
    };
    const outcome = new Promise<McpFormReply | "cancelled">((resolve) => {
      live.forms.set(uiId, { rpcId: id, threadId, event, resolve });
    });
    showNextForm(live);
    try {
      const reply = await outcome;
      live.onEvent({
        type: "form.resolved",
        requestId: uiId,
        decision:
          reply === "cancelled"
            ? "cancelled"
            : reply.kind === "submit"
              ? "submitted"
              : "declined",
      });
      if (reply === "cancelled") return;
      if (reply.kind === "submit") {
        const count = Object.keys(reply.content).length;
        live.onEvent({
          type: "status",
          text: `${parsed.serverName}: form submitted (${count} ${count === 1 ? "field" : "fields"}).`,
        });
        await live.rpc.respond(id, {
          action: "accept",
          content: reply.content,
          _meta: null,
        });
      } else {
        live.onEvent({
          type: "status",
          text: `${parsed.serverName}: form declined.`,
        });
        await live.rpc.respond(id, {
          action: "decline",
          content: null,
          _meta: null,
        });
      }
    } finally {
      live.forms.delete(uiId);
      if (live.visibleFormId === uiId) live.visibleFormId = null;
      showNextForm(live);
    }
    return;
  }

  const uiId = live.nextApprovalUiId++;
  const mapped = mapApprovalRequest(method, params, uiId);
  if (!mapped) {
    // An empty success or invented denial hides protocol incompatibility.
    live.onEvent({
      type: "status",
      text: `Unsupported Codex request: ${method}`,
    });
    await live.rpc.respondError(id, {
      code: -32601,
      message: `Unsupported method: ${method}`,
    });
    return;
  }

  if (
    live.researchOnly ||
    live.planning ||
    live.cancelled ||
    live.muteUpdates
  ) {
    // Plan turns run in a non-escalating read-only sandbox. If an older
    // app-server still asks for broader access, deny it silently instead of
    // leaking a Supervised approval prompt into the user's selected mode.
    if (method === "item/permissions/requestApproval") {
      await live.rpc.respond(id, { permissions: {} }).catch(() => undefined);
    } else {
      await live.rpc
        .respond(id, {
          decision: toCodexApprovalDecision("deny", mapped.kind),
        })
        .catch(() => undefined);
    }
    return;
  }

  if (method === "item/permissions/requestApproval") {
    // Auto-deny extra permission grants in supervised; allow in full-access.
    if (live.runtimeMode === "full-access") {
      const rec = asRecord(params);
      const permissions = rec?.permissions ?? {};
      await live.rpc.respond(id, {
        scope: "session",
        permissions,
      });
      return;
    }
    if (live.runtimeMode === "supervised") {
      const pending = waitApproval(live, uiId, id, mapped.kind, threadId);
      live.onEvent(mapped.event);
      const outcome = await pending;
      const decision = outcome === "cancelled" ? "cancelled" : outcome.decision;
      live.onEvent({
        type: "approval.resolved",
        requestId: uiId,
        decision,
        ...(outcome !== "cancelled" && outcome.scope
          ? { scope: outcome.scope }
          : {}),
      });
      if (outcome === "cancelled") return;
      if (decision === "allow") {
        const rec = asRecord(params);
        await live.rpc.respond(id, {
          scope: outcome.scope === "session" ? "session" : "turn",
          permissions: rec?.permissions ?? {},
        });
      } else {
        await live.rpc.respond(id, { permissions: {} });
      }
      return;
    }
    // auto / auto-accept: grant requested permissions for the turn.
    const rec = asRecord(params);
    await live.rpc.respond(id, {
      scope: "turn",
      permissions: rec?.permissions ?? {},
    });
    return;
  }

  const auto = autoApproval(live.runtimeMode, mapped.kind);
  if (auto) {
    await live.rpc.respond(id, {
      decision: toCodexApprovalDecision(auto, mapped.kind),
    });
    return;
  }

  const pending = waitApproval(live, uiId, id, mapped.kind, threadId);
  live.onEvent(mapped.event);
  const outcome = await pending;
  const decision = outcome === "cancelled" ? "cancelled" : outcome.decision;
  live.onEvent({
    type: "approval.resolved",
    requestId: uiId,
    decision,
    ...(outcome !== "cancelled" && outcome.scope
      ? { scope: outcome.scope }
      : {}),
  });
  if (outcome === "cancelled") return;
  await live.rpc.respond(id, {
    decision: toCodexApprovalDecision(
      outcome.decision,
      mapped.kind,
      outcome.scope,
    ),
  });
}

function waitApproval(
  live: Live,
  uiId: number,
  rpcId: JsonRpcId,
  kind: CodexApprovalKind,
  threadId: string,
  grantKey?: string,
  serverName?: string,
): Promise<ApprovalOutcome> {
  return new Promise<ApprovalOutcome>((resolve) => {
    live.approvals.set(uiId, {
      rpcId,
      threadId,
      kind,
      grantKey,
      serverName,
      resolve,
    });
  }).finally(() => {
    live.approvals.delete(uiId);
  });
}

function logCodexElicitation(params: unknown): void {
  const rec = asRecord(params);
  const meta = asRecord(rec?._meta);
  const schema = asRecord(rec?.requestedSchema);
  const rawProperties = schema?.properties;
  const properties = asRecord(rawProperties);
  const approvalKindKey = codexMcpApprovalKindKeys().find((key) =>
    Object.prototype.hasOwnProperty.call(meta ?? {}, key),
  );
  const approvalKind =
    approvalKindKey === undefined
      ? "absent"
      : meta?.[approvalKindKey] === "mcp_tool_call"
        ? "mcp_tool_call"
        : "other";
  const persist = meta?.persist;
  const safePersist = Array.isArray(persist)
    ? persist.map(safeCodexPersistValue)
    : safeCodexPersistValue(persist);
  const metaKeys = meta
    ? Object.keys(meta)
        .sort()
        .slice(0, 20)
        .map((key) => `${key.slice(0, 64)}:${jsonType(meta[key])}`)
    : [];

  console.debug("[monocode] codex elicitation", {
    method: "mcpServer/elicitation/request",
    serverName:
      typeof rec?.serverName === "string" ? rec.serverName : undefined,
    metaKeys,
    approvalKind,
    persist: safePersist,
    hasSchemaProperties:
      properties !== null
        ? Object.keys(properties).length > 0
        : rawProperties !== undefined && rawProperties !== null,
  });
}

function unsupportedMcpFormMessage(
  serverName: string,
  reason: McpFormUnsupportedReason,
): string {
  switch (reason) {
    case "url":
      return `${serverName} asked for a browser sign-in. MonoCode can't show that here, so the request was cancelled. Complete it in the server's own interface.`;
    case "secret":
      return `${serverName} asked for a password or secret. MonoCode doesn't collect secrets in forms, so the request was cancelled. Enter it in the server's own interface.`;
    case "field-type":
      return `${serverName} sent a form with a field type MonoCode can't show yet, so the request was cancelled. Complete it in the server's own interface.`;
    case "too-many":
      return `${serverName} sent a form with more than 20 fields, so the request was cancelled. Complete it in the server's own interface.`;
    case "shape":
      return `${serverName} sent a form MonoCode couldn't read, so the request was cancelled. Complete it in the server's own interface.`;
  }
}

function isValidMcpFormContent(
  fields: McpFormField[],
  content: Record<string, McpFormValue>,
): boolean {
  const fieldKeys = new Set(fields.map((field) => field.key));
  if (Object.keys(content).some((key) => !fieldKeys.has(key))) return false;

  const draft: McpFormDraft = {};
  for (const field of fields) {
    const hasValue = Object.prototype.hasOwnProperty.call(content, field.key);
    const value = content[field.key];
    if (!hasValue) {
      if (field.kind === "boolean") return false;
      continue;
    }
    switch (field.kind) {
      case "text":
      case "choice":
        if (typeof value !== "string") return false;
        draft[field.key] = value;
        break;
      case "number":
        if (typeof value !== "number" || !Number.isFinite(value)) return false;
        draft[field.key] = String(value);
        break;
      case "boolean":
        if (typeof value !== "boolean") return false;
        draft[field.key] = value;
        break;
      case "multi":
        if (!isStringValueArray(value)) return false;
        draft[field.key] = value;
        break;
    }
  }

  const validated = validateMcpForm(fields, draft);
  if (!validated.ok) return false;
  const submittedKeys = Object.keys(content).sort();
  const validatedKeys = Object.keys(validated.content).sort();
  return (
    submittedKeys.length === validatedKeys.length &&
    submittedKeys.every((key, index) => key === validatedKeys[index]) &&
    validatedKeys.every(
      (key) =>
        JSON.stringify(content[key]) === JSON.stringify(validated.content[key]),
    )
  );
}

function isStringValueArray(value: McpFormValue): value is string[] {
  return (
    Array.isArray(value) &&
    value.every((entry: unknown) => typeof entry === "string")
  );
}

function safeCodexPersistValue(value: unknown): "session" | "always" | "other" {
  return value === "session" || value === "always" ? value : "other";
}

function jsonType(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

function autoApproval(
  runtimeMode: RuntimeMode,
  kind: CodexApprovalKind,
): ApprovalDecision | null {
  if (runtimeMode === "supervised") return null;
  if (runtimeMode === "full-access") return "allow";
  if (runtimeMode === "auto") {
    // auto_review is set on the server; still prompt if Codex asks.
    return null;
  }
  // auto-accept-edits: auto file changes, ask for commands.
  if (kind === "file-change") return "allow";
  return null;
}

/** Exported for tests. */
export function __codexTestReset(): void {
  liveByThread.clear();
  resumeByThread.clear();
  mcpGrantsByThread.clear();
  mcpServerGrantsByThread.clear();
  cancelledThreads.clear();
}

export function __codexTestResumeMap(): Map<string, Resume> {
  return resumeByThread;
}

function codexDiagnosticUsage(raw: Record<string, unknown>, identity: string, scope: UsageScope): UsageMeasurement {
  const input = finiteCount(raw.inputTokens);
  const cacheRead = finiteCount(raw.cachedInputTokens);
  return { identity, scope, input, cacheRead, output: finiteCount(raw.outputTokens), cacheWrite: finiteCount(raw.cacheWriteInputTokens),
    reasoning: finiteCount(raw.reasoningOutputTokens),
    ...(input !== undefined && cacheRead !== undefined && cacheRead <= input ? { uncachedInput: input - cacheRead } : {}) };
}
