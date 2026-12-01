import { beforeEach, expect, it, vi } from "vitest";
import type { HarnessEvent, SendTurnInput } from "../../core/types";

type Message = {
  id?: number | string;
  method?: string;
  params?: Record<string, unknown>;
  result?: unknown;
  error?: unknown;
};

const mocks = vi.hoisted(() => ({
  watch: vi.fn(),
  unwatch: vi.fn(),
  spawn: vi.fn(),
  kill: vi.fn(),
  write: vi.fn(),
  exec: vi.fn(),
  probe: vi.fn(),
  agents: vi.fn(),
}));
vi.mock("../../core/child", () => ({
  watchChild: mocks.watch,
  unwatchChild: mocks.unwatch,
  spawnChild: mocks.spawn,
  killChild: mocks.kill,
  writeChild: mocks.write,
  execChild: mocks.exec,
  probeHarnessBinary: mocks.probe,
  readAntigravityCliAgents: mocks.agents,
}));

const nativeId = "055a398f-db14-4c5f-abbb-1bf03f8120a7";
const otherId = "155a398f-db14-4c5f-abbb-1bf03f8120a7";
const SESSION_SETUP = {
  sessionId: nativeId,
  models: {
    currentModelId: "gemini-4-hydrogen-high",
    availableModels: [
      { modelId: "gemini-4-hydrogen-high" },
      { modelId: "gemini-4-hydrogen-low" },
    ],
  },
  modes: { currentModeId: "default" },
  configOptions: [
    {
      id: "thought_level",
      category: "thought_level",
      type: "select",
      currentValue: "high",
      options: [{ value: "low" }, { value: "medium" }, { value: "high" }, { value: "xhigh" }],
    },
  ],
};

let listeners: Map<
  string,
  { line: (line: string) => void; exit: (code: number) => void; stderr?: (line: string) => void }
>;
let sent: Array<{ id: string; message: Message }>;
/** Auto-replies by method; prompts stay pending unless listed. */
let replies: Record<string, (message: Message) => unknown>;
let events: HarnessEvent[];
let input: SendTurnInput;

function push(id: string, message: unknown): void {
  listeners.get(id)!.line(JSON.stringify({ jsonrpc: "2.0", ...(message as object) }));
}
function update(id: string, body: Record<string, unknown>): void {
  push(id, { method: "session/update", params: { sessionId: nativeId, update: body } });
}
function requests(method: string, id = "one"): Message[] {
  return sent.filter((entry) => entry.id === id && entry.message.method === method).map((entry) => entry.message);
}
async function waitForRequest(method: string, id = "one", count = 1): Promise<Message> {
  await vi.waitFor(() => expect(requests(method, id).length).toBeGreaterThanOrEqual(count));
  return requests(method, id)[count - 1];
}
async function finishPrompt(
  id = "one",
  result: unknown = { stopReason: "end_turn" },
  count = 1,
): Promise<void> {
  const prompt = await waitForRequest("session/prompt", id, count);
  push(id, { id: prompt.id, result });
}
function responseTo(requestId: number | string | undefined): Message | undefined {
  return sent.find((entry) => entry.message.id === requestId && !entry.message.method)?.message;
}

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  listeners = new Map();
  sent = [];
  events = [];
  replies = {
    initialize: () => ({
      protocolVersion: 1,
      agentCapabilities: { loadSession: true, promptCapabilities: { image: true } },
    }),
    "session/new": () => SESSION_SETUP,
    "session/load": () => ({ ...SESSION_SETUP, sessionId: undefined }),
    "session/set_mode": () => ({}),
    "session/set_model": () => ({}),
    "session/set_config_option": () => ({ configOptions: SESSION_SETUP.configOptions }),
  };
  input = {
    sessionId: "one",
    cwd: "/repo",
    model: "antigravity-cli:default",
    runtimeMode: "supervised",
    text: "hello",
    onEvent: (event): void => {
      events.push(event);
    },
  };
  mocks.probe.mockResolvedValue({ path: "/bin/agy" });
  mocks.agents.mockResolvedValue([{ id: "reviewer", scope: "project" }]);
  mocks.kill.mockResolvedValue(undefined);
  mocks.spawn.mockResolvedValue(undefined);
  mocks.exec.mockResolvedValue("quota report");
  mocks.watch.mockImplementation((id, line, exit, stderr) => listeners.set(id, { line, exit, stderr }));
  mocks.write.mockImplementation(async (id: string, line: string) => {
    const message = JSON.parse(line) as Message;
    sent.push({ id, message });
    const reply = message.method ? replies[message.method] : undefined;
    if (reply && message.id !== undefined) {
      const result = reply(message);
      queueMicrotask(() => {
        if (result instanceof Error)
          push(id, { id: message.id, error: { code: -32000, message: result.message } });
        else push(id, { id: message.id, result });
      });
    }
  });
});

it("starts `agy acp`, streams text and real tool rows, and keeps the process for the next turn", async () => {
  const cli = await import("./antigravityCli");
  const turn = cli.sendCliTurn(input);
  await waitForRequest("session/prompt");
  expect(mocks.spawn.mock.calls[0].slice(1, 4)).toEqual(["/bin/agy", ["acp"], "/repo"]);
  expect(requests("session/new")[0].params).toMatchObject({ cwd: "/repo", mcpServers: [] });
  update("one", { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "hel" } });
  update("one", {
    sessionUpdate: "tool_call",
    toolCallId: "t1",
    kind: "read",
    title: "read_file",
    status: "in_progress",
    locations: [{ path: "/C:/repo/src/app.ts" }],
    rawInput: { Path: "/C:/repo/src/app.ts" },
  });
  update("one", { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "lo" } });
  await finishPrompt("one", {
    stopReason: "end_turn",
    usage: { inputTokens: 100, outputTokens: 10, totalTokens: 110 },
  });
  await turn;
  expect(events.filter((event) => event.type === "message.delta").map((event) => event.type === "message.delta" && event.text).join("")).toBe("hello");
  expect(JSON.stringify(events.find((event) => event.type === "tool.updated"))).toContain("C:/repo/src/app.ts");
  expect(events).toContainEqual({ type: "session.providerBound", providerSessionId: nativeId });
  expect(events).toContainEqual({ type: "usage", turn: { input: 100, output: 10, total: 110, cachedInput: 0, reasoning: 0 } });
  expect(events.at(-2)).toEqual({ type: "message.completed" });

  const second = cli.sendCliTurn({ ...input, text: "again" });
  await finishPrompt("one", { stopReason: "end_turn" }, 2);
  await second;
  expect(mocks.spawn).toHaveBeenCalledTimes(1);
  expect(requests("session/new")).toHaveLength(1);
  // supervised is agy's default mode: nothing to set.
  expect(requests("session/set_mode")).toHaveLength(0);
});

it("resumes an old CLI conversation with session/load and hides the replayed history", async () => {
  const cli = await import("./antigravityCli");
  replies["session/load"] = () => {
    update("one", { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "old" } });
    return { ...SESSION_SETUP, sessionId: undefined };
  };
  const turn = cli.sendCliTurn({
    ...input,
    nativeResume: { providerSessionId: nativeId },
  } as SendTurnInput);
  await waitForRequest("session/prompt");
  expect(requests("session/load")[0].params).toMatchObject({ sessionId: nativeId, cwd: "/repo" });
  expect(requests("session/new")).toHaveLength(0);
  await finishPrompt();
  await turn;
  expect(events.some((event) => event.type === "message.delta")).toBe(false);
});

it("starts a new conversation with a notice when agy no longer has the old one", async () => {
  const cli = await import("./antigravityCli");
  replies["session/load"] = () => new Error("session not found");
  cli.bindCliSession("one", nativeId, "/repo");
  const turn = cli.sendCliTurn(input);
  await finishPrompt();
  await turn;
  expect(requests("session/new")).toHaveLength(1);
  expect(events.some((event) => event.type === "status" && event.text.includes("previous conversation"))).toBe(true);
});

it("does not replace a conversation when loading fails for another reason", async () => {
  const cli = await import("./antigravityCli");
  replies["session/load"] = () => new Error("rate limited");
  cli.bindCliSession("one", nativeId, "/repo");
  await expect(cli.sendCliTurn(input)).rejects.toThrow("rate limited");
  expect(requests("session/new")).toHaveLength(0);
  expect(mocks.kill).toHaveBeenCalled();
});

it("refuses to rebind a chat to another conversation", async () => {
  const cli = await import("./antigravityCli");
  cli.bindCliSession("one", nativeId, "/repo");
  expect(() => cli.bindCliSession("one", otherId, "/repo")).toThrow("different");
  expect(() => cli.bindCliSession("two", "agy-acp:v1:x", "/repo")).toThrow();
});

it("maps MonoCode modes and Plan to agy modes before the prompt", async () => {
  const cli = await import("./antigravityCli");
  const first = cli.sendCliTurn({ ...input, runtimeMode: "auto-accept-edits" });
  await finishPrompt();
  await first;
  expect(requests("session/set_mode")[0].params).toMatchObject({ modeId: "accept-edits" });
  const plan = cli.sendCliTurn({ ...input, intent: "plan" });
  await finishPrompt("one", { stopReason: "end_turn" }, 2);
  await plan;
  expect(requests("session/set_mode")[1].params).toMatchObject({ modeId: "plan" });
  const sentOrder = sent.map((entry) => entry.message.method).filter(Boolean);
  expect(sentOrder.lastIndexOf("session/set_mode")).toBeLessThan(sentOrder.lastIndexOf("session/prompt"));
});

it("fails the turn instead of prompting when agy rejects a mode change", async () => {
  const cli = await import("./antigravityCli");
  replies["session/set_mode"] = () => new Error("not allowed");
  await expect(cli.sendCliTurn({ ...input, runtimeMode: "auto" })).rejects.toThrow();
  expect(requests("session/prompt")).toHaveLength(0);
});

it("selects a named model by slug and sets only the thinking level for the default model", async () => {
  const cli = await import("./antigravityCli");
  const named = cli.sendCliTurn({ ...input, model: "antigravity-cli:gemini-4-hydrogen-low" });
  await finishPrompt();
  await named;
  expect(requests("session/set_model")[0].params).toMatchObject({ modelId: "gemini-4-hydrogen-low" });
  expect(requests("session/set_config_option")).toHaveLength(0);

  const stale = cli.sendCliTurn({ ...input, sessionId: "two", model: "antigravity-cli:gone-model" });
  await finishPrompt("two");
  await stale;
  expect(requests("session/set_model", "two")).toHaveLength(0);
  expect(events.some((event) => event.type === "status" && event.text.includes("gone-model"))).toBe(true);

  const effort = cli.sendCliTurn({ ...input, sessionId: "three", modelSettings: { effort: "low" } });
  await finishPrompt("three");
  await effort;
  expect(requests("session/set_config_option", "three")[0].params).toMatchObject({
    configId: "thought_level",
    value: "low",
  });
});

it("asks for approval mid-turn and answers agy with the chosen option", async () => {
  const cli = await import("./antigravityCli");
  const turn = cli.sendCliTurn(input);
  await waitForRequest("session/prompt");
  push("one", {
    id: 900,
    method: "session/request_permission",
    params: {
      sessionId: nativeId,
      toolCall: { toolCallId: "call_1", kind: "execute", rawInput: { CommandLine: "npm test" } },
      options: [
        { optionId: "allow", name: "Allow", kind: "allow_once" },
        { optionId: "deny", name: "Deny", kind: "reject_once" },
      ],
    },
  });
  await vi.waitFor(() => expect(events.some((event) => event.type === "approval.requested")).toBe(true));
  const asked = events.find((event) => event.type === "approval.requested");
  if (asked?.type !== "approval.requested") throw new Error("no approval");
  expect(asked.title).toContain("npm test");
  cli.respondCliApproval("one", asked.requestId, "allow");
  await vi.waitFor(() => expect(responseTo(900)).toBeDefined());
  expect(responseTo(900)?.result).toEqual({ outcome: { outcome: "selected", optionId: "allow" } });
  await finishPrompt();
  await turn;
});

it("allows everything in Full access and only reads in Plan", async () => {
  const cli = await import("./antigravityCli");
  const permission = (id: number, kind: string): unknown => ({
    id,
    method: "session/request_permission",
    params: {
      toolCall: { toolCallId: `call_${id}`, kind },
      options: [
        { optionId: "allow", kind: "allow_once" },
        { optionId: "deny", kind: "reject_once" },
      ],
    },
  });
  const full = cli.sendCliTurn({ ...input, runtimeMode: "full-access" });
  await waitForRequest("session/prompt");
  push("one", permission(901, "execute"));
  await vi.waitFor(() => expect(responseTo(901)).toBeDefined());
  expect(responseTo(901)?.result).toMatchObject({ outcome: { optionId: "allow" } });
  await finishPrompt();
  await full;

  const plan = cli.sendCliTurn({ ...input, intent: "plan" });
  await waitForRequest("session/prompt", "one", 2);
  push("one", permission(902, "read"));
  push("one", permission(903, "edit"));
  await vi.waitFor(() => expect(responseTo(903)).toBeDefined());
  expect(responseTo(902)?.result).toMatchObject({ outcome: { optionId: "allow" } });
  expect(responseTo(903)?.result).toMatchObject({ outcome: { optionId: "deny" } });
  await finishPrompt("one", { stopReason: "end_turn" }, 2);
  await plan;
  expect(events.some((event) => event.type === "approval.requested")).toBe(false);
});

it("shows agy's questions and sends back the picked option", async () => {
  const cli = await import("./antigravityCli");
  const turn = cli.sendCliTurn(input);
  await waitForRequest("session/prompt");
  push("one", {
    id: 910,
    method: "session/request_permission",
    params: {
      toolCall: { toolCallId: "interaction_7", title: "Which database?" },
      options: [
        { optionId: "pg", name: "Postgres", kind: "allow_once" },
        { optionId: "lite", name: "SQLite", kind: "allow_once" },
      ],
    },
  });
  await vi.waitFor(() => expect(events.some((event) => event.type === "question.asked")).toBe(true));
  const asked = events.find((event) => event.type === "question.asked");
  if (asked?.type !== "question.asked") throw new Error("no question");
  expect(asked.questions[0].options.map((option) => option.label)).toEqual(["Postgres", "SQLite"]);
  cli.respondCliQuestion("one", asked.requestId, { kind: "answered", answers: { interaction_7: ["SQLite"] } });
  await vi.waitFor(() => expect(responseTo(910)).toBeDefined());
  expect(responseTo(910)?.result).toEqual({ outcome: { outcome: "selected", optionId: "lite" } });
  expect(events).toContainEqual({ type: "question.resolved", requestId: asked.requestId, decision: "answered" });
  await finishPrompt();
  await turn;
});

it("cancels with session/cancel, denies open approvals and keeps the process", async () => {
  const cli = await import("./antigravityCli");
  const turn = cli.sendCliTurn(input);
  await waitForRequest("session/prompt");
  push("one", {
    id: 920,
    method: "session/request_permission",
    params: {
      toolCall: { toolCallId: "call_9", kind: "execute" },
      options: [
        { optionId: "allow", kind: "allow_once" },
        { optionId: "deny", kind: "reject_once" },
      ],
    },
  });
  await vi.waitFor(() => expect(events.some((event) => event.type === "approval.requested")).toBe(true));
  await cli.cancelCliTurn("one");
  await turn;
  expect(requests("session/cancel")).toHaveLength(1);
  await vi.waitFor(() => expect(responseTo(920)).toBeDefined());
  expect(responseTo(920)?.result).toEqual({ outcome: { outcome: "cancelled" } });
  expect(events.some((event) => event.type === "session.error")).toBe(false);
  expect(events.some((event) => event.type === "message.completed")).toBe(false);
  expect(mocks.kill).not.toHaveBeenCalled();

  const next = cli.sendCliTurn({ ...input, text: "next" });
  await finishPrompt("one", { stopReason: "end_turn" }, 2);
  await next;
  expect(mocks.spawn).toHaveBeenCalledTimes(1);
});

it("Stop during startup never sends the prompt", async () => {
  const cli = await import("./antigravityCli");
  // initialize never answers, so the child is still starting.
  delete replies.initialize;
  const turn = cli.sendCliTurn(input);
  await waitForRequest("initialize");
  await cli.stopCliSession("one");
  await turn;
  expect(requests("session/prompt")).toHaveLength(0);
  expect(mocks.kill).toHaveBeenCalled();
});

it("reports process exit instead of inventing a successful turn", async () => {
  const cli = await import("./antigravityCli");
  const turn = cli.sendCliTurn(input);
  await waitForRequest("session/prompt");
  listeners.get("one")!.exit(1);
  await expect(turn).rejects.toThrow();
  expect(events).toContainEqual({ type: "session.ended", code: 1 });
  expect(events.some((event) => event.type === "message.completed")).toBe(false);
});

it("reports a refusal stop reason as an error", async () => {
  const cli = await import("./antigravityCli");
  const turn = cli.sendCliTurn(input);
  await finishPrompt("one", { stopReason: "refusal" });
  await turn;
  expect(events.some((event) => event.type === "session.error" && event.message.includes("refusal"))).toBe(true);
});

it("shows the sign-in help when agy is not signed in", async () => {
  const cli = await import("./antigravityCli");
  replies.initialize = () => new Error("authentication required");
  await expect(cli.sendCliTurn(input)).rejects.toThrow("authentication required");
});

it("runs read-only reports without starting a conversation", async () => {
  const cli = await import("./antigravityCli");
  await cli.sendCliTurn({ ...input, text: "/usage" });
  expect(mocks.exec).toHaveBeenCalledWith("/bin/agy", ["--print", "/usage", "--print-timeout", "30s"], "/repo", "antigravity-cli");
  expect(mocks.spawn).not.toHaveBeenCalled();
  expect(events.map((event) => event.type)).toEqual(["session.started", "message.delta", "message.completed"]);
});

it("rejects forking and other accounts without starting any child", async () => {
  const cli = await import("./antigravityCli");
  await expect(cli.sendCliTurn({ ...input, fork: true } as SendTurnInput)).rejects.toThrow("forking");
  await expect(cli.sendCliTurn({ ...input, providerAccountId: "work" })).rejects.toThrow("account");
  expect(mocks.spawn).not.toHaveBeenCalled();
});

it("keeps the agent fixed per conversation and passes it to agy", async () => {
  const cli = await import("./antigravityCli");
  const turn = cli.sendCliTurn({ ...input, modelSettings: { antigravityAgent: "reviewer" } });
  await finishPrompt();
  await turn;
  expect(mocks.spawn.mock.calls[0][2]).toEqual(["acp", "--agent", "reviewer"]);
  await cli.stopCliSession("one");
  await expect(cli.sendCliTurn(input)).rejects.toThrow("fixed for this conversation");
  expect(mocks.spawn).toHaveBeenCalledTimes(1);
});

it("fails before spawning if a selected custom agent disappeared", async () => {
  const cli = await import("./antigravityCli");
  mocks.agents.mockResolvedValue([]);
  await expect(
    cli.sendCliTurn({ ...input, modelSettings: { antigravityAgent: "reviewer" } }),
  ).rejects.toThrow("unavailable");
  expect(mocks.spawn).not.toHaveBeenCalled();
});

it("publishes agy's slash commands for the composer", async () => {
  const cli = await import("./antigravityCli");
  const seen: string[][] = [];
  const unsubscribe = cli.subscribeCliCommands((_thread, commands) => seen.push(commands.map((command) => command.name)));
  const turn = cli.sendCliTurn(input);
  await waitForRequest("session/prompt");
  update("one", {
    sessionUpdate: "available_commands_update",
    availableCommands: [{ name: "compact", description: "Compact" }, { name: "goal", description: "Goal" }],
  });
  await finishPrompt();
  await turn;
  unsubscribe();
  expect(seen).toEqual([["compact", "goal"]]);
  expect(cli.cliSessionCommands("one")?.map((command) => command.name)).toEqual(["compact", "goal"]);
});
