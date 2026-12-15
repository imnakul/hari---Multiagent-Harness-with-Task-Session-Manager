import { modelsFor } from "../../../../features/sessions/model/models";
import {
  killChild,
  resolveClaudeBinary,
  spawnChild,
  unwatchChild,
  watchChild,
  writeChild,
} from "../../core/child";
import { HelperToolAttemptError } from "../../core/helperIsolation";
import { isAgentToolName } from "../../core/preview";
import {
  assistantTextBlocks,
  buildClaudeSpawnArgs,
  buildClaudeUserMessage,
  inputJsonDeltaFromEvent,
  isClaudeUltracodeEffort,
  normalizeClaudeCliEffort,
  parseJsonLine,
  parseControlRequest,
  asRecord,
  buildControlResponse,
  toClaudePermissionResult,
  previewFromTool,
  resolveClaudeApiModelId,
  streamDeltaFromEvent,
  stringField,
  summarizeToolRequest,
  toolKindFromName,
  toolStartFromEvent,
  toolTitle,
  tryParseJsonRecord,
  turnStatusFromResult,
} from "./claudeProtocol";
import type { Attachment, TurnIntent } from "../../../../features/sessions/model/session";
import type { HarnessEvent } from "../../core/types";
import { mergeStream } from "../../core/streamText";
import { claudeMeasurement, finiteCount, helperTraceContext, observeHarnessEvent } from "../../../../features/debug-inspector/model/trace";

const TEXT_CHILD_ID = "monocode-claude-text";
const INIT_TIMEOUT_MS = 8_000;
const REQUEST_TIMEOUT_MS = 45_000;
const TEXT_MODEL = "claude-haiku-4-5";
/** Fork (L-527): the only tools a web helper (Reframe) may use: no files, shell or edits. */
export const HELPER_WEB_TOOLS = ["WebSearch", "WebFetch"] as const;

type TextSettings = {
  helperOnly: boolean;
  /** A helper that may search and fetch web pages, nothing else (L-527). */
  webTools: boolean;
  key: string;
  launchModel: string;
  effort?: string;
  promptEffort?: string;
  settings: Record<string, boolean>;
  permissionMode?: "plan";
  maxTurns?: number;
};

type InFlightTool = {
  id: string;
  name: string;
  input: Record<string, unknown>;
  partialJson: string;
  title: string;
};

type LiveText = {
  helperOnly: boolean;
  webTools: boolean;
  cwd: string;
  providerAccountId?: string;
  model: string;
  settingsKey: string;
  collecting: boolean;
  output: string;
  closed: boolean;
  ready: boolean;
  turnDone: (() => void) | null;
  turnFailed: ((error: Error) => void) | null;
  readyDone: (() => void) | null;
  onEvent?: (event: HarnessEvent) => void;
  toolsByIndex: Map<number, InFlightTool>;
  toolsById: Map<string, InFlightTool>;
};

let live: LiveText | null = null;
let turns: Promise<void> = Promise.resolve();

function textSettings(
  model: string,
  modelSettings?: Record<string, string>,
  intent?: TurnIntent,
  helperOnly = false,
  webTools = false,
): TextSettings {
  const effort = modelSettings?.effort?.trim() || undefined;
  const context = modelSettings?.context?.trim() || undefined;
  const thinking = modelSettings?.thinking === "true";
  const fast = modelSettings?.fast === "true";
  const readOnly = intent === "plan";
  const settings: Record<string, boolean> = {};
  if (thinking) settings.alwaysThinkingEnabled = true;
  if (fast) settings.fastMode = true;
  if (isClaudeUltracodeEffort(effort)) settings.ultracode = true;
  const web = helperOnly && webTools;
  return {
    helperOnly,
    webTools: web,
    key: JSON.stringify({
      effort,
      context,
      thinking,
      fast,
      readOnly,
      helperOnly,
      ...(web ? { webTools: true } : {}),
    }),
    launchModel: resolveClaudeApiModelId(model, context),
    effort: normalizeClaudeCliEffort(effort, model),
    promptEffort: effort,
    settings,
    ...(readOnly ? { permissionMode: "plan" as const, maxTurns: 1 } : {}),
  };
}

function pickTextModel(requested?: string): string {
  const selected = requested?.trim();
  if (selected) return selected;
  const models = modelsFor("claude");
  const haiku = models.find((model) =>
    /haiku/i.test(`${model.nativeId ?? ""} ${model.name} ${model.id}`),
  );
  return haiku?.nativeId ?? TEXT_MODEL;
}

export async function stopClaudeTextPrompt(): Promise<void> {
  await dropLive();
}

export function warmupClaudeText(cwd: string): Promise<void> {
  if (!cwd || cwd === "~") return Promise.resolve();
  const run = turns
    .catch(() => undefined)
    .then(async () => {
      await ensureLive(cwd);
    });
  turns = run.then(
    () => undefined,
    () => undefined,
  );
  return run.catch(() => undefined);
}

export async function runClaudeTextPrompt(input: {
  cwd: string;
  providerAccountId?: string;
  model?: string;
  modelSettings?: Record<string, string>;
  intent?: TurnIntent;
  helperOnly?: boolean;
  /** Fork (L-527): with `helperOnly`, allow `HELPER_WEB_TOOLS` and nothing else. */
  webTools?: boolean;
  prompt: string;
  /** Fork (L-221): pictures sent with the prompt itself, no tools needed. */
  attachments?: Attachment[];
  timeoutMs?: number;
  signal?: AbortSignal;
  onEvent?: (event: HarnessEvent) => void;
}): Promise<string> {
  if (input.model !== undefined && !input.model.trim()) {
    throw new Error("The selected Claude model is unavailable.");
  }
  const run = turns.catch(() => undefined).then(() => promptOnLive(input));
  turns = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function promptOnLive(input: {
  cwd: string;
  providerAccountId?: string;
  model?: string;
  modelSettings?: Record<string, string>;
  intent?: TurnIntent;
  helperOnly?: boolean;
  /** Fork (L-527): with `helperOnly`, allow `HELPER_WEB_TOOLS` and nothing else. */
  webTools?: boolean;
  prompt: string;
  attachments?: Attachment[];
  timeoutMs?: number;
  signal?: AbortSignal;
  onEvent?: (event: HarnessEvent) => void;
}): Promise<string> {
  input.signal?.throwIfAborted();
  const model = pickTextModel(input.model);
  const settings = textSettings(
    model,
    input.modelSettings,
    input.intent,
    input.helperOnly,
    input.webTools,
  );
  const session = await ensureLive(
    input.cwd,
    input.providerAccountId,
    model,
    settings,
  );
  input.signal?.throwIfAborted();
  session.output = "";
  session.collecting = true;
  session.onEvent = input.onEvent;
  session.toolsByIndex = new Map();
  session.toolsById = new Map();
  const timeoutMs = input.timeoutMs ?? REQUEST_TIMEOUT_MS;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let abortHandler: (() => void) | undefined;
  const abortPromise = input.signal
    ? new Promise<never>((_, reject) => {
        const cancel = () => {
          session.turnFailed?.(new Error("By-the-way request cancelled"));
          reject(new Error("By-the-way request cancelled"));
        };
        abortHandler = cancel;
        input.signal!.addEventListener("abort", cancel, { once: true });
        if (input.signal!.aborted) cancel();
      })
    : null;

  try {
    const turnPromise = new Promise<void>((resolve, reject) => {
      session.turnDone = resolve;
      session.turnFailed = reject;
    });

    await writeChild(
      TEXT_CHILD_ID,
      JSON.stringify(
        buildClaudeUserMessage({
          text: input.prompt,
          ...(input.attachments?.length ? { attachments: input.attachments } : {}),
          effort: settings.promptEffort,
        }),
      ),
    );

    await Promise.race([
      turnPromise,
      new Promise<void>((_, reject) => {
        timeout = setTimeout(
          () => reject(new Error("Claude text generation timed out")),
          timeoutMs,
        );
      }),
      ...(abortPromise ? [abortPromise] : []),
    ]);

    const output = session.output.trim();
    if (!output) throw new Error("Claude returned empty output.");
    return output;
  } catch (error) {
    if (session.closed) await dropLive();
    throw error;
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
    if (abortHandler && input.signal) {
      input.signal.removeEventListener("abort", abortHandler);
    }
    session.collecting = false;
    session.turnDone = null;
    session.turnFailed = null;
    await dropLive();
  }
}

async function ensureLive(
  cwd: string,
  providerAccountId?: string,
  requestedModel?: string,
  requestedSettings?: TextSettings,
): Promise<LiveText> {
  const model = pickTextModel(requestedModel);
  const settings = requestedSettings ?? textSettings(model);
  if (
    live &&
    !live.closed &&
    live.cwd === cwd &&
    live.providerAccountId === providerAccountId &&
    live.model === model &&
    live.settingsKey === settings.key
  ) {
    return live;
  }
  await dropLive();
  return startLive(cwd, providerAccountId, model, settings);
}

async function startLive(
  cwd: string,
  providerAccountId?: string,
  model = pickTextModel(),
  settings = textSettings(model),
): Promise<LiveText> {
  const { path } = await resolveClaudeBinary();
  const session: LiveText = {
    helperOnly: settings.helperOnly,
    webTools: settings.webTools,
    cwd,
    providerAccountId,
    model,
    settingsKey: settings.key,
    collecting: false,
    output: "",
    closed: false,
    ready: false,
    turnDone: null,
    turnFailed: null,
    readyDone: null,
    toolsByIndex: new Map(),
    toolsById: new Map(),
  };

  watchChild(
    TEXT_CHILD_ID,
    (line) => handleLine(session, line),
    () => {
      session.closed = true;
      if (live === session) live = null;
      session.turnFailed?.(new Error("Claude text generator exited"));
      session.readyDone?.();
      session.turnDone = null;
      session.turnFailed = null;
      session.readyDone = null;
    },
  );

  try {
    await spawnChild(
      TEXT_CHILD_ID,
      path,
      buildClaudeSpawnArgs({
        isolated: true,
        model: settings.launchModel,
        noTools: settings.helperOnly,
        ...(settings.webTools
          ? { tools: [...HELPER_WEB_TOOLS], allowedTools: [...HELPER_WEB_TOOLS] }
          : {}),
        effort: settings.effort,
        settings: settings.settings,
        permissionMode: settings.permissionMode,
        maxTurns: settings.maxTurns,
      }),
      cwd,
      { provider: "claude", id: providerAccountId ?? "default" },
      "claude",
    );
    live = session;
    await waitForReady(session, INIT_TIMEOUT_MS);
    return session;
  } catch (error) {
    session.closed = true;
    unwatchChild(TEXT_CHILD_ID);
    await killChild(TEXT_CHILD_ID).catch(() => undefined);
    throw error;
  }
}

async function dropLive(): Promise<void> {
  const current = live;
  live = null;
  if (current) {
    current.closed = true;
    current.readyDone?.();
    current.turnFailed?.(new Error("Claude text generator stopped"));
    current.turnDone = null;
    current.turnFailed = null;
    current.readyDone = null;
  }
  unwatchChild(TEXT_CHILD_ID);
  await killChild(TEXT_CHILD_ID).catch(() => undefined);
}

function handleLine(session: LiveText, line: string): void {
  const rec = parseJsonLine(line);
  if (!rec) return;
  const type = stringField(rec, "type");
  if (
    type === "system" &&
    (stringField(rec, "subtype") === "init" ||
      stringField(rec, "subtype") === "initialized")
  ) {
    session.ready = true;
    session.readyDone?.();
    session.readyDone = null;
  }
  if (!session.collecting) return;
  if (type === "assistant" || type === "result") {
  const diagnosticContext = helperTraceContext("claude") ?? { provider: "claude", sessionId: TEXT_CHILD_ID,
    accountId: session.providerAccountId ?? "default", model: session.model, purpose: "unattributed-helper", activity: "unknown" };
  if (type === "assistant") {
    const message = asRecord(rec.message);
    const identity = stringField(message, "id");
    if (identity) observeHarnessEvent(diagnosticContext, { type: "diagnostic.measurement", measurement:
      claudeMeasurement(asRecord(message?.usage), identity, "message", message?.model) });
  }
  if (type === "result") observeHarnessEvent(diagnosticContext, { type: "diagnostic.measurement", measurement:
    { ...claudeMeasurement(asRecord(rec.usage), stringField(rec, "uuid") ?? "helper-result", "sdk-result"), costUsd: finiteCount(rec.total_cost_usd) } });
  }
  if (type === "control_request" || type === "sdk_control_request") {
    const control = parseControlRequest(rec);
    if (control?.subtype === "can_use_tool") {
      if (helperMayUse(session, control.toolName)) {
        void allowToolRequest(control.requestId, control.input ?? {});
        return;
      }
      void denyToolRequest(
        session,
        control.requestId,
        control.input ?? {},
        control.toolName ?? "unknown",
      );
    }
    return;
  }
  if (session.helperOnly && type === "assistant") {
    const message = asRecord(rec.message);
    const content = Array.isArray(message?.content) ? message.content : [];
    const attempted = content
      .map(asRecord)
      .find(
        (block) =>
          stringField(block, "type") === "tool_use" &&
          !helperMayUse(session, stringField(block, "name")),
      );
    if (attempted) {
      failToolAttempt(session, stringField(attempted, "name") ?? "tool_use");
      return;
    }
  }
  if (session.helperOnly && type === "stream_event") {
    const started = toolStartFromEvent(rec);
    if (started && !helperMayUse(session, started.name)) {
      failToolAttempt(session, started.name);
      return;
    }
  }
  if (type === "assistant") {
    const snapshot = assistantTextBlocks(rec).join("");
    if (snapshot) session.output = mergeStream(session.output, snapshot);
    return;
  }
  if (type === "stream_event") {
    handleStreamEvent(session, rec);
    return;
  }
  if (type === "result") {
    const result = turnStatusFromResult(rec);
    if (result.status === "failed") {
      session.turnFailed?.(new Error(result.error ?? "Claude turn failed"));
    } else {
      session.turnDone?.();
    }
    session.turnDone = null;
    session.turnFailed = null;
  }
}

function handleStreamEvent(
  session: LiveText,
  rec: Record<string, unknown>,
): void {
  const delta = streamDeltaFromEvent(rec);
  if (delta) {
    if (delta.kind === "assistant") {
      session.output = mergeStream(session.output, delta.text);
      session.onEvent?.({ type: "message.delta", text: delta.text });
    } else {
      session.onEvent?.({ type: "reasoning.delta", text: delta.text });
    }
    return;
  }

  const started = toolStartFromEvent(rec);
  if (started) {
    const tool: InFlightTool = {
      id: started.id,
      name: started.name,
      input: started.input,
      partialJson: "",
      title: toolTitle(started.name, started.input),
    };
    if (started.index >= 0) session.toolsByIndex.set(started.index, tool);
    session.toolsById.set(started.id, tool);
    session.onEvent?.({
      type: "tool.started",
      callId: tool.id,
      title: tool.title,
      kind: toolKindFromName(tool.name),
      ...(isAgentToolName(tool.name) && stringField(tool.input, "model")
        ? { agentModel: stringField(tool.input, "model") }
        : {}),
      status: isAgentToolName(tool.name) ? "in_progress" : "pending",
      preview: previewFromTool(tool.name, tool.input),
    });
    return;
  }

  const jsonDelta = inputJsonDeltaFromEvent(rec);
  if (!jsonDelta) return;
  const tool = session.toolsByIndex.get(jsonDelta.index);
  if (!tool) return;
  tool.partialJson += jsonDelta.partial;
  const parsed = tryParseJsonRecord(tool.partialJson);
  if (!parsed) return;
  tool.input = parsed;
  tool.title = toolTitle(tool.name, parsed);
  session.onEvent?.({
    type: "tool.updated",
    callId: tool.id,
    title: tool.title,
    kind: toolKindFromName(tool.name),
    ...(isAgentToolName(tool.name) && stringField(tool.input, "model")
      ? { agentModel: stringField(tool.input, "model") }
      : {}),
    status: "pending",
    detail: summarizeToolRequest(tool.name, parsed),
    preview: previewFromTool(tool.name, parsed),
  });
}

/** A web helper's search and fetch run; every other tool still fails the helper (L-527). */
export function helperMayUse(
  session: { helperOnly: boolean; webTools: boolean },
  toolName: string | undefined,
): boolean {
  return (
    session.helperOnly &&
    session.webTools &&
    HELPER_WEB_TOOLS.some((tool) => tool === toolName)
  );
}

async function allowToolRequest(
  requestId: string,
  input: Record<string, unknown>,
): Promise<void> {
  try {
    await writeChild(
      TEXT_CHILD_ID,
      JSON.stringify(
        buildControlResponse(requestId, toClaudePermissionResult("allow", input)),
      ),
    );
  } catch {
    // A closing child has nothing left to allow.
  }
}

async function denyToolRequest(
  session: LiveText,
  requestId: string,
  input: Record<string, unknown>,
  toolKind: string,
): Promise<void> {
  try {
    await writeChild(
      TEXT_CHILD_ID,
      JSON.stringify(
        buildControlResponse(
          requestId,
          toClaudePermissionResult("deny", input),
        ),
      ),
    );
  } catch {
    // A closing child may not accept the deny; the tool attempt still fails closed.
  }
  if (session.helperOnly) failToolAttempt(session, toolKind);
}

function failToolAttempt(session: LiveText, toolKind: string): void {
  session.turnFailed?.(new HelperToolAttemptError("claude", toolKind));
  void dropLive();
}

function waitForReady(session: LiveText, timeoutMs: number): Promise<void> {
  if (session.ready) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      session.readyDone = null;
      resolve();
    }, timeoutMs);
    session.readyDone = () => {
      clearTimeout(timer);
      if (session.closed) {
        reject(new Error("Claude text generator exited"));
        return;
      }
      resolve();
    };
  });
}
