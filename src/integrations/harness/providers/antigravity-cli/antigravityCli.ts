import { modelsFor, nativeModelId } from "../../../../features/sessions/model/models";
import type { RuntimeMode } from "../../../../features/sessions/model/session";
import type {
  UserQuestion,
  UserQuestionReply,
} from "../../../../features/sessions/model/userQuestion";
import { AcpSubagents } from "../../core/acpSubagents";
import {
  execChild,
  killChild,
  probeHarnessBinary,
  readAntigravityCliAgents,
  spawnChild,
  unwatchChild,
  watchChild,
} from "../../core/child";
import { JsonRpcClient, type JsonRpcId } from "../../core/jsonRpc";
import type { NativeCommand } from "../../core/nativeCommands";
import type {
  ApprovalDecision,
  CompactContextInput,
  HarnessEvent,
  HarnessSessionInput,
  SendTurnInput,
} from "../../core/types";
import { NativeForkError } from "../../core/types";
import {
  asRecord,
  permissionOptionId,
  permissionRequestFromAcp,
  readConfigOptions,
  sessionIdFromResult,
  type SessionConfigOption,
} from "../antigravity/antigravityProtocol";
import {
  CLI_HELP,
  acpCommandsFromUpdate,
  acpModeId,
  acpPromptBlocks,
  acpSessionMissing,
  acpSpawnArgs,
  acpStartupError,
  acpTurnError,
  acpTurnUsage,
  antigravityAcpEvents,
  cliAgentName,
  cliModelSlug,
  isAcpQuestion,
  nativeConversationId,
  questionFromPermission,
  reportArgs,
  type AcpModeId,
  type AcpPromptBlock,
} from "./antigravityCliProtocol";

/**
 * Fork (L-431): the Antigravity provider runs `agy acp` (Agent Client
 * Protocol over stdio), one process per chat. Compared with the old
 * stream-json mode it adds approvals mid-turn, questions, cancel without a
 * restart, Plan mode, thinking level, images, real tool rows and the context
 * meter. Conversation IDs are the same UUIDs, so older chats resume as-is.
 */

type PendingQuestion = { nativeId: JsonRpcId; question: UserQuestion };

type Live = {
  threadId: string;
  rpc: JsonRpcClient;
  acpSessionId: string;
  cwd: string;
  agent: string;
  subagents: AcpSubagents;
  configOptions: SessionConfigOption[];
  /** Slugs from `session/new`/`session/load`; empty when agy listed none. */
  availableModels: string[];
  currentModelId: string;
  /** A saved model agy no longer lists, reported once. */
  staleModel?: string;
  modeId: AcpModeId | "";
  imagesAllowed: boolean;
  muteUpdates: boolean;
  cancelled: boolean;
  /** Permission requests are only answered while a prompt is running. */
  promptInFlight: boolean;
  runtimeMode: RuntimeMode;
  planning: boolean;
  onEvent: (event: HarnessEvent) => void;
  approvals: Map<number, (decision: ApprovalDecision) => void>;
  questions: Map<number, PendingQuestion>;
  turns: Promise<void>;
};

type Resume = { id: string; cwd: string; agent?: string };

/** A child that is still starting; stop and cancel must reach it before it is live. */
type Startup = {
  rpc: JsonRpcClient | null;
  stopped: boolean;
  cancelled: boolean;
};

const INIT_TIMEOUT_MS = 30_000;
const SESSION_TIMEOUT_MS = 60_000;
const CONTROL_TIMEOUT_MS = 20_000;
const PROMPT_TIMEOUT_MS = 30 * 60_000;

const CLIENT_CAPABILITIES = {
  fs: { readTextFile: false, writeTextFile: false },
  terminal: false,
};

const liveByThread = new Map<string, Live>();
const resumeByThread = new Map<string, Resume>();
const startups = new Map<string, Startup>();
const commandsByThread = new Map<string, NativeCommand[]>();
const commandListeners = new Set<(threadId: string, commands: NativeCommand[]) => void>();
let requestSeq = 0;

export function bindCliSession(
  threadId: string,
  providerSessionId: string,
  cwd: string,
): void {
  const id = nativeConversationId(providerSessionId);
  if (!id)
    throw new Error(
      "This conversation ID is not an Antigravity session. Start a separate chat.",
    );
  const bound = liveByThread.get(threadId)?.acpSessionId ?? resumeByThread.get(threadId)?.id;
  if (bound && bound !== id)
    throw new Error(
      "Cannot bind this chat to a different Antigravity conversation. Start a separate chat.",
    );
  resumeByThread.set(threadId, {
    id,
    cwd,
    agent: liveByThread.get(threadId)?.agent ?? resumeByThread.get(threadId)?.agent,
  });
}

/** Stop kills this chat's `agy acp` only; the conversation resumes next turn. */
export async function stopCliSession(sessionId: string): Promise<void> {
  const startup = startups.get(sessionId);
  if (startup) {
    startups.delete(sessionId);
    startup.stopped = true;
    startup.rpc?.close(new Error("Antigravity session stopped"));
  }
  const live = liveByThread.get(sessionId);
  liveByThread.delete(sessionId);
  if (live) {
    live.muteUpdates = true;
    live.cancelled = true;
    settlePending(live);
    live.rpc.close();
  }
  unwatchChild(sessionId);
  await killChild(sessionId).catch((): void => {});
}

export async function forgetCliSession(sessionId: string): Promise<void> {
  resumeByThread.delete(sessionId);
  commandsByThread.delete(sessionId);
  await stopCliSession(sessionId);
}

/** Cancel asks agy to stop the turn; the process and its context stay. */
export async function cancelCliTurn(sessionId: string): Promise<void> {
  const live = liveByThread.get(sessionId);
  if (!live) {
    const startup = startups.get(sessionId);
    if (startup) startup.cancelled = true;
    return;
  }
  live.cancelled = true;
  live.muteUpdates = true;
  settlePending(live);
  live.rpc.rejectPending(new Error("cancelled"));
  await live.rpc
    .notify("session/cancel", { sessionId: live.acpSessionId })
    .catch((): void => {});
}

export function respondCliApproval(
  sessionId: string,
  requestId: number,
  decision: ApprovalDecision,
): void {
  liveByThread.get(sessionId)?.approvals.get(requestId)?.(decision);
}

/** Answers a native fixed-choice question with exactly one offered option. */
export function respondCliQuestion(
  sessionId: string,
  requestId: number,
  reply: UserQuestionReply,
): void {
  const live = liveByThread.get(sessionId);
  const pending = live?.questions.get(requestId);
  if (!live || !pending) return;
  if (reply.kind === "skipped") {
    live.questions.delete(requestId);
    void live.rpc
      .respond(pending.nativeId, { outcome: { outcome: "cancelled" } })
      .catch((): void => {});
    live.onEvent({ type: "question.resolved", requestId, decision: "skipped" });
    return;
  }
  const answers = reply.answers[pending.question.id] ?? [];
  const custom = reply.custom?.[pending.question.id];
  const value = answers[0] ?? (custom?.trim() || undefined);
  // No complete answer yet: the question stays open instead of guessing.
  if (value === undefined) return;
  const exact = pending.question.options.find((option) => option.id === value);
  const byLabel = exact
    ? []
    : pending.question.options.filter((option) => option.label === value);
  const option = exact ?? (byLabel.length === 1 ? byLabel[0] : undefined);
  if (!option) return;
  live.questions.delete(requestId);
  void live.rpc
    .respond(pending.nativeId, { outcome: { outcome: "selected", optionId: option.id } })
    .catch((): void => {});
  live.onEvent({ type: "question.resolved", requestId, decision: "answered" });
}

/** The slash commands this chat's agy session advertised, if any yet. */
export function cliSessionCommands(threadId: string): NativeCommand[] | undefined {
  return commandsByThread.get(threadId);
}

export function subscribeCliCommands(
  listener: (threadId: string, commands: NativeCommand[]) => void,
): () => void {
  commandListeners.add(listener);
  return (): void => {
    commandListeners.delete(listener);
  };
}

export async function sendCliTurn(input: SendTurnInput): Promise<void> {
  if (input.fork)
    throw new NativeForkError(
      "Antigravity does not expose native forking; the original chat was not changed.",
    );
  if (input.providerAccountId && input.providerAccountId !== "default")
    throw new Error(
      "Antigravity uses its own signed-in account; MonoCode account profiles are not supported.",
    );
  if (input.nativeResume)
    bindCliSession(input.sessionId, input.nativeResume.providerSessionId, input.cwd);
  const report = input.attachments?.length ? undefined : reportArgs(input.text);
  if (report) {
    await runReport(input, report);
    return;
  }
  const agent = cliAgentName(input.modelSettings);
  const boundAgent =
    liveByThread.get(input.sessionId)?.agent ?? resumeByThread.get(input.sessionId)?.agent;
  if (boundAgent !== undefined && boundAgent !== agent)
    throw new Error(
      "The Antigravity agent is fixed for this conversation. Start a new chat to choose another agent.",
    );
  await runTurn(input, async (live) => {
    if (input.modelSettings?.antigravityAgent !== live.agent)
      live.onEvent({
        type: "session.configChanged",
        modelSettings: { antigravityAgent: live.agent },
      });
    await applyModelSelection(live, input);
    if (live.cancelled) return;
    await applyMode(live);
    if (live.cancelled) return;
    const blocks = acpPromptBlocks(input.text, input.attachments, live.imagesAllowed);
    input.onAccepted?.();
    await prompt(live, blocks);
  });
}

/** agy lists `/compact`; run it as an ordinary command turn. */
export async function compactCliContext(input: CompactContextInput): Promise<void> {
  await runTurn(input, (live) => prompt(live, [{ type: "text", text: "/compact" }]));
}

/** `/usage`, `/credits` and `/models` are read-only reports from the CLI itself. */
async function runReport(input: SendTurnInput, args: string[]): Promise<void> {
  const { path } = await probeHarnessBinary("antigravity-cli");
  const output = await execChild(path, args, input.cwd, "antigravity-cli");
  input.onEvent({ type: "session.started" });
  input.onEvent({ type: "message.delta", text: output });
  input.onEvent({ type: "message.completed" });
}

async function runTurn(
  input: HarnessSessionInput,
  body: (live: Live) => Promise<void>,
): Promise<void> {
  const live = await ensureLive(input);
  if (!live) return;
  live.onEvent = input.onEvent;
  live.runtimeMode = input.runtimeMode;
  live.planning = input.intent === "plan";
  live.turns = live.turns
    .catch((): void => {})
    .then(async (): Promise<void> => {
      live.cancelled = false;
      live.muteUpdates = false;
      try {
        await body(live);
      } catch (error) {
        if (live.cancelled) return;
        throw error;
      }
    });
  try {
    await live.turns;
  } catch (error) {
    if (liveByThread.get(input.sessionId) === live) await stopCliSession(input.sessionId);
    throw error;
  }
}

/**
 * The thread's live child, started when needed. Null when the session was
 * stopped or cancelled before the child finished starting.
 */
async function ensureLive(input: HarnessSessionInput): Promise<Live | null> {
  const existing = liveByThread.get(input.sessionId);
  const agent = cliAgentName(input.modelSettings);
  if (existing && existing.cwd === input.cwd && existing.agent === agent) {
    existing.onEvent = input.onEvent;
    return existing;
  }
  if (existing) {
    // Another directory is another conversation.
    if (existing.cwd !== input.cwd) resumeByThread.delete(input.sessionId);
    await stopCliSession(input.sessionId);
  }
  const startup: Startup = { rpc: null, stopped: false, cancelled: false };
  startups.set(input.sessionId, startup);
  try {
    const live = await startLive(input, agent, startup);
    return startup.cancelled ? null : live;
  } catch (error) {
    if (startup.stopped) return null;
    throw error;
  } finally {
    if (startups.get(input.sessionId) === startup) startups.delete(input.sessionId);
  }
}

async function startLive(
  input: HarnessSessionInput,
  agent: string,
  startup: Startup,
): Promise<Live> {
  const resume = resumeByThread.get(input.sessionId);
  if (resume && resume.cwd !== input.cwd)
    throw new Error(
      "Antigravity resume belongs to a different workspace; create a new chat here.",
    );
  if (agent !== "default") {
    const available = await readAntigravityCliAgents(input.cwd);
    if (!available.some((item) => item.id === agent))
      throw new Error(
        `Antigravity agent "${agent}" is unavailable in this project. Restore its definition or choose an available agent in a new chat.`,
      );
  }
  const { path } = await probeHarnessBinary("antigravity-cli");
  if (startup.stopped) throw new Error("Antigravity session stopped");

  const liveRef: { current: Live | null } = { current: null };
  const muteGate = { current: false };
  let authFailure: Error | undefined;
  const rpc = new JsonRpcClient(
    input.sessionId,
    {
      onNotification: (method, params) => {
        if (method !== "session/update") return;
        handleUpdate(input.sessionId, liveRef.current, params, muteGate.current);
      },
      onRequest: (id, method, params) => {
        const live = liveRef.current;
        if (live && method === "session/request_permission") {
          void handlePermission(live, id, params).catch((): void => {});
          return;
        }
        void rpc
          .respondError(id, { code: -32601, message: `Method not found: ${method}` })
          .catch((): void => {});
      },
    },
    { includeJsonrpc: true, label: "antigravity-cli" },
  );
  startup.rpc = rpc;

  watchChild(
    input.sessionId,
    (line) => rpc.pushLine(line),
    (code) => {
      // Not marked cancelled: a crash mid-turn must fail that turn.
      const live = liveRef.current;
      if (live) settlePending(live);
      rpc.close(
        authFailure ??
          new Error(`Antigravity exited (${String(code)}). ${CLI_HELP}`),
      );
      if (live && liveByThread.get(input.sessionId) === live) {
        liveByThread.delete(input.sessionId);
        live.onEvent({ type: "session.ended", code });
      }
    },
    (line) => {
      if (/authentication required|keyring.*locked|not (?:authenticated|signed in)/i.test(line)) {
        authFailure = new Error(`Antigravity authentication required. ${CLI_HELP}`);
        rpc.close(authFailure);
      }
    },
  );

  try {
    await spawnChild(
      input.sessionId,
      path,
      acpSpawnArgs(agent),
      input.cwd,
      undefined,
      "antigravity-cli",
    );
    let init: unknown;
    try {
      init = await rpc.request(
        "initialize",
        {
          protocolVersion: 1,
          clientCapabilities: CLIENT_CAPABILITIES,
          clientInfo: { name: "monocode", version: "0.1.0" },
        },
        INIT_TIMEOUT_MS,
      );
    } catch (error) {
      throw authFailure ?? acpStartupError(error);
    }
    const promptCapabilities = asRecord(
      asRecord(asRecord(init)?.agentCapabilities)?.promptCapabilities,
    );

    let setup: unknown;
    let acpSessionId: string | undefined;
    let didLoad = false;
    if (resume) {
      // session/load replays the whole conversation; the transcript has it.
      muteGate.current = true;
      try {
        setup = await rpc.request(
          "session/load",
          { sessionId: resume.id, cwd: input.cwd, mcpServers: [] },
          SESSION_TIMEOUT_MS,
        );
        acpSessionId = sessionIdFromResult(setup) ?? resume.id;
        didLoad = true;
      } catch (error) {
        // Only a conversation agy no longer has may be replaced.
        if (startup.stopped || !acpSessionMissing(error)) throw authFailure ?? acpStartupError(error);
        setup = undefined;
      } finally {
        muteGate.current = false;
      }
    }
    if (!acpSessionId) {
      try {
        setup = await rpc.request(
          "session/new",
          { cwd: input.cwd, mcpServers: [] },
          SESSION_TIMEOUT_MS,
        );
      } catch (error) {
        throw authFailure ?? acpStartupError(error);
      }
      acpSessionId = nativeConversationId(sessionIdFromResult(setup));
      if (acpSessionId && resume)
        input.onEvent({
          type: "status",
          text: "Antigravity could not find the previous conversation — starting a new one.",
        });
    }
    if (!acpSessionId) throw new Error("Antigravity did not return a conversation ID.");
    if (startup.stopped) throw new Error("Antigravity session stopped");

    const live: Live = {
      threadId: input.sessionId,
      rpc,
      acpSessionId,
      cwd: input.cwd,
      agent,
      subagents: new AcpSubagents(),
      ...readSessionSetup(setup),
      imagesAllowed: promptCapabilities?.image === true,
      muteUpdates: didLoad,
      cancelled: false,
      promptInFlight: false,
      runtimeMode: input.runtimeMode,
      planning: input.intent === "plan",
      onEvent: input.onEvent,
      approvals: new Map(),
      questions: new Map(),
      turns: Promise.resolve(),
    };
    liveRef.current = live;
    liveByThread.set(input.sessionId, live);
    resumeByThread.set(input.sessionId, { id: acpSessionId, cwd: input.cwd, agent });
    live.onEvent({ type: "session.providerBound", providerSessionId: acpSessionId });
    live.onEvent({ type: "session.started" });
    return live;
  } catch (error) {
    rpc.close(error instanceof Error ? error : new Error(String(error)));
    // Children are keyed by thread: once stopped, a newer start may own the id.
    const superseded =
      startup.stopped &&
      (startups.has(input.sessionId) || liveByThread.has(input.sessionId));
    if (!superseded) {
      unwatchChild(input.sessionId);
      await killChild(input.sessionId).catch((): void => {});
    }
    throw error;
  }
}

function isModeId(value: unknown): value is AcpModeId {
  return value === "default" || value === "accept-edits" || value === "auto" || value === "plan";
}

/** What `session/new` or `session/load` reports about models, modes and options. */
export type SessionSetupState = Pick<
  Live,
  "configOptions" | "availableModels" | "currentModelId" | "modeId"
>;

export function readSessionSetup(setup: unknown): SessionSetupState {
  const models = asRecord(asRecord(setup)?.models);
  const modes = asRecord(asRecord(setup)?.modes);
  return {
    configOptions: readConfigOptions(asRecord(setup)?.configOptions),
    availableModels: Array.isArray(models?.availableModels)
      ? models.availableModels.flatMap((item) => {
          const id = asRecord(item)?.modelId;
          return typeof id === "string" && id.trim() ? [id] : [];
        })
      : [],
    currentModelId: typeof models?.currentModelId === "string" ? models.currentModelId : "",
    modeId: isModeId(modes?.currentModeId) ? modes.currentModeId : "",
  };
}

/** The parts of a session that model and mode changes read and update (L-542). */
export type AcpSessionTarget = SessionSetupState &
  Pick<Live, "rpc" | "acpSessionId" | "staleModel" | "onEvent">;

/**
 * A named model is one of agy's slugs (`gemini-4-hydrogen-high`); its
 * Reasoning choice picks the matching variant. The configured default model
 * keeps agy's model and only takes the thinking level.
 */
export async function applyModelSelection(
  live: AcpSessionTarget,
  input: Pick<HarnessSessionInput, "model" | "modelSettings">,
): Promise<void> {
  const nativeId = nativeModelId(input.model).trim();
  const effort = input.modelSettings?.effort;
  if (nativeId && nativeId !== "default") {
    const slug = cliModelSlug(nativeId, effort, modelsFor("antigravity-cli"));
    if (slug === live.currentModelId) return;
    if (live.availableModels.length > 0 && !live.availableModels.includes(slug)) {
      if (live.staleModel !== slug) {
        live.staleModel = slug;
        live.onEvent({
          type: "status",
          text: `Antigravity no longer offers the model "${slug}"; using its current model. Pick another model to change it.`,
        });
      }
      return;
    }
    await live.rpc.request(
      "session/set_model",
      { sessionId: live.acpSessionId, modelId: slug },
      CONTROL_TIMEOUT_MS,
    );
    live.currentModelId = slug;
    return;
  }
  if (!effort) return;
  const option = live.configOptions.find(
    (entry) => entry.id === "thought_level" || entry.category === "thought_level",
  );
  if (!option || option.currentValue === effort) return;
  if (option.choices && !option.choices.includes(effort)) return;
  const result = await live.rpc.request(
    "session/set_config_option",
    { sessionId: live.acpSessionId, configId: option.id, value: effort },
    CONTROL_TIMEOUT_MS,
  );
  const options = asRecord(result)?.configOptions;
  if (Array.isArray(options)) live.configOptions = readConfigOptions(options);
}

async function applyMode(live: Live): Promise<void> {
  await setSessionMode(live, acpModeId(live.runtimeMode, live.planning));
}

/** Fail closed: a rejected downgrade must not leave a looser mode active. */
export async function setSessionMode(
  live: AcpSessionTarget,
  modeId: AcpModeId,
): Promise<void> {
  if (modeId === live.modeId) return;
  await live.rpc.request(
    "session/set_mode",
    { sessionId: live.acpSessionId, modeId },
    CONTROL_TIMEOUT_MS,
  );
  live.modeId = modeId;
}

async function prompt(live: Live, blocks: AcpPromptBlock[]): Promise<void> {
  if (blocks.length === 0) throw new Error("A turn requires text or an attachment.");
  live.promptInFlight = true;
  try {
    const result = await live.rpc.request(
      "session/prompt",
      { sessionId: live.acpSessionId, prompt: blocks },
      PROMPT_TIMEOUT_MS,
    );
    const turn = acpTurnUsage(result);
    if (turn) live.onEvent({ type: "usage", turn });
    const stopReason = asRecord(result)?.stopReason;
    if (live.cancelled || stopReason === "cancelled") return;
    if (stopReason != null && stopReason !== "end_turn") {
      live.onEvent({
        type: "session.error",
        message: `Antigravity ended the turn (${String(stopReason)}).`,
      });
      return;
    }
    live.onEvent({ type: "message.completed" });
    live.onEvent({ type: "reasoning.completed" });
  } catch (error) {
    if (live.cancelled) return;
    const failure = acpTurnError(error);
    live.onEvent({ type: "session.error", message: failure.message });
    throw failure;
  } finally {
    live.promptInFlight = false;
  }
}

function handleUpdate(
  threadId: string,
  live: Live | null,
  params: unknown,
  muted: boolean,
): void {
  const commands = acpCommandsFromUpdate(params);
  if (commands) {
    commandsByThread.set(threadId, commands);
    for (const listener of commandListeners) listener(threadId, commands);
    return;
  }
  if (!live) return;
  const update = asRecord(asRecord(params)?.update);
  // Config state stays fresh while muted so nothing is resent.
  if (update?.sessionUpdate === "config_option_update" && Array.isArray(update.configOptions)) {
    live.configOptions = readConfigOptions(update.configOptions);
    return;
  }
  if (update?.sessionUpdate === "current_mode_update") {
    if (isModeId(update.currentModeId)) live.modeId = update.currentModeId;
    return;
  }
  if (muted || live.muteUpdates) return;
  for (const event of live.subagents.route(params, antigravityAcpEvents(params))) {
    live.onEvent(event);
  }
}

async function handlePermission(live: Live, id: JsonRpcId, params: unknown): Promise<void> {
  const request = permissionRequestFromAcp(params);
  const inactive =
    !live.promptInFlight || live.cancelled || live.muteUpdates || request.optionIds.length === 0;

  if (isAcpQuestion(request)) {
    const question = inactive ? null : questionFromPermission(request, params);
    if (!question) {
      await live.rpc.respond(id, { outcome: { outcome: "cancelled" } });
      if (!inactive)
        live.onEvent({
          type: "session.error",
          message:
            "Antigravity asked a question MonoCode could not read. It was cancelled — resend your request.",
        });
      return;
    }
    const requestId = ++requestSeq;
    live.questions.set(requestId, { nativeId: id, question });
    live.onEvent({
      type: "question.asked",
      requestId,
      title: request.title,
      questions: [question],
      callId: request.callId,
    });
    return;
  }

  // agy's request carries the whole tool call; describe it like its row.
  const toolCall = asRecord(asRecord(params)?.toolCall);
  const described = toolCall
    ? antigravityAcpEvents({ update: { ...toolCall, sessionUpdate: "tool_call_update" } }).find(
        (event) => event.type === "tool.updated",
      )
    : undefined;
  const title = (described?.type === "tool.updated" && described.title) || request.title;
  const kind = (described?.type === "tool.updated" && described.kind) || request.kind;
  const preview = (described?.type === "tool.updated" && described.preview) || request.preview;

  let optionId: string | null;
  if (inactive) {
    optionId = null;
  } else if (live.planning) {
    optionId = permissionOptionId(
      kind === "read" || kind === "search" ? "allow" : "deny",
      request.optionIds,
      request.optionKinds,
    );
  } else if (live.runtimeMode === "full-access") {
    optionId = permissionOptionId("allow", request.optionIds, request.optionKinds);
  } else {
    const requestId = ++requestSeq;
    const pending = new Promise<ApprovalDecision>((resolve) => {
      live.approvals.set(requestId, resolve);
    });
    live.onEvent({
      type: "approval.requested",
      requestId,
      title,
      kind,
      callId: request.callId,
      preview,
    });
    const decision = await pending;
    live.approvals.delete(requestId);
    live.onEvent({ type: "approval.resolved", requestId, decision });
    optionId = live.cancelled
      ? null
      : permissionOptionId(decision, request.optionIds, request.optionKinds);
  }
  await live.rpc.respond(id, {
    outcome: optionId ? { outcome: "selected", optionId } : { outcome: "cancelled" },
  });
}

function settlePending(live: Live): void {
  for (const resolve of live.approvals.values()) resolve("deny");
  live.approvals.clear();
  for (const [requestId, pending] of live.questions) {
    void live.rpc
      .respond(pending.nativeId, { outcome: { outcome: "cancelled" } })
      .catch((): void => {});
    live.onEvent({ type: "question.resolved", requestId, decision: "cancelled" });
  }
  live.questions.clear();
}
