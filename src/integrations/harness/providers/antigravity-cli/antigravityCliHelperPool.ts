import { invoke } from "@tauri-apps/api/core";
import {
  killChild,
  probeHarnessBinary,
  spawnChild,
  unwatchChild,
  watchChild,
} from "../../core/child";
import {
  HelperToolAttemptError,
  HelperUnavailableError,
} from "../../core/helperIsolation";
import { JsonRpcClient } from "../../core/jsonRpc";
import type { HelperPromptInput } from "../../core/registry";
import {
  asRecord,
  sessionIdFromResult,
} from "../antigravity/antigravityProtocol";
import {
  applyModelSelection,
  readSessionSetup,
  setSessionMode,
  type AcpSessionTarget,
} from "./antigravityCli";
import {
  CLI_HELP,
  acpSpawnArgs,
  acpStartupError,
  antigravityAcpEvents,
} from "./antigravityCliProtocol";

/**
 * Fork (L-542): a warm `agy acp` for AI helpers (Improve prompt, Reframe,
 * Sharpen, titles…). Before this, every helper call started its own `agy acp`
 * and paid the CLI's start-up time. Now one process, started on first use in
 * the empty helper folder, serves each call as a fresh ACP session
 * (`session/new` → `session/prompt` → `session/close`): no call sees another
 * call's conversation, and start-up is paid once. It stops after
 * {@link POOL_IDLE_MS} without calls.
 *
 * agy's default `acp` mode runs many sessions in one process. Its known leak
 * of workspace folders across those sessions (antigravity-cli#2302) has
 * nothing to leak here: every helper session uses the same empty folder and
 * no MCP servers. As before, any tool call, approval request or question
 * fails the reply.
 */

export const POOL_CHILD_ID = "antigravity-cli-helper-pool";
export const POOL_IDLE_MS = 10 * 60_000;
const INIT_TIMEOUT_MS = 30_000;
const SESSION_TIMEOUT_MS = 30_000;
const CLOSE_TIMEOUT_MS = 5_000;

/** The warm process could not start or open a session; the caller may fall back. */
export class HelperPoolStartError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause));
    this.name = "HelperPoolStartError";
  }
}

type Call = {
  text: string;
  fail: (error: Error) => void;
};

type Pool = {
  rpc: JsonRpcClient;
  cwd: string;
  calls: Map<string, Call>;
  active: number;
  idleTimer: ReturnType<typeof setTimeout> | undefined;
};

let pool: Pool | null = null;
let starting: Promise<Pool> | null = null;

/** True while a warm helper process is running (for logs and tests). */
export function helperPoolIsWarm(): boolean {
  return pool !== null;
}

/** Start the warm process ahead of a helper call; errors are ignored here. */
export async function warmupAntigravityCliHelper(): Promise<void> {
  try {
    const live = await ensurePool();
    scheduleIdleStop(live);
  } catch {
    // The next helper call starts it again or falls back to a one-off process.
  }
}

/** Stop the warm process now (idle timeout, or the app tearing down helpers). */
export async function stopAntigravityCliHelperPool(): Promise<void> {
  const live = pool;
  pool = null;
  if (!live) return;
  if (live.idleTimer) clearTimeout(live.idleTimer);
  const stopped = new Error("Antigravity helper stopped");
  for (const call of live.calls.values()) call.fail(stopped);
  live.calls.clear();
  live.rpc.close(stopped);
  unwatchChild(POOL_CHILD_ID);
  await killChild(POOL_CHILD_ID).catch((): void => {});
}

/** One helper reply from a fresh session on the warm process. */
export async function runPooledHelperPrompt(
  input: HelperPromptInput,
): Promise<string> {
  const startedAt = Date.now();
  const wasWarm = pool !== null;
  const live = await ensurePool();
  live.active += 1;
  if (live.idleTimer) clearTimeout(live.idleTimer);
  live.idleTimer = undefined;

  const call: Call = { text: "", fail: (): void => {} };
  const failure = new Promise<never>((_resolve, reject) => {
    call.fail = reject;
  });
  void failure.catch((): void => {});
  const timer = setTimeout(
    () => call.fail(new Error("Antigravity text generation timed out")),
    input.timeoutMs,
  );
  let sessionId: string | undefined;
  try {
    let setup: unknown;
    try {
      setup = await Promise.race([
        live.rpc.request(
          "session/new",
          { cwd: live.cwd, mcpServers: [] },
          SESSION_TIMEOUT_MS,
        ),
        failure,
      ]);
    } catch (error) {
      // A process that cannot open sessions is no use warm: stop it and let
      // the caller fall back to a one-off process.
      if (error instanceof HelperToolAttemptError) throw error;
      void stopAntigravityCliHelperPool();
      throw new HelperPoolStartError(acpStartupError(error));
    }
    sessionId = sessionIdFromResult(setup);
    if (!sessionId) {
      void stopAntigravityCliHelperPool();
      throw new HelperPoolStartError(
        new Error("Antigravity did not return a conversation ID."),
      );
    }
    live.calls.set(sessionId, call);
    const target: AcpSessionTarget = {
      ...readSessionSetup(setup),
      rpc: live.rpc,
      acpSessionId: sessionId,
      onEvent: (): void => {},
    };
    // Never a looser mode than supervised: any approval request fails the reply.
    await Promise.race([setSessionMode(target, "default"), failure]);
    await Promise.race([
      applyModelSelection(target, {
        model: input.model || "default",
        ...(input.modelSettings ? { modelSettings: input.modelSettings } : {}),
      }),
      failure,
    ]);
    const result = await Promise.race([
      live.rpc.request(
        "session/prompt",
        { sessionId, prompt: [{ type: "text", text: input.prompt }] },
        input.timeoutMs,
      ),
      failure,
    ]);
    const stopReason = asRecord(result)?.stopReason;
    if (stopReason != null && stopReason !== "end_turn")
      throw new Error(`Antigravity ended the turn (${String(stopReason)}).`);
  } catch (error) {
    if (sessionId)
      void live.rpc
        .notify("session/cancel", { sessionId })
        .catch((): void => {});
    throw error;
  } finally {
    clearTimeout(timer);
    if (sessionId) {
      live.calls.delete(sessionId);
      const closing = sessionId;
      void live.rpc
        .request("session/close", { sessionId: closing }, CLOSE_TIMEOUT_MS)
        .catch((): void => {});
    }
    live.active -= 1;
    scheduleIdleStop(live);
  }
  const reply = call.text.trim();
  if (!reply) throw new Error("Antigravity returned empty output.");
  console.debug(
    `[antigravity-helper] reply in ${Date.now() - startedAt} ms (${wasWarm ? "warm" : "cold"} process)`,
  );
  return reply;
}

function scheduleIdleStop(live: Pool): void {
  if (pool !== live || live.active > 0) return;
  if (live.idleTimer) clearTimeout(live.idleTimer);
  live.idleTimer = setTimeout(() => {
    if (pool === live && live.active === 0) void stopAntigravityCliHelperPool();
  }, POOL_IDLE_MS);
}

async function ensurePool(): Promise<Pool> {
  if (pool && !pool.rpc.isClosed) return pool;
  if (!starting) {
    starting = startPool().finally(() => {
      starting = null;
    });
  }
  return starting;
}

async function startPool(): Promise<Pool> {
  let cwd: string;
  try {
    cwd = await invoke<string>("antigravity_helper_directory");
  } catch {
    throw new HelperUnavailableError(
      "Antigravity helper folder is unavailable.",
    );
  }
  const { path } = await probeHarnessBinary("antigravity-cli");

  const calls = new Map<string, Call>();
  let authFailure: Error | undefined;
  const callFor = (params: unknown): Call | undefined => {
    const id = asRecord(params)?.sessionId;
    return typeof id === "string" ? calls.get(id) : undefined;
  };
  const rpc = new JsonRpcClient(
    POOL_CHILD_ID,
    {
      onNotification: (method, params) => {
        if (method !== "session/update") return;
        const call = callFor(params);
        if (!call) return;
        for (const event of antigravityAcpEvents(params)) {
          if (event.type === "message.delta") call.text += event.text;
          else if (
            event.type === "tool.started" ||
            event.type === "tool.updated"
          )
            call.fail(new HelperToolAttemptError("antigravity-cli", "tool"));
        }
      },
      onRequest: (id, method, params) => {
        if (method === "session/request_permission") {
          // Approvals and questions both arrive here; a helper allows neither.
          void rpc
            .respond(id, { outcome: { outcome: "cancelled" } })
            .catch((): void => {});
          callFor(params)?.fail(
            new HelperToolAttemptError("antigravity-cli", "tool"),
          );
          return;
        }
        void rpc
          .respondError(id, {
            code: -32601,
            message: `Method not found: ${method}`,
          })
          .catch((): void => {});
      },
    },
    { includeJsonrpc: true, label: "antigravity-cli-helper" },
  );
  const live: Pool = { rpc, cwd, calls, active: 0, idleTimer: undefined };

  watchChild(
    POOL_CHILD_ID,
    (line) => rpc.pushLine(line),
    (code) => {
      const error =
        authFailure ??
        new Error(`Antigravity helper exited (${String(code)}). ${CLI_HELP}`);
      for (const call of calls.values()) call.fail(error);
      calls.clear();
      rpc.close(error);
      if (live.idleTimer) clearTimeout(live.idleTimer);
      if (pool === live) pool = null;
    },
    (line) => {
      if (
        /authentication required|keyring.*locked|not (?:authenticated|signed in)/i.test(
          line,
        )
      ) {
        authFailure = new Error(
          `Antigravity authentication required. ${CLI_HELP}`,
        );
        rpc.close(authFailure);
      }
    },
  );

  try {
    await spawnChild(
      POOL_CHILD_ID,
      path,
      acpSpawnArgs("default"),
      cwd,
      undefined,
      "antigravity-cli",
    );
    await rpc.request(
      "initialize",
      {
        protocolVersion: 1,
        clientCapabilities: {
          fs: { readTextFile: false, writeTextFile: false },
        },
        clientInfo: { name: "monocode", version: "0.1.0" },
      },
      INIT_TIMEOUT_MS,
    );
  } catch (error) {
    rpc.close(error instanceof Error ? error : new Error(String(error)));
    unwatchChild(POOL_CHILD_ID);
    await killChild(POOL_CHILD_ID).catch((): void => {});
    throw new HelperPoolStartError(authFailure ?? acpStartupError(error));
  }
  pool = live;
  return live;
}
