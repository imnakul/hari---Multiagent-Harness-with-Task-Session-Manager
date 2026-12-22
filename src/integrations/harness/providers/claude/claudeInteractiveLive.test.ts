import { describe, expect, it } from "vitest";
import {
  newSession,
  type Session,
} from "../../../../features/sessions/model/session";
import { applyHarnessEvents } from "../../core/apply";
import type { HarnessEvent } from "../../core/types";
import {
  agentStepEvent,
  dropLiveText,
  liveTextEvents,
  liveToolEndEvents,
  liveToolEvents,
} from "./claudeInteractiveLive";
import {
  interactiveTranscriptEvents,
  newTranscriptState,
  type TranscriptState,
} from "./claudeInteractiveProtocol";

/** One Claude turn: hooks and saved lines go in, the chat's blocks come out. */
function chat(state: TranscriptState = newTranscriptState()) {
  let session: Session = {
    ...newSession("claude", "/repo"),
    blocks: [{ id: "user", role: "user", text: "Help" }],
  };
  const all: HarnessEvent[] = [];
  let uuid = 0;
  const apply = (events: HarnessEvent[]): void => {
    all.push(...events);
    session = applyHarnessEvents(session, events);
  };
  const saved = (block: Record<string, unknown>): void =>
    apply(
      interactiveTranscriptEvents(
        JSON.stringify({
          type: "assistant",
          uuid: `row-${++uuid}`,
          message: { content: [block] },
        }),
        state,
      ),
    );
  return {
    state,
    show: (message_id: string, delta: string, final = false): void =>
      apply(liveTextEvents({ message_id, delta, final }, state.live)),
    tool: (tool_use_id: string, tool_name = "Read"): void =>
      apply(
        liveToolEvents(
          { tool_use_id, tool_name, tool_input: { file_path: "/repo/a.ts" } },
          state.live,
          state.tools,
        ),
      ),
    savedText: (text: string): void => saved({ type: "text", text }),
    savedThinking: (thinking: string): void =>
      saved({ type: "thinking", thinking }),
    savedTool: (id: string, name = "Read"): void =>
      saved({ type: "tool_use", id, name, input: { file_path: "/repo/a.ts" } }),
    finish: (): void =>
      apply([...dropLiveText(state.live), { type: "message.completed" }]),
    /** What the chat shows below the user's message. */
    rows: (): string[] =>
      session.blocks
        .slice(1)
        .map((block) =>
          block.role === "tool"
            ? `tool:${block.tool?.callId}`
            : `${block.role}:${block.text}`,
        ),
    streaming: (): boolean => session.blocks.some((block) => block.streaming),
    /** What readers that only add up deltas get. */
    total: (): string =>
      all
        .flatMap((event) => (event.type === "message.delta" ? [event.text] : []))
        .join("|"),
  };
}

describe("live reply text (L-554)", () => {
  it("grows one block as Claude writes, then the saved text takes it over", () => {
    const turn = chat();
    turn.show("m1", "First line\n");
    expect(turn.rows()).toEqual(["assistant:First line\n"]);
    expect(turn.streaming()).toBe(true);
    turn.show("m1", "Second line\n", true);
    expect(turn.rows()).toEqual(["assistant:First line\nSecond line\n"]);
    expect(turn.streaming()).toBe(false);
    turn.savedText("First line\nSecond line");
    turn.finish();
    expect(turn.rows()).toEqual(["assistant:First line\nSecond line"]);
    expect(turn.total()).toBe("First line\nSecond line");
  });

  it("keeps text, tool and text in order when all are saved late", () => {
    const turn = chat();
    turn.show("m1", "Reading the file\n", true);
    turn.tool("t1");
    turn.show("m2", "It says hello\n");
    const expected = ["assistant:Reading the file", "tool:t1"];
    turn.savedThinking("Let me look");
    turn.savedText("Reading the file");
    turn.savedTool("t1");
    // The reply being written stays open while older records arrive.
    expect(turn.streaming()).toBe(true);
    turn.show("m2", "Bye\n", true);
    turn.savedThinking("Now answer");
    turn.savedText("It says hello\nBye");
    turn.finish();
    expect(turn.rows()).toEqual([
      "reasoning:Let me look",
      ...expected,
      "reasoning:Now answer",
      "assistant:It says hello\nBye",
    ]);
  });

  it("ignores hooks that arrive after their text was saved", () => {
    const turn = chat();
    turn.savedText("Done and dusted");
    turn.show("m1", "Done and\n");
    turn.show("m1", " dusted\n", true);
    turn.show("m2", "One\n");
    turn.savedText("One\nTwo");
    turn.show("m2", "Two\n", true);
    turn.show("m3", "Three\n", true);
    turn.savedText("Three");
    turn.finish();
    expect(turn.rows()).toEqual([
      "assistant:Done and dusted",
      "assistant:One\nTwo",
      "assistant:Three",
    ]);
  });

  it("puts saved text that never had a hook above what is still live", () => {
    const turn = chat();
    turn.show("m2", "The second reply\n", true);
    turn.savedText("A different first reply");
    turn.savedText("The second reply");
    turn.finish();
    expect(turn.rows()).toEqual([
      "assistant:A different first reply",
      "assistant:The second reply",
    ]);
  });

  it("recovers from a lost hook without showing the text twice", () => {
    const turn = chat();
    turn.show("m1", "A long enough opening line here\n");
    turn.show("m1", "third line\n", true);
    const text = "A long enough opening line here\nsecond line\nthird line";
    turn.savedText(text);
    turn.finish();
    expect(turn.rows()).toEqual([`assistant:${text}`]);
  });

  it("removes live text a finished turn never saved, and shows no blank rows", () => {
    const turn = chat();
    turn.show("m1", "\n", true);
    expect(turn.rows()).toEqual([]);
    turn.show("m2", "Discarded draft\n", true);
    turn.savedText("The real reply");
    turn.finish();
    expect(turn.rows()).toEqual(["assistant:The real reply"]);
  });

  it("shows one row per tool call, and none for a question form", () => {
    const turn = chat();
    turn.tool("t1");
    turn.tool("t1");
    turn.savedTool("t1");
    turn.tool("t1");
    turn.tool("q1", "AskUserQuestion");
    expect(turn.rows()).toEqual(["tool:t1"]);
  });

  it("does not repeat text the previous turn already showed", () => {
    const first = chat();
    first.show("m1", "Shown before the next prompt\n", true);
    const next = chat(newTranscriptState(first.state));
    next.savedText("Shown before the next prompt");
    next.savedText("New reply");
    expect(next.rows()).toEqual(["assistant:New reply"]);
  });

  it("changes nothing when Claude sends no hooks", () => {
    const turn = chat();
    turn.savedText("One");
    turn.savedTool("t1");
    turn.savedText("Two");
    turn.finish();
    expect(turn.rows()).toEqual(["assistant:One", "tool:t1", "assistant:Two"]);
  });
});

describe("how a call ended (L-559)", () => {
  const patch = [{ oldStart: 7, newStart: 7, lines: ["-a", "+b"] }];
  const end = (extra: Record<string, unknown> = {}) => ({
    hook_event_name: "PostToolUse",
    tool_use_id: "t1",
    duration_ms: 3100,
    ...extra,
  });
  function started(): TranscriptState {
    const state = newTranscriptState();
    liveToolEvents(
      { tool_use_id: "t1", tool_name: "Edit", tool_input: {} },
      state.live,
      state.tools,
    );
    return state;
  }
  const ends = (
    row: Record<string, unknown>,
    state = started(),
  ): HarnessEvent[] => liveToolEndEvents(row, state.live, state.tools);

  it("reports the time and the edit as applied", () => {
    expect(
      ends(end({ tool_response: { filePath: "/r/a.ts", structuredPatch: patch } })),
    ).toEqual([
      expect.objectContaining({
        type: "tool.updated",
        callId: "t1",
        status: "completed",
        durationMs: 3100,
        preview: expect.objectContaining({
          lines: [
            { kind: "del", text: "a", number: 7 },
            { kind: "add", text: "b", number: 7 },
          ],
        }),
      }),
    ]);
  });

  it("reports a failure with its reason", () => {
    expect(
      ends(end({ hook_event_name: "PostToolUseFailure", error: "No match" })),
    ).toEqual([
      expect.objectContaining({ status: "failed", detail: "No match" }),
    ]);
  });

  it.each([{ status: "async_launched" }, { backgroundTaskId: "b1" }])(
    "gives no time for work handed to the background: %o",
    (tool_response) => {
      expect(ends(end({ tool_response }))[0]).not.toHaveProperty("durationMs");
    },
  );

  it("ignores a call the chat does not show", () => {
    expect(ends(end(), newTranscriptState())).toEqual([]);
  });

  it("does not start an ended call again when it is saved", () => {
    const state = started();
    ends(end(), state);
    const row = (type: string, block: unknown, extra = {}): string =>
      JSON.stringify({ type, uuid: type, message: { content: [block] }, ...extra });
    const saved = interactiveTranscriptEvents(
      row("assistant", { type: "tool_use", id: "t1", name: "Edit", input: {} }),
      state,
    );
    expect(saved.some((event) => event.type === "tool.started")).toBe(false);
    const result = interactiveTranscriptEvents(
      row(
        "user",
        { type: "tool_result", tool_use_id: "t1", content: "ok" },
        { toolUseResult: { filePath: "/r/a.ts", structuredPatch: patch } },
      ),
      state,
    );
    expect(result).toContainEqual(
      expect.objectContaining({
        type: "tool.updated",
        callId: "t1",
        preview: expect.objectContaining({ additions: 1, deletions: 1 }),
      }),
    );
  });

  it("turns a subagent's call into a step of its run (L-560)", () => {
    const row = {
      tool_use_id: "s1",
      tool_name: "Read",
      tool_input: { file_path: "/r/a.ts" },
      agent_type: "Explore",
    };
    expect(
      agentStepEvent({ ...row, hook_event_name: "PreToolUse" }, "spawn"),
    ).toMatchObject({
      type: "agent.step",
      callId: "spawn",
      stepId: "s1",
      status: "in_progress",
      agentType: "Explore",
      detached: true,
      startedAt: expect.any(Number),
    });
    expect(
      agentStepEvent(
        { ...row, hook_event_name: "PostToolUse", duration_ms: 12 },
        "spawn",
      ),
    ).toMatchObject({ status: "completed", durationMs: 12 });
  });
});
