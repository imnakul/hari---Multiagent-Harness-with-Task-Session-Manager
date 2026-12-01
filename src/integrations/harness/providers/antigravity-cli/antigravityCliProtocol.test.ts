import { describe, expect, it } from "vitest";
import {
  acpCommandsFromUpdate,
  acpModeId,
  acpPromptBlocks,
  acpSessionMissing,
  acpSpawnArgs,
  acpStartupError,
  acpTurnUsage,
  antigravityAcpEvents,
  cliAgentName,
  cliModels,
  cliModelSlug,
  cliPromptText,
  isAcpQuestion,
  nativeConversationId,
  questionFromPermission,
  reportArgs,
} from "./antigravityCliProtocol";
import { permissionRequestFromAcp } from "../antigravity/antigravityProtocol";
import {
  harnessSupportsAttachments,
  runtimeModeLabel,
  runtimeModesForHarness,
} from "../../../../features/sessions/model/session";

const id = "055a398f-db14-4c5f-abbb-1bf03f8120a7";
const LISTED = [
  "Fetching available models...",
  "gemini-3.8-flash-high\tGemini 3.8 Flash (High)",
  "gemini-3.8-flash-medium\tGemini 3.8 Flash (Medium)",
  "gemini-3.8-flash-low\tGemini 3.8 Flash (Low)",
  "claude-sonnet-4-6\tClaude Sonnet 4.6 (Thinking)",
  "gpt-oss-120b-medium\tGPT-OSS 120B (Medium)",
].join("\n");

describe("agy acp protocol (L-431)", () => {
  it("starts `agy acp`, adding --agent only for a named agent", () => {
    expect(acpSpawnArgs("default")).toEqual(["acp"]);
    expect(acpSpawnArgs("reviewer")).toEqual(["acp", "--agent", "reviewer"]);
  });

  it("rejects agent names that are paths or options", () => {
    expect(cliAgentName({ antigravityAgent: "reviewer" })).toBe("reviewer");
    expect(cliAgentName({})).toBe("default");
    for (const agent of ["../other", "--dangerously-skip-permissions", "bad name", ""]) {
      expect(() => cliAgentName({ antigravityAgent: agent })).toThrow("Invalid");
    }
  });

  it("maps every MonoCode mode to an agy mode; Plan wins", () => {
    expect(acpModeId("supervised")).toBe("default");
    expect(acpModeId("auto-accept-edits")).toBe("accept-edits");
    expect(acpModeId("auto")).toBe("auto");
    expect(acpModeId("full-access")).toBe("auto");
    expect(acpModeId("full-access", true)).toBe("plan");
  });

  it("offers all modes with their normal labels", () => {
    expect(runtimeModesForHarness("antigravity-cli")).toHaveLength(4);
    expect(runtimeModeLabel("auto", "antigravity-cli")).not.toBe("CLI policy");
    expect(harnessSupportsAttachments("antigravity-cli")).toBe(true);
  });

  it("accepts only UUID conversation IDs (old CLI chats resume as-is)", () => {
    expect(nativeConversationId(id)).toBe(id);
    expect(nativeConversationId("agy-acp:v1:one")).toBeUndefined();
  });

  it("sends images as image blocks and other files as paths", () => {
    const shot = {
      id: "a",
      name: "shot.png",
      mimeType: "image/png",
      kind: "image" as const,
      size: 4,
      data: "AAAA",
      path: "C:\\tmp\\shot.png",
    };
    const note = { id: "b", name: "Console", mimeType: "text/plain", kind: "file" as const, size: 4, text: "TypeError: x" };
    expect(acpPromptBlocks("look", [shot, note])).toEqual([
      { type: "text", text: "look\n\nTypeError: x" },
      { type: "image", mimeType: "image/png", data: "AAAA" },
    ]);
    // Without image support the saved path is sent instead.
    expect(acpPromptBlocks("look", [shot], false)).toEqual([
      { type: "text", text: `look\n\nAttached file (read from disk): ${JSON.stringify(shot.path)}` },
    ]);
    expect(acpPromptBlocks("", [shot])).toEqual([
      { type: "image", mimeType: "image/png", data: "AAAA" },
    ]);
  });

  it("turns agy tool calls into rows with real commands, paths and output", () => {
    const started = antigravityAcpEvents({
      update: {
        sessionUpdate: "tool_call",
        toolCallId: "t1",
        status: "pending",
        rawInput: { CommandLine: "npm test", Cwd: "/C:/repo" },
      },
    });
    expect(started[0]).toMatchObject({
      type: "tool.updated",
      callId: "t1",
      title: "npm test",
      kind: "execute",
    });
    const done = antigravityAcpEvents({
      update: {
        sessionUpdate: "tool_call_update",
        toolCallId: "t1",
        status: "completed",
        rawOutput: { output: "1 failed", exit_code: 1 },
      },
    });
    expect(done.find((event) => event.type === "tool.updated")).toMatchObject({
      status: "failed",
    });
    const read = antigravityAcpEvents({
      update: {
        sessionUpdate: "tool_call",
        toolCallId: "t2",
        kind: "read",
        title: "read_file",
        locations: [{ path: "/C:/repo/src/app.ts" }],
        rawInput: { Path: "/C:/repo/src/app.ts" },
      },
    });
    expect(JSON.stringify(read)).toContain("C:/repo/src/app.ts");
    expect(JSON.stringify(read)).not.toContain("/C:/");
  });

  it("reads per-turn usage from the prompt result", () => {
    expect(
      acpTurnUsage({
        stopReason: "end_turn",
        usage: { inputTokens: 120, outputTokens: 7, cachedReadTokens: 60, thoughtTokens: 3, totalTokens: 130 },
      }),
    ).toEqual({ input: 120, output: 7, total: 130, cachedInput: 60, reasoning: 3 });
    expect(acpTurnUsage({ stopReason: "end_turn" })).toBeUndefined();
    expect(acpTurnUsage({ usage: { inputTokens: -1, outputTokens: Infinity } })).toMatchObject({
      input: 0,
      output: 0,
    });
  });

  it("lists agy's slash commands, leaving reports to the CLI", () => {
    const commands = acpCommandsFromUpdate({
      update: {
        sessionUpdate: "available_commands_update",
        availableCommands: [
          { name: "compact", description: "Compact context" },
          { name: "usage", description: "dup" },
          { name: "goal", description: "Set a goal", input: { hint: "goal text" } },
          { name: "compact", description: "dup" },
        ],
      },
    });
    expect(commands?.map((command) => command.name)).toEqual(["compact", "goal"]);
    expect(commands?.[1]).toMatchObject({ inputHint: "goal text", source: "antigravity-cli" });
    expect(acpCommandsFromUpdate({ update: { sessionUpdate: "agent_message_chunk" } })).toBeNull();
  });

  it("reads interaction permission requests as questions with their labels", () => {
    const params = {
      toolCall: { toolCallId: "interaction_1", title: "Which database?" },
      options: [
        { optionId: "pg", name: "Postgres", kind: "allow_once" },
        { optionId: "sqlite", name: "SQLite", kind: "allow_once" },
      ],
    };
    const request = permissionRequestFromAcp(params);
    expect(isAcpQuestion(request)).toBe(true);
    expect(questionFromPermission(request, params)).toMatchObject({
      id: "interaction_1",
      multiSelect: false,
      options: [
        { id: "pg", label: "Postgres" },
        { id: "sqlite", label: "SQLite" },
      ],
    });
    const tool = permissionRequestFromAcp({
      toolCall: { toolCallId: "call_1", title: "run" },
      options: [{ optionId: "allow", kind: "allow_once" }],
    });
    expect(isAcpQuestion(tool)).toBe(false);
  });

  it("tells a missing conversation apart from other failures", () => {
    expect(acpSessionMissing(new Error("session not found"))).toBe(true);
    expect(acpSessionMissing(new Error("rate limited"))).toBe(false);
    expect(acpStartupError(new Error("keyring is locked")).message).toContain("authentication");
  });

  it("keeps read-only reports outside the session", () => {
    expect(reportArgs("/usage")).toEqual(["--print", "/usage", "--print-timeout", "30s"]);
    expect(reportArgs("/models")).toEqual(["models"]);
    expect(reportArgs("hello")).toBeUndefined();
    expect(reportArgs("/compact")).toBeUndefined();
  });
});

describe("agy model catalog", () => {
  it("maps the Reasoning choice to the listed variant slug", () => {
    const models = cliModels(LISTED);
    expect(cliModelSlug("gemini-3.8-flash-high", "medium", models)).toBe("gemini-3.8-flash-medium");
    expect(cliModelSlug("gemini-3.8-flash-low", "high", models)).toBe("gemini-3.8-flash-high");
    expect(cliModelSlug("gemini-3.8-flash-high", undefined, models)).toBe("gemini-3.8-flash-high");
    expect(cliModelSlug("gpt-oss-120b-medium", "high", models)).toBe("gpt-oss-120b-medium");
    expect(cliModelSlug("gemini-3.8-flash-high", "low", [])).toBe("gemini-3.8-flash-high");
    expect(cliModelSlug("claude-sonnet-4-6", "high", models)).toBe("claude-sonnet-4-6");
  });

  it("groups reasoning variants into one model with a Reasoning setting", () => {
    const models = cliModels(LISTED);
    expect(models.map((model) => [model.id, model.name])).toEqual([
      ["antigravity-cli:gemini-3.8-flash-high", "Gemini 3.8 Flash"],
      ["antigravity-cli:claude-sonnet-4-6", "Claude Sonnet 4.6 (Thinking)"],
      ["antigravity-cli:gpt-oss-120b-medium", "GPT-OSS 120B (Medium)"],
    ]);
    expect(models[0].settings?.[0]).toMatchObject({
      id: "effort",
      value: "high",
      options: [{ value: "low" }, { value: "medium" }, { value: "high" }],
    });
  });

  it("folds the XHigh variant into Reasoning as Extra High (agy 1.5.21 list)", () => {
    const models = cliModels(
      [
        "Fetching available models...",
        "gemini-4-hydrogen-high\tGemini 4 Hydrogen (High)",
        "gemini-4-hydrogen-xhigh\tGemini 4 Hydrogen (XHigh)",
        "gemini-4-hydrogen-medium\tGemini 4 Hydrogen (Medium)",
        "gemini-4-hydrogen-low\tGemini 4 Hydrogen (Low)",
      ].join("\n"),
    );
    expect(models.map((model) => [model.id, model.name])).toEqual([
      ["antigravity-cli:gemini-4-hydrogen-high", "Gemini 4 Hydrogen"],
    ]);
    expect(models[0].settings?.[0].options).toEqual([
      { value: "low", label: "Low" },
      { value: "medium", label: "Medium" },
      { value: "high", label: "High" },
      { value: "xhigh", label: "Extra High" },
    ]);
    expect(cliModelSlug("gemini-4-hydrogen-high", "xhigh", models)).toBe("gemini-4-hydrogen-xhigh");
    expect(cliModelSlug("gemini-4-hydrogen-xhigh", "low", models)).toBe("gemini-4-hydrogen-low");
    // A chat saved on the old separate XHigh entry keeps running XHigh.
    expect(cliModelSlug("gemini-4-hydrogen-xhigh", undefined, models)).toBe("gemini-4-hydrogen-xhigh");
  });

  it("skips duplicates and headers in `agy models` output", () => {
    expect(
      cliModels(
        "Model  Name\ngemini-3.8-flash-high     Gemini 3.8 Flash (High)\ngemini-3.8-flash-high     duplicate\n",
      ),
    ).toMatchObject([
      { id: "antigravity-cli:gemini-3.8-flash-high", harness: "antigravity-cli", nativeId: "gemini-3.8-flash-high" },
    ]);
  });
});

describe("cliPromptText (L-209)", () => {
  it("sends files as saved paths and text notes as their text", () => {
    const shot = { id: "a", name: "shot.png", mimeType: "image/png", kind: "image" as const, size: 4, path: "C:\\tmp\\shot.png" };
    const note = { id: "b", name: "Console", mimeType: "text/plain", kind: "file" as const, size: 4, text: "TypeError: x" };
    expect(cliPromptText("fix it", [shot, note])).toBe(
      `fix it\n\nAttached file (read from disk): ${JSON.stringify(shot.path)}\n\nTypeError: x`,
    );
    expect(cliPromptText("plain")).toBe("plain");
  });

  it("refuses a file with no saved copy instead of dropping it", () => {
    const lost = { id: "c", name: "lost.png", mimeType: "image/png", kind: "image" as const, size: 4 };
    expect(() => cliPromptText("look", [lost])).toThrow("no local file path");
  });
});
