import fixture from "./fixtures/interactive-cli-2.1.301.json";
import { describe, expect, it } from "vitest";
import {
  canLaunchWithPrompt,
  composerShowsPaste,
  draftTailShowsPaste,
  interactiveTranscriptEvents,
  isClaudeInteractive,
  isEmptyInteractivePrompt,
  structuredClaude,
  newTranscriptState,
  type PromptScreen,
} from "./claudeInteractiveProtocol";
import {
  mergeModelSettings,
  resolveModel,
} from "../../../../features/sessions/model/models";

const screen: PromptScreen = {
  before: "❯ ",
  after: "",
  afterIsDim: false,
  above: "────────────────────",
  below: "────────────────────",
  screen: "? for shortcuts",
};

describe("canLaunchWithPrompt", () => {
  it("accepts ordinary messages, matching validate_launch_prompt in Rust", () => {
    expect(canLaunchWithPrompt("first line\nsecond line")).toBe(true);
    expect(canLaunchWithPrompt('Fix the "login" bug, please')).toBe(true);
  });
  it.each([
    "",
    "   ",
    "purge",
    "-p say hi",
    "  --help me",
    "/clear the screen",
    "tab\there",
    "escape \u001b[2J now",
    "carriage\r\nreturn",
    "word ".repeat(4000),
  ])("keeps the paste path for %j", (text) => {
    expect(canLaunchWithPrompt(text)).toBe(false);
  });
});

describe("interactive input safety", () => {
  it("requires a framed, empty native input at the cursor", () => {
    expect(isEmptyInteractivePrompt(screen)).toBe(true);
    expect(
      isEmptyInteractivePrompt({
        ...screen,
        after: "Try asking about a file",
        afterIsDim: true,
      }),
    ).toBe(true);
    for (const change of [
      { before: "❯ unfinished" },
      { after: "unfinished" },
      { above: "" },
      { below: "" },
      { before: "> " },
    ]) {
      expect(isEmptyInteractivePrompt({ ...screen, ...change })).toBe(false);
    }
  });
  it.each([
    "Enter to select",
    "Esc to cancel",
    "Do you trust this folder?",
    "Select a model",
    "esc to interrupt",
    "Type to search",
  ])("does not send into %s", (menu) => {
    expect(isEmptyInteractivePrompt({ ...screen, screen: menu })).toBe(false);
  });
  it("keeps the selected Claude transport through model settings normalization", () => {
    expect(isClaudeInteractive()).toBe(false);
    const settings = mergeModelSettings(
      resolveModel("claude", "claude:sonnet-5"),
      { claudeExecution: "interactive", effort: "medium" },
    );
    expect(settings.claudeExecution).toBe("interactive");
    expect(isClaudeInteractive(settings)).toBe(true);
  });
});

describe("native JSONL rendering", () => {
  it("renders the reply captured from a real interactive CLI turn", () => {
    const state = newTranscriptState();
    const events = fixture.transcript.flatMap((row) =>
      interactiveTranscriptEvents(JSON.stringify(row), state),
    );
    expect(events.filter((event) => event.type === "message.delta")).toEqual([
      {
        type: "message.delta",
        text: "Local fixture reply. No external model was contacted.",
      },
    ]);
  });
  it("deduplicates snapshots, tools, tool results and request-level usage", () => {
    const state = newTranscriptState();
    const row = {
      type: "assistant",
      uuid: "a",
      message: {
        id: "api-a",
        model: "claude-sonnet-5",
        content: [{ type: "text", text: "Hello" }],
        usage: { input_tokens: 10, output_tokens: 2 },
      },
    };
    expect(interactiveTranscriptEvents(JSON.stringify(row), state)).toEqual(
      expect.arrayContaining([{ type: "message.delta", text: "Hello" }]),
    );
    expect(interactiveTranscriptEvents(JSON.stringify(row), state)).toEqual([]);
    row.message.content[0].text = "Hello again";
    expect(interactiveTranscriptEvents(JSON.stringify(row), state)).toEqual([
      { type: "message.delta", text: " again" },
    ]);
    const tool = {
      type: "assistant",
      uuid: "b",
      message: {
        id: "api-b",
        model: "claude-sonnet-5",
        content: [
          {
            type: "tool_use",
            id: "read-1",
            name: "Read",
            input: { file_path: "/repo/test.ts" },
          },
        ],
        usage: { input_tokens: 20, output_tokens: 3 },
      },
    };
    const events = interactiveTranscriptEvents(JSON.stringify(tool), state);
    expect(events.filter((e) => e.type === "tool.started")).toHaveLength(1);
    expect(events.find((e) => e.type === "usage")).toMatchObject({
      turn: { input: 30, output: 5 },
    });
    expect(interactiveTranscriptEvents(JSON.stringify(tool), state)).toEqual(
      [],
    );
    const result = JSON.stringify({
      type: "user",
      uuid: "c",
      message: {
        content: [
          { type: "tool_result", tool_use_id: "read-1", content: "done" },
        ],
      },
    });
    expect(interactiveTranscriptEvents(result, state)).toEqual([
      {
        type: "tool.updated",
        callId: "read-1",
        status: "completed",
        detail: "done",
      },
    ]);
    expect(interactiveTranscriptEvents(result, state)).toEqual([]);
  });
  it("rejects malformed complete lines and ignores sidechain content and user echoes", () => {
    const state = newTranscriptState();
    for (const row of [
      JSON.stringify({
        type: "assistant",
        isSidechain: true,
        uuid: "x",
        message: { content: [{ type: "text", text: "child" }] },
      }),
      JSON.stringify({
        type: "user",
        uuid: "u",
        message: { content: [{ type: "text", text: "prompt" }] },
      }),
    ]) {
      expect(interactiveTranscriptEvents(row, state)).toEqual([]);
    }
    expect(() => interactiveTranscriptEvents("{broken", state)).toThrow(
      "invalid complete JSONL",
    );
  });
});

describe("interactive live checklist (L-441)", () => {
  const toolUse = (uuid: string, id: string, name: string, input: unknown) =>
    JSON.stringify({
      type: "assistant",
      uuid,
      message: { content: [{ type: "tool_use", id, name, input }] },
    });
  const toolResult = (uuid: string, id: string, content: string) =>
    JSON.stringify({
      type: "user",
      uuid,
      message: {
        content: [{ type: "tool_result", tool_use_id: id, content }],
      },
    });
  const taskEvents = (events: ReturnType<typeof interactiveTranscriptEvents>) =>
    events.filter((event) => event.type === "tasks.updated");

  it("emits the TodoWrite list when the call starts", () => {
    const state = newTranscriptState();
    const events = interactiveTranscriptEvents(
      toolUse("a", "t1", "TodoWrite", {
        todos: [
          { content: "Plan", status: "completed" },
          { content: "Build", status: "in_progress" },
        ],
      }),
      state,
    );
    expect(taskEvents(events)).toEqual([
      {
        type: "tasks.updated",
        items: [
          { text: "Plan", status: "completed" },
          { text: "Build", status: "in_progress" },
        ],
      },
    ]);
  });

  it("builds the list from TaskCreate results and TaskUpdate calls", () => {
    const state = newTranscriptState();
    expect(
      taskEvents(
        interactiveTranscriptEvents(
          toolUse("a", "c1", "TaskCreate", { subject: "Write tests" }),
          state,
        ),
      ),
    ).toEqual([]);
    expect(
      taskEvents(
        interactiveTranscriptEvents(
          toolResult("b", "c1", "Task #1 created successfully: Write tests"),
          state,
        ),
      ),
    ).toEqual([
      {
        type: "tasks.updated",
        key: "claude-tasks",
        authoritative: true,
        items: [{ id: "1", text: "Write tests", status: "pending" }],
      },
    ]);
    interactiveTranscriptEvents(
      toolUse("c", "u1", "TaskUpdate", { taskId: "1", status: "in_progress" }),
      state,
    );
    const updated = taskEvents(
      interactiveTranscriptEvents(toolResult("d", "u1", "Updated task #1"), state),
    );
    expect(updated).toHaveLength(1);
    expect(updated[0]).toMatchObject({
      items: [{ id: "1", status: "in_progress" }],
    });
  });

  it("ignores a failed TaskCreate and a repeated result", () => {
    const state = newTranscriptState();
    interactiveTranscriptEvents(
      toolUse("a", "c1", "TaskCreate", { subject: "X" }),
      state,
    );
    const failed = JSON.stringify({
      type: "user",
      uuid: "b",
      message: {
        content: [
          { type: "tool_result", tool_use_id: "c1", is_error: true, content: "no" },
        ],
      },
    });
    expect(taskEvents(interactiveTranscriptEvents(failed, state))).toEqual([]);
    expect(state.claudeTasks.size).toBe(0);
  });
});

describe("composerShowsPaste", () => {
  it("accepts any drawn paste but not the lone typed letter or a hint", () => {
    const text = "Reply with just OK";
    expect(composerShowsPaste("Reply with just OK", text)).toBe(true);
    expect(composerShowsPaste("Reply with\n  just OK", text)).toBe(true);
    expect(composerShowsPaste("R[Pasted text #1 +4 lines]", text)).toBe(true);
    // The letter typed outside the bracketed paste arrived; the paste did not.
    expect(composerShowsPaste("R", text)).toBe(false);
    expect(composerShowsPaste("", text)).toBe(false);
    expect(composerShowsPaste('Try "fix lint errors"', text)).toBe(false);
    expect(composerShowsPaste("Q", "Q")).toBe(true);
    expect(composerShowsPaste("/compact", "/compact")).toBe(true);
    expect(composerShowsPaste("ह", "\n\t!हैलो")).toBe(false);
  });
});

describe("structuredClaude (L-541)", () => {
  it("turns a hidden Claude run back to Structured and leaves the rest", () => {
    expect(
      structuredClaude("claude", { claudeExecution: "interactive", effort: "high" }),
    ).toEqual({ claudeExecution: "structured", effort: "high" });
    const settings = { claudeExecution: "structured" };
    expect(structuredClaude("claude", settings)).toBe(settings);
    const codex = { claudeExecution: "interactive" };
    expect(structuredClaude("codex", codex)).toBe(codex);
  });
});

describe("draftTailShowsPaste (L-584)", () => {
  const text = Array.from({ length: 60 }, (_, i) => `line ${i + 1} of the message`).join("\n");
  const rows = text.split("\n").slice(25).map((line) => `  ${line}`);
  it("knows the end of a message taller than the screen", () => {
    expect(draftTailShowsPaste(rows, text)).toBe(true);
    expect(draftTailShowsPaste([...rows, "", "  "], text)).toBe(true);
  });
  it("rejects other text, and a screen that only repeats some of it", () => {
    expect(draftTailShowsPaste(["Allow this command?", "1. Yes, allow it", "2. No, go back"], text)).toBe(false);
    expect(draftTailShowsPaste([...rows, "Do you want to continue?"], text)).toBe(false);
    expect(draftTailShowsPaste(rows.slice(0, 2), text)).toBe(false);
    expect(draftTailShowsPaste([], text)).toBe(false);
  });
});
