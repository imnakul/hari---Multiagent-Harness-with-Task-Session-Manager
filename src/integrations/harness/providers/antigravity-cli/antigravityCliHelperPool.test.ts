import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Message = {
  id?: number | string;
  method?: string;
  params?: Record<string, unknown>;
  result?: unknown;
  error?: unknown;
};

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  watch: vi.fn(),
  unwatch: vi.fn(),
  spawn: vi.fn(),
  kill: vi.fn(),
  write: vi.fn(),
  probe: vi.fn(),
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: mocks.invoke }));
vi.mock("../../core/child", () => ({
  watchChild: mocks.watch,
  unwatchChild: mocks.unwatch,
  spawnChild: mocks.spawn,
  killChild: mocks.kill,
  writeChild: mocks.write,
  execChild: vi.fn(),
  probeHarnessBinary: mocks.probe,
  readAntigravityCliAgents: vi.fn(),
}));

const POOL = "antigravity-cli-helper-pool";
const input = { cwd: "/repo", prompt: "Improve this", timeoutMs: 5_000 };

let listeners: Map<
  string,
  { line: (line: string) => void; exit: (code: number) => void }
>;
let sent: Message[];
let replies: Record<string, (message: Message) => unknown>;
let sessionCount: number;

function push(message: unknown): void {
  listeners
    .get(POOL)!
    .line(JSON.stringify({ jsonrpc: "2.0", ...(message as object) }));
}
function say(sessionId: string, text: string): void {
  push({
    method: "session/update",
    params: {
      sessionId,
      update: {
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text },
      },
    },
  });
}
function requests(method: string): Message[] {
  return sent.filter((message) => message.method === method);
}
async function waitForRequest(method: string, count = 1): Promise<Message> {
  await vi.waitFor(() =>
    expect(requests(method).length).toBeGreaterThanOrEqual(count),
  );
  return requests(method)[count - 1]!;
}
async function finishPrompt(
  count = 1,
  result: unknown = { stopReason: "end_turn" },
): Promise<string> {
  const prompt = await waitForRequest("session/prompt", count);
  const sessionId = String(prompt.params?.sessionId);
  push({ id: prompt.id, result });
  return sessionId;
}

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  listeners = new Map();
  sent = [];
  sessionCount = 0;
  replies = {
    initialize: () => ({ protocolVersion: 1, agentCapabilities: {} }),
    "session/new": () => ({
      sessionId: `s${++sessionCount}`,
      modes: { currentModeId: "default" },
      models: { currentModelId: "gemini-4-hydrogen-high", availableModels: [] },
    }),
    "session/set_mode": () => ({}),
    "session/close": () => ({}),
  };
  mocks.invoke.mockResolvedValue("/helper");
  mocks.probe.mockResolvedValue({ path: "/bin/agy" });
  mocks.spawn.mockResolvedValue(undefined);
  mocks.kill.mockResolvedValue(undefined);
  mocks.watch.mockImplementation((id, line, exit) =>
    listeners.set(id, { line, exit }),
  );
  mocks.write.mockImplementation(async (_id: string, line: string) => {
    const message = JSON.parse(line) as Message;
    sent.push(message);
    const reply = message.method ? replies[message.method] : undefined;
    if (reply && message.id !== undefined) {
      const result = reply(message);
      queueMicrotask(() => {
        if (result instanceof Error)
          push({
            id: message.id,
            error: { code: -32000, message: result.message },
          });
        else push({ id: message.id, result });
      });
    }
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("warm Antigravity helper process (L-542)", () => {
  it("starts one `agy acp` and gives each call its own closed session", async () => {
    const pool = await import("./antigravityCliHelperPool");

    const first = pool.runPooledHelperPrompt(input);
    const firstPrompt = await waitForRequest("session/prompt");
    say("s1", " Fix ");
    say("s1", "login ");
    push({ id: firstPrompt.id, result: { stopReason: "end_turn" } });
    await expect(first).resolves.toBe("Fix login");

    const second = pool.runPooledHelperPrompt(input);
    const secondPrompt = await waitForRequest("session/prompt", 2);
    say("s2", "Second");
    push({ id: secondPrompt.id, result: { stopReason: "end_turn" } });
    await expect(second).resolves.toBe("Second");

    expect(mocks.spawn).toHaveBeenCalledTimes(1);
    expect(mocks.spawn).toHaveBeenCalledWith(
      POOL,
      "/bin/agy",
      ["acp"],
      "/helper",
      undefined,
      "antigravity-cli",
    );
    expect(requests("session/new").map((m) => m.params)).toEqual([
      { cwd: "/helper", mcpServers: [] },
      { cwd: "/helper", mcpServers: [] },
    ]);
    await vi.waitFor(() =>
      expect(requests("session/close").map((m) => m.params?.sessionId)).toEqual(
        ["s1", "s2"],
      ),
    );
    expect(firstPrompt.params?.prompt).toEqual([
      { type: "text", text: "Improve this" },
    ]);
    expect(pool.helperPoolIsWarm()).toBe(true);
  });

  it("keeps text from parallel calls apart", async () => {
    const pool = await import("./antigravityCliHelperPool");
    const a = pool.runPooledHelperPrompt(input);
    const b = pool.runPooledHelperPrompt(input);
    await waitForRequest("session/prompt", 2);
    say("s2", "from b");
    say("s1", "from a");
    for (const prompt of requests("session/prompt"))
      push({ id: prompt.id, result: { stopReason: "end_turn" } });
    await expect(a).resolves.toBe("from a");
    await expect(b).resolves.toBe("from b");
    expect(mocks.spawn).toHaveBeenCalledTimes(1);
  });

  it("forces the supervised mode when agy opens a looser one", async () => {
    replies["session/new"] = () => ({
      sessionId: "s1",
      modes: { currentModeId: "auto" },
    });
    const pool = await import("./antigravityCliHelperPool");
    const reply = pool.runPooledHelperPrompt(input);
    await finishPrompt();
    say("s1", "ok");
    await reply.catch((): void => {});
    expect(requests("session/set_mode")[0]?.params).toEqual({
      sessionId: "s1",
      modeId: "default",
    });
    const order = sent.map((m) => m.method);
    expect(order.indexOf("session/set_mode")).toBeLessThan(
      order.indexOf("session/prompt"),
    );
  });

  it("fails the call on a tool attempt, cancels that session and keeps the process", async () => {
    const pool = await import("./antigravityCliHelperPool");
    const { HelperToolAttemptError } =
      await import("../../core/helperIsolation");
    const reply = pool.runPooledHelperPrompt(input);
    await waitForRequest("session/prompt");
    push({
      method: "session/update",
      params: {
        sessionId: "s1",
        update: {
          sessionUpdate: "tool_call",
          toolCallId: "t1",
          title: "Read file",
          status: "pending",
        },
      },
    });
    await expect(reply).rejects.toBeInstanceOf(HelperToolAttemptError);
    expect(requests("session/cancel")[0]?.params).toEqual({ sessionId: "s1" });
    expect(mocks.kill).not.toHaveBeenCalled();
  });

  it("cancels an approval request and fails the call", async () => {
    const pool = await import("./antigravityCliHelperPool");
    const { HelperToolAttemptError } =
      await import("../../core/helperIsolation");
    const reply = pool.runPooledHelperPrompt(input);
    await waitForRequest("session/prompt");
    push({
      id: 900,
      method: "session/request_permission",
      params: {
        sessionId: "s1",
        options: [{ optionId: "allow", kind: "allow_once" }],
      },
    });
    await expect(reply).rejects.toBeInstanceOf(HelperToolAttemptError);
    const answer = sent.find((m) => m.id === 900 && !m.method);
    expect(answer?.result).toEqual({ outcome: { outcome: "cancelled" } });
  });

  it("stops after ten idle minutes and starts again on the next call", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const pool = await import("./antigravityCliHelperPool");
    const reply = pool.runPooledHelperPrompt(input);
    await finishPrompt();
    say("s1", "ok");
    await reply.catch((): void => {});
    vi.advanceTimersByTime(pool.POOL_IDLE_MS - 1);
    expect(mocks.kill).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    await vi.waitFor(() => expect(mocks.kill).toHaveBeenCalledWith(POOL));
    expect(pool.helperPoolIsWarm()).toBe(false);
  });

  it("fails calls in flight when the process exits, then restarts", async () => {
    const pool = await import("./antigravityCliHelperPool");
    const reply = pool.runPooledHelperPrompt(input);
    await waitForRequest("session/prompt");
    listeners.get(POOL)!.exit(1);
    await expect(reply).rejects.toThrow(/exited/);
    expect(pool.helperPoolIsWarm()).toBe(false);

    const next = pool.runPooledHelperPrompt(input);
    const prompt = await waitForRequest("session/prompt", 2);
    say(String(prompt.params?.sessionId), "back");
    push({ id: prompt.id, result: { stopReason: "end_turn" } });
    await expect(next).resolves.toBe("back");
    expect(mocks.spawn).toHaveBeenCalledTimes(2);
  });

  it("reports a start failure so the caller can fall back", async () => {
    replies.initialize = () => new Error("boom");
    const pool = await import("./antigravityCliHelperPool");
    await expect(pool.runPooledHelperPrompt(input)).rejects.toBeInstanceOf(
      pool.HelperPoolStartError,
    );
    expect(mocks.kill).toHaveBeenCalledWith(POOL);
  });

  it("reports a session that will not open as a start failure and stops the process", async () => {
    replies["session/new"] = () => new Error("sessions unsupported");
    const pool = await import("./antigravityCliHelperPool");
    await expect(pool.runPooledHelperPrompt(input)).rejects.toBeInstanceOf(
      pool.HelperPoolStartError,
    );
    await vi.waitFor(() => expect(mocks.kill).toHaveBeenCalledWith(POOL));
  });
});
