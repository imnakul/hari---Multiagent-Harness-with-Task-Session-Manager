import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  HarnessNeedsAttentionError,
  PromptNotSentError,
  type SendTurnInput,
  type HarnessEvent,
} from "../../core/types";
import { appendUser, applyHarnessEvent, stopStreaming } from "../../core/apply";
import { noteClaudeMcpChanged } from "./claudeMcpGeneration";
import type { NativeMenu } from "./claudeInteractiveMenu";
import { newSession } from "../../../../features/sessions/model/session";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  isTauri: vi.fn(() => true),
  headless: vi.fn(() => false),
  resolve: vi.fn(async () => ({ path: "/fake/claude" })),
  ready: vi.fn(() => true),
  owner: false,
  inputAge: null as number | null,
  starts: [] as Record<string, unknown>[],
  hooks: [] as Record<string, unknown>[],
  lines: [] as string[],
  parked: false,
  sends: [] as string[],
  sendError: false,
  /** Send succeeds but Claude never fires UserPromptSubmit. */
  silentSend: false,
  /** Pastes Claude discards (it shows an empty prompt instead). */
  dropPastes: 0,
  /** Claude's input box as MonoCode reads it from the screen. */
  draft: "" as string | null,
  /** Rows of a draft taller than the screen (no box in view). */
  tail: null as string[] | null,
  submits: [] as string[],
  outputAge: 1000,
  /** What the backend reports about native output after a paste (L-133). */
  settle: undefined as "quiet" | "noisy" | undefined,
  /** Backend phase reported by poll instead of the hook-derived one. */
  phase: undefined as string | undefined,
  /** Claude's own menu on screen, and the keys the chat pressed in it. */
  menu: null as NativeMenu | null,
  menuKeys: [] as string[],
  /** What Claude does once a menu choice is entered. */
  onMenuEnter: undefined as (() => void) | undefined,
  seq: 0,
  exit: undefined as ((code: number | null) => void) | undefined,
}));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: mocks.invoke,
  isTauri: mocks.isTauri,
}));
vi.mock("../../core/child", () => ({
  hasHeadlessChildBackend: mocks.headless,
  resolveClaudeBinary: mocks.resolve,
}));
vi.mock("./claudeInteractiveTerminal", () => ({
  createInteractiveTerminal: async (
    _id: string,
    onExit: (code: number | null) => void,
  ) => {
    mocks.exit = onExit;
    return {
      get owner(): boolean {
        return mocks.owner;
      },
      set owner(value: boolean) {
        mocks.owner = value;
      },
      ready: mocks.ready,
      composer: () => mocks.draft,
      draftTail: () => mocks.tail,
      menu: () => mocks.menu,
      pressMenuKey: async (key: string): Promise<void> => {
        mocks.menuKeys.push(key);
        if (!mocks.menu) return;
        if (key === "enter") {
          mocks.menu = null;
          mocks.onMenuEnter?.();
        } else
          mocks.menu = {
            ...mocks.menu,
            selected: mocks.menu.selected + (key === "down" ? 1 : -1),
          };
      },
      inspect: () => ({
        reason: mocks.ready() ? "ready" : "prompt-mismatch",
        receivedBytes: 20,
        outputAgeMs: mocks.outputAge,
        inputAgeMs: mocks.inputAge,
        inputOwner: mocks.owner,
      }),
      reclaim: vi.fn(async (): Promise<void> => {
        // Like the real terminal: only an empty, idle prompt hands input back.
        if (!mocks.ready()) throw new Error("Return to the empty Claude prompt first");
        mocks.owner = false;
      }),
      dispose: vi.fn(),
      writing: false,
      stopped: false,
      started: vi.fn(),
    };
  },
}));
const {
  sendInteractiveClaude,
  stopInteractiveClaude,
  forgetInteractiveClaude,
  bindInteractiveClaude,
  replyInteractiveClaude,
  hasInteractiveClaude,
  interactiveClaudeDiagnostics,
  interactiveClaudeExternalTurn,
  returnInteractiveClaudeToChat,
  parkInteractiveClaude,
  allowInteractiveAttachmentReads,
} = await import("./claudeInteractive");

let events: HarnessEvent[];
let onAccepted: ReturnType<typeof vi.fn>;
function input(overrides: Partial<SendTurnInput> = {}): SendTurnInput {
  return {
    sessionId: "interactive-test",
    cwd: "/repo",
    model: "claude:sonnet-5",
    modelSettings: { claudeExecution: "interactive", effort: "medium" },
    runtimeMode: "supervised",
    text: "first line\nsecond line",
    onEvent: (event): void => {
      events.push(event);
    },
    onAccepted,
    ...overrides,
  };
}
async function settle(): Promise<void> {
  await vi.advanceTimersByTimeAsync(250);
}
async function waitFor(predicate: () => boolean): Promise<void> {
  for (let i = 0; i < 12 && !predicate(); i++) await settle();
  expect(predicate()).toBe(true);
}
/**
 * Start Claude with a one-word send, which still pastes, so the test's send
 * pastes into a running Claude (a send that starts Claude passes its prompt
 * on the launch command instead).
 */
async function running(): Promise<void> {
  const turn = sendInteractiveClaude(input({ text: "warmup" }));
  await waitFor(() => onAccepted.mock.calls.length === 1);
  finish();
  await vi.advanceTimersByTimeAsync(1000);
  await turn;
  mocks.sends = [];
  mocks.submits = [];
  onAccepted.mockClear();
}
function hook(
  hook_event_name: string,
  extra: Record<string, unknown> = {},
): void {
  mocks.hooks.push({ hook_event_name, bridgeId: ++mocks.seq, ...extra });
}
function finish(): void {
  hook("Stop", { background_tasks: [], session_crons: [] });
}

beforeEach(() => {
  vi.useFakeTimers();
  events = [];
  onAccepted = vi.fn();
  mocks.owner = false;
  mocks.inputAge = null;
  mocks.sendError = false;
  mocks.settle = undefined;
  mocks.silentSend = false;
  mocks.dropPastes = 0;
  mocks.draft = "";
  mocks.tail = null;
  mocks.submits = [];
  mocks.outputAge = 1000;
  mocks.phase = undefined;
  mocks.menu = null;
  mocks.menuKeys = [];
  mocks.onMenuEnter = undefined;
  mocks.seq = 0;
  mocks.starts = [];
  mocks.hooks = [];
  mocks.lines = [];
  mocks.parked = false;
  mocks.sends = [];
  mocks.ready.mockReturnValue(true);
  mocks.isTauri.mockReturnValue(true);
  mocks.headless.mockReturnValue(false);
  mocks.resolve.mockReset().mockResolvedValue({ path: "/fake/claude" });
  mocks.invoke.mockReset();
  mocks.invoke.mockImplementation(
    async (command: string, args: Record<string, unknown>) => {
      if (command === "claude_interactive_start") {
        const start = args.input as Record<string, unknown>;
        mocks.starts.push(start);
        // Real CLI 2.1.301 does not emit an HTTP SessionStart hook.
        // A launch prompt is submitted by Claude itself once its input is ready.
        const prompt = start.prompt as { text: string } | undefined;
        if (prompt && !mocks.silentSend)
          hook("UserPromptSubmit", { prompt: prompt.text });
      }
      if (command === "claude_interactive_poll") {
        const rows = mocks.hooks.splice(0);
        const last = rows.at(-1)?.hook_event_name;
        return {
          phase:
            mocks.phase ?? (last === "UserPromptSubmit" ? "busy" : "ready"),
          terminalOwner: mocks.owner,
          events: rows,
          sequence: mocks.seq,
          lines: mocks.lines.splice(0),
          more: false,
        };
      }
      if (command === "claude_interactive_send") {
        mocks.sends.push(String(args.text));
        if (mocks.sendError) throw new Error("IPC disconnected after write");
        mocks.draft = mocks.dropPastes-- > 0 ? "" : String(args.text);
        return mocks.settle;
      }
      if (command === "claude_interactive_submit") {
        mocks.submits.push(String(args.action));
        const pasted = mocks.sends.at(-1)!;
        if (args.action === "repaste")
          mocks.draft = mocks.dropPastes-- > 0 ? "" : pasted;
        if (args.action === "enter" && mocks.draft && !mocks.silentSend) {
          mocks.draft = "";
          hook("UserPromptSubmit", { prompt: pasted });
        }
      }
      if (command === "claude_interactive_park") return mocks.parked;
      if (command === "claude_interactive_attachments")
        return ["/saved/one.txt"];
      return undefined;
    },
  );
});
afterEach(async () => {
  await forgetInteractiveClaude("interactive-test");
  vi.useRealTimers();
});

describe("interactive turn delivery", () => {
  it("honors Stop while binary discovery is still pending", async () => {
    let release: (value: { path: string }) => void = () => undefined;
    mocks.resolve.mockImplementationOnce(
      () =>
        new Promise<{ path: string }>((resolve) => {
          release = resolve;
        }),
    );
    const turn = sendInteractiveClaude(input()).catch(
      (error: unknown) => error,
    );
    await waitFor(() => mocks.resolve.mock.calls.length === 1);
    await stopInteractiveClaude("interactive-test");
    release({ path: "/fake/claude" });
    expect(String(await turn)).toContain("cancelled");
    expect(mocks.starts).toHaveLength(0);
    expect(mocks.sends).toHaveLength(0);
  });

  it("does not send if Stop races the backend spawn acknowledgement", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const original = mocks.invoke.getMockImplementation()!;
    mocks.invoke.mockImplementation(
      async (command: string, args: Record<string, unknown>) => {
        if (command === "claude_interactive_start") await gate;
        return original(command, args);
      },
    );
    const turn = sendInteractiveClaude(input()).catch(
      (error: unknown) => error,
    );
    await waitFor(() =>
      mocks.invoke.mock.calls.some(
        ([command]) => command === "claude_interactive_start",
      ),
    );
    await stopInteractiveClaude("interactive-test");
    release();
    expect(String(await turn)).toContain("cancelled");
    expect(mocks.sends).toHaveLength(0);
  });

  it("passes the first message on Claude's command line instead of pasting it", async () => {
    const turn = sendInteractiveClaude(
      input({
        text: "Tabbed\tline\nsecond line",
        diagnostic: { submissionId: "submission-1" },
      }),
    );
    await waitFor(() => onAccepted.mock.calls.length === 1);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
    expect(mocks.starts[0]).toMatchObject({
      resume: false,
      prompt: {
        submissionId: "submission-1",
        text: "Tabbed    line\nsecond line",
      },
      trustFolder: true,
    });
    expect(mocks.sends).toEqual([]);
    expect(mocks.submits).toEqual([]);
    // Claude is running now, so the next message pastes.
    const next = sendInteractiveClaude(input({ text: "follow up" }));
    await waitFor(() => onAccepted.mock.calls.length === 2);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await next;
    expect(mocks.starts).toHaveLength(1);
    expect(mocks.sends).toEqual(["follow up"]);
  });
  it("sends a context note as text in the prompt, not as a saved file (L-410)", async () => {
    const note = {
      id: "note-1",
      name: "Page feedback: 1 item",
      mimeType: "application/x-monocode-context",
      kind: "file" as const,
      size: 20,
      text: "1. asdas\r\n\telement: <span>",
    };
    const turn = sendInteractiveClaude(
      input({ text: "Fix this", attachments: [note] }),
    );
    await waitFor(() => onAccepted.mock.calls.length === 1);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
    expect(mocks.starts[0].prompt.text).toBe(
      'Fix this\n\n<attached_note name="Page feedback: 1 item">\n1. asdas\n    element: <span>\n</attached_note>',
    );
    expect(
      mocks.invoke.mock.calls.some(
        ([command]) => command === "claude_interactive_attachments",
      ),
    ).toBe(false);
  });
  describe("a send with attachments to a running Claude", () => {
    const screenshot = {
      id: "shot",
      kind: "image" as const,
      name: "screen.png",
      mimeType: "image/png",
      size: 1,
      data: "AA==",
    };
    /** Runs `during` while the attachments are being saved. */
    function whileSaving(during: () => void): void {
      const original = mocks.invoke.getMockImplementation()!;
      mocks.invoke.mockImplementation(
        async (command: string, args: Record<string, unknown>) => {
          if (command === "claude_interactive_attachments") during();
          return original(command, args);
        },
      );
    }
    it("waits for a redraw still arriving after the files are saved", async () => {
      await running();
      whileSaving(() => {
        mocks.ready.mockReturnValue(false);
        setTimeout(() => mocks.ready.mockReturnValue(true), 600);
      });
      const turn = sendInteractiveClaude(
        input({ text: "Look at this", attachments: [screenshot] }),
      );
      await waitFor(() => onAccepted.mock.calls.length === 1);
      finish();
      await vi.advanceTimersByTimeAsync(1000);
      await turn;
      expect(mocks.sends.join("")).toContain('"screen.png": "/saved/one.txt"');
    });
    it("still stops at once when the native terminal takes input, and records why", async () => {
      await running();
      whileSaving(() => {
        mocks.owner = true;
      });
      const turn = sendInteractiveClaude(
        input({ text: "Look at this", attachments: [screenshot] }),
      );
      const failed = expect(turn).rejects.toThrow(
        "Claude changed state while saving attachments. No prompt was sent.",
      );
      await settle();
      await failed;
      expect(mocks.sends).toEqual([]);
      expect(
        events.some(
          (event) =>
            event.type === "diagnostic.lifecycle" &&
            event.operation === "interactive-readiness-attachments",
        ),
      ).toBe(true);
    });
  });
  it.each(["hello", "--help me"])(
    "pastes a first message Claude could read as an option or subcommand (%s)",
    async (text) => {
      const turn = sendInteractiveClaude(input({ text }));
      await waitFor(() => onAccepted.mock.calls.length === 1);
      finish();
      await vi.advanceTimersByTimeAsync(1000);
      await turn;
      expect(mocks.starts[0].prompt).toBeUndefined();
      expect(mocks.sends).toEqual([text]);
    },
  );
  it("leaves the folder trust dialog to Claude when the setting is off", async () => {
    vi.stubGlobal("localStorage", {
      getItem: (key: string) =>
        key === "monocode.interactiveFolderTrust" ? "false" : null,
    });
    try {
      const turn = sendInteractiveClaude(input());
      await waitFor(() => onAccepted.mock.calls.length === 1);
      finish();
      await vi.advanceTimersByTimeAsync(1000);
      await turn;
      expect(mocks.starts[0].trustFolder).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("names a waiting startup dialog when Claude never submits the launch prompt", async () => {
    mocks.silentSend = true;
    const turn = sendInteractiveClaude(input()).catch(
      (error: unknown) => error,
    );
    await vi.advanceTimersByTimeAsync(44_000);
    expect(onAccepted).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);
    const error = await turn;
    expect(error).toBeInstanceOf(HarnessNeedsAttentionError);
    expect(String(error)).toContain("trust this folder");
    expect(String(error)).toContain("do not resend");
    expect(mocks.sends).toEqual([]);
    expect(hasInteractiveClaude("interactive-test")).toBe(true);
  });
  describe("Claude's own menus (L-563)", () => {
    const RESUME: NativeMenu = {
      prompt: "This session is 5h old.",
      options: [
        { label: "Resume from summary" },
        { label: "Resume full session as-is" },
        { label: "Don't ask me again" },
      ],
      selected: 0,
    };
    const asked = (): Extract<HarnessEvent, { type: "question.asked" }> => {
      const event = events.find((item) => item.type === "question.asked");
      if (event?.type !== "question.asked") throw new Error("Nothing was asked");
      return event;
    };
    const resolved = (): HarnessEvent[] =>
      events.filter((event) => event.type === "question.resolved");
    const answer = (option: string): Promise<void> =>
      replyInteractiveClaude("interactive-test", asked().requestId, "allow", {
        kind: "answered",
        answers: { menu: [option] },
      });

    it("asks in the chat, enters the choice and lets the message go on", async () => {
      mocks.silentSend = true;
      mocks.menu = RESUME;
      mocks.onMenuEnter = (): void =>
        hook("UserPromptSubmit", { prompt: input().text });
      const turn = sendInteractiveClaude(input());
      await waitFor(() => events.some((item) => item.type === "question.asked"));
      expect(asked().questions).toEqual([
        {
          id: "menu",
          prompt: "This session is 5h old.",
          multiSelect: false,
          allowCustom: false,
          options: [
            { id: "0", label: "Resume from summary" },
            { id: "1", label: "Resume full session as-is" },
            { id: "2", label: "Don't ask me again" },
          ],
        },
      ]);
      // Time spent deciding is not Claude failing to pick up the message.
      await vi.advanceTimersByTimeAsync(120_000);
      expect(mocks.menuKeys).toEqual([]);
      void answer("1");
      await waitFor(() => onAccepted.mock.calls.length === 1);
      expect(mocks.menuKeys).toEqual(["down", "enter"]);
      expect(mocks.owner).toBe(false);
      await settle();
      expect(resolved()).toMatchObject([{ decision: "answered" }]);
      finish();
      await vi.advanceTimersByTimeAsync(1000);
      await turn;
      expect(mocks.sends).toEqual([]);
    });
    it("asks when a running Claude shows a menu instead of its prompt", async () => {
      await running();
      mocks.menu = { ...RESUME, selected: 2 };
      mocks.ready.mockImplementation(() => !mocks.menu);
      const turn = sendInteractiveClaude(input());
      await waitFor(() => events.some((item) => item.type === "question.asked"));
      await vi.advanceTimersByTimeAsync(60_000);
      void answer("0");
      await waitFor(() => onAccepted.mock.calls.length === 1);
      expect(mocks.menuKeys).toEqual(["up", "up", "enter"]);
      expect(mocks.sends).toHaveLength(1);
      finish();
      await vi.advanceTimersByTimeAsync(1000);
      await turn;
    });
    it("closes the question when it is answered in the terminal", async () => {
      mocks.silentSend = true;
      mocks.menu = RESUME;
      const turn = sendInteractiveClaude(input());
      await waitFor(() => events.some((item) => item.type === "question.asked"));
      mocks.menu = null;
      hook("UserPromptSubmit", { prompt: input().text });
      await vi.advanceTimersByTimeAsync(2500);
      expect(resolved()).toMatchObject([{ decision: "cancelled" }]);
      expect(mocks.menuKeys).toEqual([]);
      finish();
      await vi.advanceTimersByTimeAsync(1000);
      await turn;
    });
    it("points to the terminal when the question is skipped, pressing nothing", async () => {
      mocks.silentSend = true;
      mocks.menu = RESUME;
      const turn = sendInteractiveClaude(input()).catch(
        (error: unknown) => error,
      );
      await waitFor(() => events.some((item) => item.type === "question.asked"));
      void replyInteractiveClaude(
        "interactive-test",
        asked().requestId,
        "allow",
        { kind: "skipped" },
      );
      await settle();
      expect(await turn).toBeInstanceOf(HarnessNeedsAttentionError);
      expect(resolved()).toMatchObject([{ decision: "skipped" }]);
      expect(mocks.menuKeys).toEqual([]);
    });
    it("closes the question when Claude is stopped", async () => {
      mocks.silentSend = true;
      mocks.menu = RESUME;
      const turn = sendInteractiveClaude(input()).catch(
        (error: unknown) => error,
      );
      await waitFor(() => events.some((item) => item.type === "question.asked"));
      await stopInteractiveClaude("interactive-test");
      await settle();
      expect(await turn).toBeInstanceOf(Error);
      expect(resolved()).toMatchObject([{ decision: "cancelled" }]);
    });
  });
  it.each(["first line\nsecond line", "Tabbed\tline\n\tIndented"])(
    "submits multiline input once and confirms native tab expansion (%s)",
    async (text) => {
      await running();
      const turn = sendInteractiveClaude(input({ text }));
      await waitFor(() => mocks.sends.length === 1);
      await settle();
      expect(onAccepted).toHaveBeenCalledTimes(1);
      finish();
      await vi.advanceTimersByTimeAsync(1000);
      await turn;
      expect(mocks.sends).toEqual([text.replaceAll("\t", "    ")]);
      expect(mocks.starts[0]).toMatchObject({
        resume: false,
        model: "claude-sonnet-5",
        effort: "medium",
        thinkingDisplay: "summarized",
        permissionMode: "default",
      });
      expect(
        events.some((event) => event.type === "session.providerBound"),
      ).toBe(true);
    },
  );
  it("launches Claude with the chat's reasoning display (L-266)", async () => {
    const turn = sendInteractiveClaude(
      input({
        text: "warmup",
        modelSettings: {
          claudeExecution: "interactive",
          effort: "medium",
          claudeThinkingDisplay: "highlights",
        },
      }),
    );
    await waitFor(() => onAccepted.mock.calls.length === 1);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
    expect(mocks.starts[0]).toMatchObject({ thinkingDisplay: "highlights" });
  });
  it("does not retry an uncertain write while Claude's prompt is not empty", async () => {
    await running();
    mocks.sendError = true;
    const turn = sendInteractiveClaude(input()).catch(
      (error: unknown) => error,
    );
    await waitFor(() => mocks.sends.length === 1);
    expect(String(await turn)).toContain("unconfirmed");
    expect(await turn).toBeInstanceOf(HarnessNeedsAttentionError);
    // It may have arrived, so the chat must not offer it as "Not sent".
    expect(await turn).not.toBeInstanceOf(PromptNotSentError);
    expect(hasInteractiveClaude("interactive-test")).toBe(true);
    mocks.ready.mockReturnValue(false);
    const refused = await sendInteractiveClaude(input()).catch(
      (error: unknown) => error,
    );
    expect(String(refused)).toContain("unconfirmed");
    expect(refused).toBeInstanceOf(PromptNotSentError);
    expect(mocks.sends).toHaveLength(1);
    expect(mocks.starts).toHaveLength(1);
    expect(onAccepted).not.toHaveBeenCalled();
  });
  it("sends the next message by itself once Claude's prompt is empty again (L-584)", async () => {
    await running();
    mocks.sendError = true;
    await sendInteractiveClaude(input()).catch(() => undefined);
    mocks.sendError = false;
    const turn = sendInteractiveClaude(input({ text: "next one" }));
    await waitFor(() => onAccepted.mock.calls.length === 1);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
    expect(mocks.sends).toEqual(["first line\nsecond line", "next one"]);
  });
  it("reads a message taller than the terminal by its last rows (L-584)", async () => {
    await running();
    const text = Array.from({ length: 90 }, (_, i) => `step ${i} of the plan`).join("\n");
    mocks.dropPastes = 1; // No box in view, so nothing to read there.
    const turn = sendInteractiveClaude(input({ text }));
    await waitFor(() => mocks.sends.length === 1);
    mocks.draft = null;
    await vi.advanceTimersByTimeAsync(1000);
    expect(mocks.submits).toEqual([]);
    mocks.tail = text.split("\n").slice(50);
    await waitFor(() => mocks.submits.length === 1);
    expect(mocks.submits).toEqual(["enter"]);
    hook("UserPromptSubmit", { prompt: text });
    await waitFor(() => onAccepted.mock.calls.length === 1);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
  });
  it("starts Claude afresh when an unsent message still sits in its prompt (L-584)", async () => {
    await running();
    const text = "first line\nsecond line";
    mocks.outputAge = 0; // Never settles, so Enter is never pressed.
    const failed = sendInteractiveClaude(input({ text })).catch(
      (error: unknown) => error,
    );
    await vi.advanceTimersByTimeAsync(21000);
    expect(await failed).toBeInstanceOf(PromptNotSentError);
    expect(mocks.submits).toEqual([]);
    mocks.ready.mockReturnValue(false);
    const again = sendInteractiveClaude(input({ text }));
    await waitFor(() => onAccepted.mock.calls.length === 1);
    expect(mocks.starts).toHaveLength(2);
    expect(mocks.starts[1]).toMatchObject({ resume: true, prompt: { text } });
    mocks.ready.mockReturnValue(true);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await again;
  });
  it("counts a message whose image paths Claude turned into images as delivered (L-584)", async () => {
    await running();
    const text = 'also, remove those "C:\\shots\\a 1.png" C:\\shots\\b.png';
    mocks.silentSend = true;
    const turn = sendInteractiveClaude(input({ text }));
    await waitFor(() => mocks.submits.length === 1);
    hook("UserPromptSubmit", { prompt: "a[Image #1] [Image #2] lso, remove those " });
    await waitFor(() => onAccepted.mock.calls.length === 1);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
    expect(events.some((event) => event.type === "externalTurn.started")).toBe(false);
  });
  it("sends again after Return to chat confirms the terminal was reviewed", async () => {
    await running();
    mocks.sendError = true;
    await sendInteractiveClaude(input()).catch(() => undefined);
    mocks.sendError = false;
    // Before the review, a resend still names the way out and pastes nothing.
    mocks.ready.mockReturnValue(false);
    await expect(sendInteractiveClaude(input())).rejects.toThrow(
      "Return to chat",
    );
    expect(mocks.sends).toHaveLength(1);
    mocks.ready.mockReturnValue(true);
    await returnInteractiveClaudeToChat("interactive-test");
    const turn = sendInteractiveClaude(input({ text: "reviewed" }));
    await waitFor(() => onAccepted.mock.calls.length === 1);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
    expect(mocks.sends).toEqual(["first line\nsecond line", "reviewed"]);
  });
  it("Return to chat recovers a send Claude never acknowledged", async () => {
    await running();
    mocks.silentSend = true;
    const turn = sendInteractiveClaude(input()).catch(
      (error: unknown) => error,
    );
    await waitFor(() => mocks.sends.length === 1);
    mocks.phase = "sending";
    await vi.advanceTimersByTimeAsync(1000);
    // The send is still awaiting acknowledgement, so Return to chat waits.
    await expect(
      returnInteractiveClaudeToChat("interactive-test"),
    ).rejects.toThrow("Wait for the native conversation");
    await vi.advanceTimersByTimeAsync(15000);
    expect(String(await turn)).toContain("unconfirmed");
    // The mocked terminal skips the backend, which hands the phase back to ready.
    mocks.phase = undefined;
    await returnInteractiveClaudeToChat("interactive-test");
    mocks.silentSend = false;
    const next = sendInteractiveClaude(input({ text: "again" }));
    await waitFor(() => onAccepted.mock.calls.length === 1);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await next;
    expect(mocks.sends).toEqual(["first line\nsecond line", "again"]);
  });
  it("Return to chat works after observation stopped mid-turn", async () => {
    await running();
    const turn = sendInteractiveClaude(input()).catch(
      (error: unknown) => error,
    );
    await waitFor(() => onAccepted.mock.calls.length === 1);
    const backend = mocks.invoke.getMockImplementation()!;
    mocks.invoke.mockImplementation(async (command: string, args) => {
      if (command === "claude_interactive_poll")
        throw new Error("transcript read failed");
      return backend(command, args);
    });
    await vi.advanceTimersByTimeAsync(1000);
    expect(String(await turn)).toContain("Interactive observation stopped");
    // The turn finished in the terminal; the GUI's phase is still "busy".
    mocks.invoke.mockImplementation(backend);
    await returnInteractiveClaudeToChat("interactive-test");
    const next = sendInteractiveClaude(input({ text: "again" }));
    await waitFor(() => onAccepted.mock.calls.length === 2);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await next;
  });
  it("presses Enter only once Claude's prompt shows the paste", async () => {
    await running();
    mocks.dropPastes = 1;
    mocks.outputAge = 0; // Claude is still drawing (or stalled): wait, never repaste.
    const turn = sendInteractiveClaude(input());
    await waitFor(() => mocks.sends.length === 1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(mocks.submits).toEqual([]);
    mocks.draft = "first line\n  second line"; // The stall ends with the paste drawn.
    mocks.outputAge = 1000;
    await waitFor(() => onAccepted.mock.calls.length === 1);
    expect(mocks.submits).toEqual(["enter"]);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
  });
  it("presses Enter on noisy output once the prompt holds the paste still (L-133)", async () => {
    await running();
    mocks.settle = "noisy";
    mocks.outputAge = 0; // An animated status line keeps the screen busy.
    mocks.draft = "first line";
    const turn = sendInteractiveClaude(input());
    await waitFor(() => mocks.sends.length === 1);
    // The paste is still being drawn: the draft keeps changing.
    mocks.draft = "first line\n  sec";
    await vi.advanceTimersByTimeAsync(1000);
    mocks.draft = "first line\n  second line";
    await vi.advanceTimersByTimeAsync(1000);
    expect(mocks.submits).toEqual([]);
    await waitFor(() => onAccepted.mock.calls.length === 1);
    expect(mocks.submits).toEqual(["enter"]);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
    expect(events.some((event) => event.type === "session.error")).toBe(false);
  });
  it("never presses Enter on busy output the backend saw go quiet, however still the prompt is", async () => {
    await running();
    mocks.settle = "quiet";
    mocks.outputAge = 0;
    const turn = sendInteractiveClaude(input()).catch(
      (error: unknown) => error,
    );
    await waitFor(() => mocks.sends.length === 1);
    await vi.advanceTimersByTimeAsync(21000);
    expect(String(await turn)).toContain("unconfirmed");
    expect(mocks.submits).toEqual([]);
  });
  it("pastes once more when Claude redraws an empty prompt after dropping the paste", async () => {
    await running();
    mocks.dropPastes = 1;
    mocks.outputAge = 2000;
    const turn = sendInteractiveClaude(input());
    await waitFor(() => onAccepted.mock.calls.length === 1);
    expect(mocks.submits).toEqual(["repaste", "enter"]);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
    expect(events.some((event) => event.type === "session.error")).toBe(false);
  });
  it("reports a twice-dropped paste as not sent and keeps chat usable", async () => {
    await running();
    mocks.dropPastes = 2;
    mocks.outputAge = 2000;
    const turn = sendInteractiveClaude(input()).catch(
      (error: unknown) => error,
    );
    await vi.advanceTimersByTimeAsync(5000);
    expect(String(await turn)).toContain("nothing was sent");
    expect(mocks.submits).toEqual(["repaste", "abort"]);
    expect(onAccepted).not.toHaveBeenCalled();
    // No fault and no Return to chat: the next send goes straight through.
    const next = sendInteractiveClaude(input({ text: "again" }));
    await waitFor(() => onAccepted.mock.calls.length === 1);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await next;
    expect(mocks.sends).toEqual(["first line\nsecond line", "again"]);
  });
  it("presses Enter again, twice at most, while the paste stays unsubmitted", async () => {
    await running();
    mocks.silentSend = true;
    const turn = sendInteractiveClaude(input()).catch(
      (error: unknown) => error,
    );
    await vi.advanceTimersByTimeAsync(16000);
    expect(String(await turn)).toContain("unconfirmed");
    expect(mocks.submits).toEqual(["enter", "enter", "enter"]);
    expect(mocks.sends).toHaveLength(1);
  });
  it("Return to chat refuses while the prompt holds a draft", async () => {
    await running();
    mocks.sendError = true;
    await sendInteractiveClaude(input()).catch(() => undefined);
    mocks.ready.mockReturnValue(false);
    await expect(
      returnInteractiveClaudeToChat("interactive-test"),
    ).rejects.toThrow();
    mocks.sendError = false;
    await expect(sendInteractiveClaude(input())).rejects.toThrow("unconfirmed");
    expect(mocks.sends).toHaveLength(1);
  });
  it.each([
    "plain",
    "native",
    "native-with-attachments",
    "native-with-text-attachment",
  ] as const)(
    "keeps a folded paste in its original GUI turn and times the complete response (%s)",
    async (format) => {
      await running();
      vi.setSystemTime(1_000);
      const text =
        "Students list page\nCheck the pagination controls and ranking.\nSee the attached screenshot.";
      const attachments: SendTurnInput["attachments"] =
        format === "native-with-attachments" ||
        format === "native-with-text-attachment"
          ? [
              {
                id: "screen",
                kind: format === "native-with-attachments" ? "image" : "file",
                name:
                  format === "native-with-attachments"
                    ? "screen.png"
                    : "notes.txt",
                mimeType:
                  format === "native-with-attachments"
                    ? "image/png"
                    : "text/plain",
                size: 1,
                data: "AA==",
              },
            ]
          : undefined;
      const submitted = attachments
        ? `${text}\n\nRead these attached files using your tools:\n"${attachments[0].name}": "/saved/one.txt"`
        : text;
      let session = appendUser(
        newSession("claude", "/repo"),
        text,
        attachments,
      );
      let endedAt = 0;
      const original = mocks.invoke.getMockImplementation()!;
      mocks.invoke.mockImplementation(
        async (command: string, args: Record<string, unknown>) => {
          if (command === "claude_interactive_send") {
            mocks.sends.push(String(args.text));
            return;
          }
          return original(command, args);
        },
      );
      const turn = sendInteractiveClaude(
        input({
          text,
          attachments,
          onEvent: (event): void => {
            events.push(event);
            session = applyHarnessEvent(session, event);
          },
        }),
      ).then(
        () => {
          endedAt = Date.now();
          session = stopStreaming(session);
        },
        (error: unknown) => {
          session = stopStreaming(session);
          return error;
        },
      );
      await waitFor(() => mocks.sends.length === 1);
      await vi.advanceTimersByTimeAsync(8_000);
      hook("UserPromptSubmit", {
        prompt: `S\n\n<pasted_content id="7f52">\n${submitted.slice(1)}\n${format === "plain" ? "</pasted_content>" : '</pasted_content id="7f52">\n'}`,
      });
      await waitFor(() => onAccepted.mock.calls.length === 1);
      expect(session.blocks[0]).toMatchObject({ text, startedAt: 1_000 });
      expect(session.blocks[0].durationMs).toBeUndefined();
      mocks.lines.push(
        JSON.stringify({
          type: "assistant",
          uuid: "long-paste-reply",
          message: { content: [{ type: "text", text: "One " }] },
        }),
      );
      await settle();
      expect(session.blocks.at(-1)?.text).toBe("One ");
      expect(session.blocks[0].durationMs).toBeUndefined();
      await vi.advanceTimersByTimeAsync(8_000);
      mocks.lines.push(
        JSON.stringify({
          type: "assistant",
          uuid: "long-paste-reply",
          message: { content: [{ type: "text", text: "One complete reply" }] },
        }),
      );
      finish();
      await vi.advanceTimersByTimeAsync(1_000);
      expect(await turn).toBeUndefined();
      expect(mocks.sends).toEqual([submitted]);
      expect(onAccepted).toHaveBeenCalledTimes(1);
      expect(
        events.filter((event) => event.type === "externalTurn.started"),
      ).toEqual([]);
      expect(
        session.blocks.filter((block) => block.role === "user"),
      ).toHaveLength(1);
      expect(
        session.blocks
          .filter((block) => block.role === "assistant")
          .map((block) => block.text),
      ).toEqual(["One complete reply"]);
      expect(session.blocks[0]).toMatchObject({
        text,
        startedAt: 1_000,
        durationMs: endedAt - 1_000,
      });
      expect(session.blocks[0].durationMs).toBeGreaterThan(16_000);
      expect(session.blocks[0].attachments).toEqual(attachments);
      expect(session.busy).toBe(false);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(session.blocks[0].durationMs).toBe(endedAt - 1_000);
    },
  );
  it("still refuses a native paste whose expanded body differs from the pending prompt", async () => {
    await running();
    const text = "create a branch\nDiscuss first";
    const original = mocks.invoke.getMockImplementation()!;
    mocks.invoke.mockImplementation(
      async (command: string, args: Record<string, unknown>) => {
        if (command === "claude_interactive_send") {
          mocks.sends.push(String(args.text));
          hook("UserPromptSubmit", {
            prompt:
              'c\n\n<pasted_content id="faa9">\nreate a worktree\nDiscuss first\n</pasted_content>',
          });
          return;
        }
        return original(command, args);
      },
    );
    const turn = sendInteractiveClaude(input({ text })).catch(
      (error: unknown) => error,
    );
    await waitFor(() => mocks.sends.length === 1);
    await settle();
    expect(String(await turn)).toContain("different input");
    expect(onAccepted).not.toHaveBeenCalled();
    expect(mocks.sends).toEqual([text]);
  });
  it("counts a doubled first letter from a repaste as delivered, not different input (L-187)", async () => {
    await running();
    const text = "create a branch\nDiscuss first";
    const original = mocks.invoke.getMockImplementation()!;
    mocks.invoke.mockImplementation(
      async (command: string, args: Record<string, unknown>) => {
        if (command === "claude_interactive_send") {
          mocks.sends.push(String(args.text));
          hook("UserPromptSubmit", {
            prompt:
              'cc\n\n<pasted_content id="faa9">\nreate a branch\nDiscuss first\n</pasted_content>',
          });
          return;
        }
        return original(command, args);
      },
    );
    const turn = sendInteractiveClaude(input({ text })).catch(
      (error: unknown) => error,
    );
    await waitFor(() => mocks.sends.length === 1);
    await settle();
    expect(onAccepted).toHaveBeenCalledTimes(1);
    expect(String(await Promise.race([turn, Promise.resolve("pending")]))).not.toContain(
      "different input",
    );
  });
  it("does not submit into a menu or terminal draft", async () => {
    await running();
    mocks.ready.mockReturnValue(false);
    const turn = sendInteractiveClaude(input()).catch(
      (error: unknown) => error,
    );
    await vi.advanceTimersByTimeAsync(21000);
    expect(String(await turn)).toContain("No prompt was sent");
    expect(mocks.sends).toHaveLength(0);
    expect(await turn).toBeInstanceOf(HarnessNeedsAttentionError);
    expect(hasInteractiveClaude("interactive-test")).toBe(true);
    expect(
      interactiveClaudeDiagnostics("interactive-test")?.lastBlocked,
    ).toMatchObject({
      phase: "ready",
      terminal: { reason: "prompt-mismatch" },
    });
    expect(events).toContainEqual(
      expect.objectContaining({
        type: "diagnostic.lifecycle",
        operation: "interactive-readiness",
      }),
    );
    expect(
      mocks.invoke.mock.calls.some(
        ([command]) => command === "claude_interactive_stop",
      ),
    ).toBe(false);
    // After setup is completed, retry reuses the existing process once.
    mocks.ready.mockReturnValue(true);
    expect(
      interactiveClaudeDiagnostics("interactive-test")?.current.terminal.reason,
    ).toBe("ready");
    expect(
      interactiveClaudeDiagnostics("interactive-test")?.lastBlocked?.terminal
        .reason,
    ).toBe("prompt-mismatch");
    const retry = sendInteractiveClaude(input());
    await waitFor(() => onAccepted.mock.calls.length === 1);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await retry;
    expect(mocks.starts).toHaveLength(1);
    expect(mocks.sends).toHaveLength(1);
  });
  it("reports native exit immediately instead of masking it with a readiness timeout", async () => {
    mocks.ready.mockReturnValue(false);
    const turn = sendInteractiveClaude(input()).catch(
      (error: unknown) => error,
    );
    await waitFor(() => mocks.starts.length === 1);
    mocks.exit?.(7);
    await settle();
    expect(String(await turn)).toContain("exited (code 7)");
    expect(mocks.sends).toHaveLength(0);
  });
  it("takes input back from an idle, empty native prompt and sends", async () => {
    await running();
    mocks.owner = true;
    const turn = sendInteractiveClaude(input());
    await waitFor(() => onAccepted.mock.calls.length === 1);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
    expect(mocks.owner).toBe(false);
    expect(mocks.sends).toHaveLength(1);
  });
  it("does not take input back before a fresh keystroke has redrawn the prompt", async () => {
    await running();
    mocks.owner = true;
    mocks.inputAge = 200;
    await expect(sendInteractiveClaude(input())).rejects.toThrow(
      "Return to chat",
    );
    expect(mocks.owner).toBe(true);
    expect(mocks.sends).toHaveLength(0);
  });
  it("says why a private chat or an orchestration lead can't run Interactive (L-543)", async () => {
    await expect(sendInteractiveClaude(input({ ephemeral: true }))).rejects.toThrow(
      "Private chats can't run Interactive",
    );
    await expect(sendInteractiveClaude(input({ leadsAgents: true }))).rejects.toThrow(
      "An orchestration lead can't run Interactive yet",
    );
    expect(mocks.sends).toHaveLength(0);
  });
  it("still requires Return to chat while the native terminal holds a draft", async () => {
    await running();
    mocks.owner = true;
    mocks.ready.mockReturnValue(false);
    await expect(sendInteractiveClaude(input())).rejects.toThrow(
      "Return to chat",
    );
    expect(mocks.owner).toBe(true);
    expect(mocks.sends).toHaveLength(0);
  });
  it("stops before native resume when model settings change", async () => {
    const first = sendInteractiveClaude(input());
    await waitFor(() => onAccepted.mock.calls.length === 1);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await first;
    const nativeId = mocks.starts[0].nativeId;
    const second = sendInteractiveClaude(input({ model: "claude:opus-5-5" }));
    await waitFor(() => onAccepted.mock.calls.length === 2);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await second;
    expect(mocks.starts[1]).toMatchObject({
      resume: true,
      nativeId,
      model: "claude-opus-5-5",
      prompt: { text: "first line\nsecond line" },
    });
    expect(mocks.sends).toEqual([]);
    const calls = mocks.invoke.mock.calls.map(([command]) => command);
    expect(calls.indexOf("claude_interactive_stop")).toBeLessThan(
      calls.lastIndexOf("claude_interactive_start"),
    );
  });
  it("restarts on the same conversation after MCP servers change", async () => {
    const first = sendInteractiveClaude(input());
    await waitFor(() => onAccepted.mock.calls.length === 1);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await first;
    const nativeId = mocks.starts[0].nativeId;
    noteClaudeMcpChanged();
    const second = sendInteractiveClaude(input());
    await waitFor(() => onAccepted.mock.calls.length === 2);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await second;
    expect(mocks.starts).toHaveLength(2);
    expect(mocks.starts[1]).toMatchObject({ resume: true, nativeId });
    expect(mocks.sends).toEqual([]);
  });
  it("fails remote/headless mode before launching a local process", async () => {
    mocks.headless.mockReturnValue(true);
    await expect(sendInteractiveClaude(input())).rejects.toThrow(
      "local desktop",
    );
    expect(mocks.starts).toHaveLength(0);
  });
  it("retains native identity after stop without summary transfer", async () => {
    bindInteractiveClaude("interactive-test", "saved-native", "/repo");
    const turn = sendInteractiveClaude(input());
    await waitFor(() => onAccepted.mock.calls.length === 1);
    expect(mocks.starts[0]).toMatchObject({
      resume: true,
      nativeId: "saved-native",
    });
    const failure = turn.catch((error: unknown) => error);
    await stopInteractiveClaude("interactive-test");
    expect(String(await failure)).toContain("stopped");
  });
  it("routes approvals by hook request identity and never sends chat as an answer", async () => {
    await running();
    const turn = sendInteractiveClaude(input());
    await waitFor(() => onAccepted.mock.calls.length === 1);
    hook("PermissionRequest", {
      tool_name: "Bash",
      tool_use_id: "tool-1",
      tool_input: { command: "echo hello" },
    });
    await settle();
    const approval = events.find(
      (event) => event.type === "approval.requested",
    );
    if (approval?.type !== "approval.requested") throw new Error("No approval");
    await replyInteractiveClaude(
      "interactive-test",
      approval.requestId,
      "allow",
    );
    expect(mocks.invoke).toHaveBeenCalledWith(
      "claude_interactive_reply",
      expect.objectContaining({
        requestId: approval.requestId,
        behavior: "allow",
      }),
    );
    expect(mocks.sends).toHaveLength(1);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
  });
  it("lets a helper read only its own saved attachments without asking (L-271)", async () => {
    await running();
    allowInteractiveAttachmentReads("interactive-test", true);
    const image = {
      id: "img",
      kind: "image" as const,
      name: "board.png",
      mimeType: "image/png",
      size: 1,
      data: "AA==",
    };
    const turn = sendInteractiveClaude(input({ attachments: [image] }));
    await waitFor(() => onAccepted.mock.calls.length === 1);
    hook("PermissionRequest", {
      tool_name: "Read",
      tool_use_id: "read-own",
      tool_input: { file_path: "\\saved\\ONE.txt" },
    });
    await settle();
    expect(mocks.invoke).toHaveBeenCalledWith(
      "claude_interactive_reply",
      expect.objectContaining({ behavior: "allow" }),
    );
    expect(events.some((event) => event.type === "approval.requested")).toBe(
      false,
    );
    hook("PermissionRequest", {
      tool_name: "Read",
      tool_use_id: "read-other",
      tool_input: { file_path: "/repo/.env" },
    });
    await settle();
    expect(
      events.filter((event) => event.type === "approval.requested"),
    ).toHaveLength(1);
    allowInteractiveAttachmentReads("interactive-test", false);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
  });
  it("answers AskUserQuestion through its PreToolUse hook without terminal text injection", async () => {
    await running();
    const turn = sendInteractiveClaude(input());
    await waitFor(() => onAccepted.mock.calls.length === 1);
    hook("PreToolUse", {
      tool_name: "AskUserQuestion",
      tool_input: {
        questions: [
          {
            question: "Which color?",
            header: "Color",
            options: [
              { label: "Blue", description: "Blue" },
              { label: "Green", description: "Green" },
            ],
            multiSelect: false,
          },
        ],
      },
    });
    await settle();
    const event = events.find((item) => item.type === "question.asked");
    if (event?.type !== "question.asked") throw new Error("No question");
    const question = event.questions[0];
    await replyInteractiveClaude("interactive-test", event.requestId, "allow", {
      kind: "answered",
      answers: { [question.id]: [question.options[0].id] },
    });
    expect(mocks.invoke).toHaveBeenCalledWith(
      "claude_interactive_reply",
      expect.objectContaining({
        updatedInput: expect.objectContaining({
          answers: { "Which color?": "Blue" },
        }),
      }),
    );
    expect(mocks.sends).toHaveLength(1);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
  });
  it("ends a failed native turn without treating it as a successful reply", async () => {
    await running();
    const turn = sendInteractiveClaude(input()).catch(
      (error: unknown) => error,
    );
    await waitFor(() => onAccepted.mock.calls.length === 1);
    hook("StopFailure", { error: "API request failed" });
    await settle();
    expect(String(await turn)).toContain("API request failed");
    expect(mocks.sends).toHaveLength(1);
  });
  it("sends the next prompt after Claude reports an API error", async () => {
    await running();
    const failed = sendInteractiveClaude(input()).catch(
      (error: unknown) => error,
    );
    await waitFor(() => onAccepted.mock.calls.length === 1);
    hook("StopFailure", { error: "Overloaded" });
    await settle();
    expect(await failed).toBeInstanceOf(HarnessNeedsAttentionError);
    const retry = sendInteractiveClaude(input({ text: "retry" }));
    await waitFor(() => onAccepted.mock.calls.length === 2);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await retry;
    expect(mocks.sends).toEqual(["first line\nsecond line", "retry"]);
  });
  it("shows Claude's usage-limit notice as an error, not a new turn (L-124)", async () => {
    await running();
    const failed = sendInteractiveClaude(input()).catch(
      (error: unknown) => error,
    );
    await waitFor(() => onAccepted.mock.calls.length === 1);
    // Real CLI: StopFailure, then a synthetic assistant record with the notice.
    hook("StopFailure", { error: "rate_limit" });
    mocks.lines.push(
      JSON.stringify({
        type: "assistant",
        uuid: "limit-notice",
        isApiErrorMessage: true,
        error: "rate_limit",
        message: {
          model: "<synthetic>",
          content: [
            {
              type: "text",
              text: "You've hit your weekly limit · resets 10:30am (Asia/Kolkata)",
            },
          ],
        },
      }),
    );
    await settle();
    expect(await failed).toBeInstanceOf(HarnessNeedsAttentionError);
    await vi.advanceTimersByTimeAsync(3000);
    expect(events.filter((e) => e.type === "externalTurn.started")).toEqual([]);
    expect(events).toContainEqual({
      type: "session.error",
      message: "You've hit your weekly limit · resets 10:30am (Asia/Kolkata)",
    });
    expect(
      interactiveClaudeDiagnostics("interactive-test")?.current.externalTurn,
    ).toBe(false);
  });
});

describe("interactive observation and parking", () => {
  it("waits for the Stop hook's final reply when native JSONL flushes late", async () => {
    let finished = false;
    const turn = sendInteractiveClaude(input()).then(() => {
      finished = true;
    });
    await waitFor(() => onAccepted.mock.calls.length === 1);
    hook("Stop", {
      last_assistant_message: "Late final reply",
      background_tasks: [],
      session_crons: [],
    });
    await vi.advanceTimersByTimeAsync(3000);
    expect(finished).toBe(false);
    mocks.lines.push(
      JSON.stringify({
        type: "assistant",
        uuid: "late-final",
        message: { content: [{ type: "text", text: "Late final reply" }] },
      }),
    );
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
    expect(events.filter((e) => e.type === "externalTurn.started")).toEqual([]);
    expect(events).toContainEqual({
      type: "message.delta",
      text: "Late final reply",
    });
  });
  it("keeps the prompt's turn open through an auto-compact mid-turn", async () => {
    let finished = false;
    const turn = sendInteractiveClaude(input()).then(() => {
      finished = true;
    });
    await waitFor(() => onAccepted.mock.calls.length === 1);
    // Claude compacts on its own as the prompt lands, then keeps working.
    hook("PreCompact", { trigger: "auto" });
    hook("PostCompact", { trigger: "auto" });
    await vi.advanceTimersByTimeAsync(5000);
    expect(finished).toBe(false);
    mocks.lines.push(
      JSON.stringify({
        type: "assistant",
        uuid: "after-compact",
        message: { content: [{ type: "text", text: "Reply after compact" }] },
      }),
    );
    hook("Stop", {
      last_assistant_message: "Reply after compact",
      background_tasks: [],
      session_crons: [],
    });
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
    expect(events.filter((e) => e.type === "externalTurn.started")).toEqual([]);
    expect(events).toContainEqual({
      type: "message.delta",
      text: "Reply after compact",
    });
  });
  it("shows an auto-compact in the chat while it runs (L-265)", async () => {
    const turn = sendInteractiveClaude(input());
    await waitFor(() => onAccepted.mock.calls.length === 1);
    hook("PreCompact", { trigger: "auto" });
    await vi.advanceTimersByTimeAsync(1000);
    expect(events).toContainEqual({
      type: "status",
      key: "claude-compaction",
      text: "Compacting context…",
    });
    hook("PostCompact", { trigger: "auto" });
    await vi.advanceTimersByTimeAsync(1000);
    expect(events).toContainEqual({
      type: "status",
      key: "claude-compaction",
      text: "Compacted context",
    });
    expect(events).toContainEqual({ type: "context.stale" });
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
  });
  it("leaves the Compact button's own status alone (L-265)", async () => {
    await running();
    const turn = sendInteractiveClaude(input({ text: "/compact" }));
    await waitFor(() => mocks.sends.length === 1);
    hook("PreCompact", { trigger: "manual" });
    hook("PostCompact", { trigger: "manual" });
    await vi.advanceTimersByTimeAsync(3000);
    await turn;
    expect(
      events.some((e) => e.type === "status" && e.key === "claude-compaction"),
    ).toBe(false);
  });
  it("reports background tasks left running after the turn ends (L-265)", async () => {
    const turn = sendInteractiveClaude(input());
    await waitFor(() => onAccepted.mock.calls.length === 1);
    hook("PostToolUse", {
      tool_name: "Bash",
      tool_input: { command: "npm run dev", run_in_background: true },
      tool_response: { backgroundTaskId: "shell1" },
    });
    hook("Stop", {
      background_tasks: [
        {
          id: "mon1",
          type: "monitor",
          status: "running",
          description: "Wait for release run",
        },
        { id: "shell1", type: "shell", status: "running" },
        { id: "old", type: "shell", status: "completed" },
      ],
      session_crons: [],
    });
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
    expect(events).toContainEqual({
      type: "background.updated",
      tasks: ["npm run dev", "Wait for release run"],
    });
    // A todo-list task is not background work.
    hook("TaskCreated", { task_id: "todo1", task_subject: "Write tests" });
    const notification =
      "<task-notification>\n<task-id>mon1</task-id>\n<status>completed</status>\n</task-notification>";
    hook("UserPromptSubmit", { prompt: notification });
    mocks.lines.push(
      JSON.stringify({
        type: "user",
        uuid: "notification",
        message: { content: notification },
      }),
    );
    await vi.advanceTimersByTimeAsync(1000);
    expect(events.filter((e) => e.type === "background.updated").at(-1)).toEqual(
      { type: "background.updated", tasks: ["npm run dev"] },
    );
    await stopInteractiveClaude("interactive-test");
    expect(events.filter((e) => e.type === "background.updated").at(-1)).toEqual(
      { type: "background.updated", tasks: [] },
    );
  });
  it("still ends a /compact turn on PostCompact", async () => {
    await running();
    const turn = sendInteractiveClaude(input({ text: "/compact" }));
    await waitFor(() => mocks.sends.length === 1);
    hook("PreCompact", { trigger: "manual" });
    hook("PostCompact", { trigger: "manual" });
    await vi.advanceTimersByTimeAsync(3000);
    await turn;
    expect(events.some((event) => event.type === "session.error")).toBe(false);
  });
  async function idle(): Promise<void> {
    const turn = sendInteractiveClaude(input());
    await waitFor(() => onAccepted.mock.calls.length === 1);
    finish();
    await vi.advanceTimersByTimeAsync(3000);
    await turn;
  }
  it("retains an autonomous Stop before its transcript without UserPromptSubmit", async () => {
    await idle();
    hook("Stop", {
      last_assistant_message: "Automatic reply",
      background_tasks: [],
      session_crons: [],
    });
    await vi.advanceTimersByTimeAsync(3000);
    mocks.lines.push(
      JSON.stringify({
        type: "assistant",
        uuid: "late-automatic",
        message: { content: [{ type: "text", text: "Automatic reply" }] },
      }),
    );
    await vi.advanceTimersByTimeAsync(1000);
    expect(events).toContainEqual(
      expect.objectContaining({ type: "externalTurn.started" }),
    );
    expect(events).toContainEqual(
      expect.objectContaining({ type: "externalTurn.finished" }),
    );
    expect(
      interactiveClaudeDiagnostics("interactive-test")?.current.externalTurn,
    ).toBe(false);
  });
  async function externalTurn(): Promise<string> {
    await idle();
    mocks.lines.push(
      JSON.stringify({
        type: "assistant",
        uuid: "autonomous",
        message: { content: [{ type: "text", text: "Working on it" }] },
      }),
    );
    await vi.advanceTimersByTimeAsync(1000);
    const started = events.find((e) => e.type === "externalTurn.started");
    if (started?.type !== "externalTurn.started")
      throw new Error("No external turn");
    return started.turnId;
  }
  it("ends an open external turn when Claude is stopped (L-124)", async () => {
    const turnId = await externalTurn();
    await stopInteractiveClaude("interactive-test");
    expect(events).toContainEqual({ type: "externalTurn.finished", turnId });
  });
  it("ends an open external turn when a new prompt is typed in Claude (L-186)", async () => {
    const turnId = await externalTurn();
    hook("UserPromptSubmit", { prompt: "Typed in the terminal" });
    await vi.advanceTimersByTimeAsync(1000);
    expect(events).toContainEqual({ type: "externalTurn.finished", turnId });
    expect(interactiveClaudeExternalTurn("interactive-test")).not.toBe(turnId);
  });
  it("reports the external turn Claude is on (L-186)", async () => {
    const turnId = await externalTurn();
    expect(interactiveClaudeExternalTurn("interactive-test")).toBe(turnId);
    await stopInteractiveClaude("interactive-test");
    expect(interactiveClaudeExternalTurn("interactive-test")).toBeUndefined();
  });
  it("ends an open external turn when Claude's terminal exits (L-124)", async () => {
    const turnId = await externalTurn();
    mocks.exit?.(1);
    expect(events).toContainEqual({ type: "externalTurn.finished", turnId });
  });
  it("does not let an earlier Stop with no turn to finish fail the next prompt", async () => {
    await idle();
    // A Stop arriving after its turn already failed or finished has nothing to
    // complete. It must not end a prompt sent later, before its paste lands.
    finish();
    await vi.advanceTimersByTimeAsync(3000);
    const turn = sendInteractiveClaude(input({ text: "next" }));
    await waitFor(() => onAccepted.mock.calls.length === 2);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
    expect(events.some((event) => event.type === "session.error")).toBe(false);
  });
  it("suppresses ordinary idle notifications and preserves genuine attention", async () => {
    await idle();
    hook("Notification", {
      notification_type: "idle_prompt",
      message: "Claude is waiting for your input",
    });
    hook("Notification", {
      notification_type: "auth_success",
      message: "Sign-in complete",
    });
    await vi.advanceTimersByTimeAsync(1600);
    expect(events).not.toContainEqual({
      type: "status",
      text: "Claude is waiting for your input",
    });
    expect(events).toContainEqual({ type: "status", text: "Sign-in complete" });
  });
  it("slows idle polling, wakes immediately on send, and follows autonomous replies", async () => {
    await idle();
    const calls = (): number =>
      mocks.invoke.mock.calls.filter(
        ([cmd]) => cmd === "claude_interactive_poll",
      ).length;
    const before = calls();
    await vi.advanceTimersByTimeAsync(6000);
    expect(calls() - before).toBe(4);
    hook("SubagentStart", { agent_id: "agent-1" });
    await vi.advanceTimersByTimeAsync(1500);
    const active = calls();
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls() - active).toBe(5);
    hook("SubagentStop", { agent_id: "agent-1" });
    mocks.lines.push(
      JSON.stringify({
        type: "assistant",
        uuid: "automatic-1",
        message: {
          content: [{ type: "text", text: "Background work completed." }],
        },
      }),
    );
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    const start = events.findIndex((e) => e.type === "externalTurn.started");
    const text = events.findIndex(
      (e) =>
        e.type === "externalTurn.event" && e.event.type === "message.delta",
    );
    expect(start).toBeGreaterThan(-1);
    expect(text).toBeGreaterThan(start);
    expect(events).toContainEqual(
      expect.objectContaining({ type: "externalTurn.finished" }),
    );
    const count = calls();
    const next = sendInteractiveClaude(input({ text: "next" }));
    await vi.advanceTimersByTimeAsync(1);
    expect(calls()).toBeGreaterThan(count);
    await waitFor(() => onAccepted.mock.calls.length === 2);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await next;
  });
  it("keeps background completion from failing an accepted prompt during final drain", async () => {
    const turn = sendInteractiveClaude(input());
    await waitFor(() => onAccepted.mock.calls.length === 1);
    hook("Stop", {
      background_tasks: [{ id: "shell1", status: "running" }],
      session_crons: [],
    });
    const notification =
      "<task-notification>\n<task-id>shell1</task-id>\n<status>completed</status>\n</task-notification>";
    hook("UserPromptSubmit", { prompt: notification });
    hook("Stop", { background_tasks: [], session_crons: [] });
    mocks.lines.push(
      JSON.stringify({
        type: "assistant",
        uuid: "first-final",
        message: { content: [{ type: "text", text: "Initial reply" }] },
      }),
      JSON.stringify({
        type: "user",
        uuid: "notification",
        message: { content: notification },
      }),
      JSON.stringify({
        type: "assistant",
        uuid: "automatic-final",
        message: { content: [{ type: "text", text: "Background reply" }] },
      }),
    );
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
    expect(events).toContainEqual({
      type: "message.delta",
      text: "Initial reply",
    });
    expect(events).toContainEqual(
      expect.objectContaining({
        type: "externalTurn.event",
        event: { type: "message.delta", text: "Background reply" },
      }),
    );
    expect(events.some((event) => event.type === "session.error")).toBe(false);
    expect(onAccepted).toHaveBeenCalledTimes(1);
  });
  // Fork (L-572): the reply's own Stop may already leave the ended task out.
  it.each([
    ["an ended task", "<status>completed</status>"],
    ["a Monitor event", "<event>build failed</event>"],
  ])("keeps the chat open when %s reports as a reply ends", async (_name, body) => {
    const turn = sendInteractiveClaude(input());
    await waitFor(() => onAccepted.mock.calls.length === 1);
    hook("Stop", { background_tasks: [], session_crons: [] });
    const notification = `<task-notification>\n<task-id>shell1</task-id>\n${body}\n</task-notification>`;
    hook("UserPromptSubmit", { prompt: notification });
    mocks.lines.push(
      JSON.stringify({
        type: "assistant",
        uuid: "first-final",
        message: { content: [{ type: "text", text: "Initial reply" }] },
      }),
      JSON.stringify({
        type: "user",
        uuid: "notification",
        message: { content: notification },
      }),
      JSON.stringify({
        type: "assistant",
        uuid: "automatic-final",
        message: { content: [{ type: "text", text: "Background reply" }] },
      }),
    );
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
    expect(events).toContainEqual({
      type: "message.delta",
      text: "Initial reply",
    });
    expect(events).toContainEqual(
      expect.objectContaining({
        type: "externalTurn.event",
        event: { type: "message.delta", text: "Background reply" },
      }),
    );
    expect(events.some((event) => event.type === "session.error")).toBe(false);
  });
  it("ends an accepted turn instead of locking when another prompt follows it (L-572)", async () => {
    const turn = sendInteractiveClaude(input());
    await waitFor(() => onAccepted.mock.calls.length === 1);
    hook("UserPromptSubmit", { prompt: "Typed in the terminal" });
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
    expect(events.some((event) => event.type === "session.error")).toBe(false);
    expect(events).toContainEqual(
      expect.objectContaining({
        type: "externalTurn.started",
        text: "Typed in the terminal",
      }),
    );
  });
  it("keeps waiting for our prompt while Claude answers a background note first (L-572)", async () => {
    await idle();
    const original = mocks.invoke.getMockImplementation()!;
    const notification =
      "<task-notification>\n<task-id>shell1</task-id>\n<status>completed</status>\n</task-notification>";
    mocks.invoke.mockImplementation(
      async (command: string, args: Record<string, unknown>) => {
        if (command === "claude_interactive_send") {
          hook("UserPromptSubmit", { prompt: notification });
          mocks.silentSend = true;
        }
        return original(command, args);
      },
    );
    const turn = sendInteractiveClaude(input({ text: "next" }));
    await waitFor(() => mocks.sends.at(-1) === "next");
    await vi.advanceTimersByTimeAsync(3000);
    mocks.draft = ""; // Claude took the message and queued it.
    await vi.advanceTimersByTimeAsync(40_000);
    hook("Stop", { background_tasks: [], session_crons: [] });
    await vi.advanceTimersByTimeAsync(1000);
    hook("UserPromptSubmit", { prompt: "next" });
    await vi.advanceTimersByTimeAsync(1000);
    finish();
    await vi.advanceTimersByTimeAsync(3000);
    await turn;
    mocks.silentSend = false;
    expect(onAccepted).toHaveBeenCalledTimes(2);
    expect(events.some((event) => event.type === "session.error")).toBe(false);
  });
  it("explicit bulk idle Stop uses all safety gates without waiting for the auto-shutdown interval", async () => {
    await idle();
    mocks.parked = true;
    expect(await parkInteractiveClaude("interactive-test", 0, true)).toBe(true);
    expect(mocks.invoke).toHaveBeenCalledWith(
      "claude_interactive_park",
      expect.objectContaining({ minutes: 0, explicitIdleStop: true }),
    );
    expect(hasInteractiveClaude("interactive-test")).toBe(false);
  });
  it("parks after the configured idle interval and resumes the same native identity", async () => {
    mocks.parked = true;
    await idle();
    await vi.advanceTimersByTimeAsync(15 * 60000 + 2000);
    expect(hasInteractiveClaude("interactive-test")).toBe(false);
    const next = sendInteractiveClaude(input({ text: "after parking" }));
    await waitFor(() => onAccepted.mock.calls.length === 2);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await next;
    expect(mocks.starts[1]).toMatchObject({
      nativeId: mocks.starts[0].nativeId,
      resume: true,
    });
  });
  it.each([
    "subagent",
    "uncertain background",
    "draft",
    "terminal",
    "question",
  ])("does not park with %s", async (reason) => {
    mocks.parked = true;
    await idle();
    if (reason === "subagent") hook("SubagentStart", { agent_id: "busy" });
    if (reason === "uncertain background")
      hook("PreToolUse", {
        tool_name: "Bash",
        tool_input: { run_in_background: true },
      });
    if (reason === "draft") mocks.ready.mockReturnValue(false);
    if (reason === "terminal") mocks.owner = true;
    if (reason === "question")
      hook("PreToolUse", { tool_name: "AskUserQuestion", tool_input: {} });
    await vi.advanceTimersByTimeAsync(16 * 60000);
    expect(
      mocks.invoke.mock.calls.some(
        ([cmd]) => cmd === "claude_interactive_park",
      ),
    ).toBe(false);
    expect(hasInteractiveClaude("interactive-test")).toBe(true);
  });
  it("does not restart for model changes or compact while background work owns context", async () => {
    await idle();
    const sent = mocks.sends.length;
    hook("SubagentStart", { agent_id: "still-working" });
    await vi.advanceTimersByTimeAsync(1600);
    const stops = mocks.invoke.mock.calls.filter(
      ([cmd]) => cmd === "claude_interactive_stop",
    ).length;
    await expect(
      sendInteractiveClaude(input({ cwd: "/other" })),
    ).rejects.toThrow("background");
    await expect(
      sendInteractiveClaude(input({ text: "/compact" })),
    ).rejects.toThrow("background work");
    expect(
      mocks.invoke.mock.calls.filter(
        ([cmd]) => cmd === "claude_interactive_stop",
      ),
    ).toHaveLength(stops);
    expect(mocks.sends).toHaveLength(sent);
  });
  it("sends on the running settings while a background task runs, then switches once it ends (L-365)", async () => {
    await idle();
    hook("PostToolUse", {
      tool_name: "Bash",
      tool_input: { command: "coderabbit review", description: "coderabbit review", run_in_background: true },
      tool_response: { backgroundTaskId: "bg1" },
    });
    await vi.advanceTimersByTimeAsync(1600);
    expect(events).toContainEqual({ type: "background.updated", tasks: ["coderabbit review"] });
    const stops = () =>
      mocks.invoke.mock.calls.filter(([cmd]) => cmd === "claude_interactive_stop").length;
    const before = stops();
    const turn = sendInteractiveClaude(input({ model: "claude:opus-5-5", text: "while it runs" }));
    await waitFor(() => onAccepted.mock.calls.length === 2);
    hook("Stop", {
      background_tasks: [{ id: "bg1", type: "shell", status: "running", description: "coderabbit review" }],
      session_crons: [],
    });
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
    expect(stops()).toBe(before);
    expect(mocks.starts).toHaveLength(1);
    expect(
      events.some(
        (event) =>
          event.type === "status" &&
          event.text.includes("coderabbit review") &&
          event.text.includes("(sonnet-5 · medium)"),
      ),
    ).toBe(true);
    finish();
    await vi.advanceTimersByTimeAsync(1600);
    expect(events.at(-1)).toEqual({ type: "background.updated", tasks: [] });
    const next = sendInteractiveClaude(input({ model: "claude:opus-5-5", text: "after it ends" }));
    await waitFor(() => mocks.starts.length === 2);
    expect(stops()).toBe(before + 1);
    expect(mocks.starts[1].model).toContain("opus");
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await next.catch(() => undefined);
  });
  it("stops waiting on a subagent the Stop snapshot no longer lists (L-516)", async () => {
    await idle();
    hook("SubagentStart", { agent_id: "wf1" });
    await vi.advanceTimersByTimeAsync(1600);
    const stops = () =>
      mocks.invoke.mock.calls.filter(([cmd]) => cmd === "claude_interactive_stop").length;
    const before = stops();
    // The subagent was stopped, so Claude never sends its SubagentStop; the
    // snapshot on the next Stop is what says it is gone.
    finish();
    await vi.advanceTimersByTimeAsync(1600);
    const turn = sendInteractiveClaude(input({ model: "claude:opus-5-5", text: "after the stop" }));
    await waitFor(() => mocks.starts.length === 2);
    expect(stops()).toBe(before + 1);
    expect(mocks.starts[1].model).toContain("opus");
    expect(events.some((event) => event.type === "status" && event.text.includes("background"))).toBe(false);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await turn.catch(() => undefined);
  });
  it("keeps waiting on a subagent the Stop snapshot still lists as running (L-516)", async () => {
    await idle();
    hook("SubagentStart", { agent_id: "wf2" });
    hook("Stop", {
      background_tasks: [{ id: "wf2", type: "subagent", status: "running", description: "review:bugs" }],
      session_crons: [],
    });
    await vi.advanceTimersByTimeAsync(1600);
    const stops = () =>
      mocks.invoke.mock.calls.filter(([cmd]) => cmd === "claude_interactive_stop").length;
    const before = stops();
    const turn = sendInteractiveClaude(input({ model: "claude:opus-5-5", text: "while it runs" }));
    await waitFor(() => onAccepted.mock.calls.length === 2);
    hook("Stop", {
      background_tasks: [{ id: "wf2", type: "subagent", status: "running", description: "review:bugs" }],
      session_crons: [],
    });
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
    expect(stops()).toBe(before);
    expect(
      events.some((event) => event.type === "status" && event.text.includes("review:bugs")),
    ).toBe(true);
    hook("SubagentStop", { agent_id: "wf2" });
    await vi.advanceTimersByTimeAsync(1600);
    expect(events.filter((e) => e.type === "background.updated").at(-1)).toEqual({
      type: "background.updated",
      tasks: [],
    });
  });
  it("rejects a historical fork before launch so the existing copied-context fallback can run", async () => {
    await expect(
      sendInteractiveClaude(
        input({
          fork: { sourceProviderSessionId: "source", forkPoint: "historical" },
        }),
      ),
    ).rejects.toThrow("copied context");
    expect(mocks.starts).toHaveLength(0);
    expect(mocks.sends).toHaveLength(0);
  });
  it("adds persisted attachment references once, but blocks model and effort commands", async () => {
    const turn = sendInteractiveClaude(
      input({
        attachments: [
          {
            id: "a",
            name: "notes.md",
            kind: "file",
            mimeType: "text/markdown",
            size: 2,
            data: "aGk=",
          },
        ],
      }),
    );
    await waitFor(() => onAccepted.mock.calls.length === 1);
    expect(mocks.sends).toEqual([
      'first line\nsecond line\n\nRead these attached files using your tools:\n"notes.md": "/saved/one.txt"',
    ]);
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
    for (const text of [
      "/model haiku",
      "/effort low",
      "/compact extra",
      "/clear",
    ])
      await expect(sendInteractiveClaude(input({ text }))).rejects.toThrow(
        "No prompt was sent",
      );
    expect(mocks.sends).toHaveLength(1);
  });
});

describe("live rows, interrupts and model switches (L-554, L-556, L-557)", () => {
  const saved = (uuid: string, text: string): string =>
    JSON.stringify({
      type: "assistant",
      uuid,
      message: { content: [{ type: "text", text }] },
    });
  const texts = (type: "message.preview" | "message.delta"): string[] =>
    events.flatMap((e) => {
      const event = e.type === "externalTurn.event" ? e.event : e;
      return event.type === type ? [event.text] : [];
    });
  const statuses = (): string[] =>
    events.flatMap((e) => (e.type === "status" ? [e.text] : []));
  async function open(): Promise<{ done: () => boolean; turn: Promise<void> }> {
    let done = false;
    const turn = sendInteractiveClaude(input()).then(() => {
      done = true;
    });
    await waitFor(() => onAccepted.mock.calls.length === 1);
    return { done: () => done, turn };
  }

  it("shows text and tools before they are saved, but not a subagent's", async () => {
    const { turn } = await open();
    mocks.phase = "busy";
    hook("MessageDisplay", { message_id: "m1", delta: "Hello\n", final: true });
    hook("PreToolUse", { tool_use_id: "t1", tool_name: "Read", tool_input: {} });
    hook("PreToolUse", {
      agent_id: "agent-1",
      tool_use_id: "t2",
      tool_name: "Read",
      tool_input: {},
    });
    await settle();
    expect(texts("message.preview")).toEqual(["Hello\n"]);
    expect(
      events.flatMap((e) => (e.type === "tool.started" ? [e.callId] : [])),
    ).toEqual(["t1"]);
    expect(texts("message.delta")).toEqual([]);
    mocks.lines.push(saved("a", "Hello"));
    mocks.phase = undefined;
    hook("Stop", {
      last_assistant_message: "Hello",
      background_tasks: [],
      session_crons: [],
    });
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
    expect(texts("message.delta")).toEqual(["Hello"]);
  });

  it("leaves live rows alone when no turn is open", async () => {
    await running();
    events = [];
    hook("MessageDisplay", { message_id: "m1", delta: "Late\n", final: true });
    await vi.advanceTimersByTimeAsync(2000);
    expect(texts("message.preview")).toEqual([]);
  });

  it("holds an autonomous reply's rows until the turn before it has ended", async () => {
    const { turn } = await open();
    hook("Stop", {
      last_assistant_message: "Started it",
      background_tasks: [{ id: "shell1", status: "running" }],
      session_crons: [],
    });
    const notification =
      "<task-notification>\n<task-id>shell1</task-id>\n<status>completed</status>\n</task-notification>";
    hook("UserPromptSubmit", { prompt: notification });
    hook("MessageDisplay", { message_id: "m2", delta: "It ended\n", final: true });
    mocks.phase = "busy";
    await settle();
    expect(texts("message.preview")).toEqual([]);
    mocks.lines.push(
      saved("a", "Started it"),
      JSON.stringify({
        type: "user",
        uuid: "note",
        message: { content: notification },
      }),
    );
    await settle();
    await turn;
    const start = events.findIndex((e) => e.type === "externalTurn.started");
    const preview = events.findIndex(
      (e) =>
        e.type === "externalTurn.event" && e.event.type === "message.preview",
    );
    expect(start).toBeGreaterThan(-1);
    expect(preview).toBeGreaterThan(start);
    await vi.advanceTimersByTimeAsync(2000);
    expect(events.some((e) => e.type === "externalTurn.finished")).toBe(false);
    mocks.phase = undefined;
    mocks.lines.push(saved("b", "It ended"));
    hook("Stop", {
      last_assistant_message: "It ended",
      background_tasks: [],
      session_crons: [],
    });
    await vi.advanceTimersByTimeAsync(1500);
    expect(events.some((e) => e.type === "externalTurn.finished")).toBe(true);
    expect(texts("message.delta")).toEqual(["Started it", "It ended"]);
  });

  it("ends an interrupted turn, says who stopped it and keeps the partial reply", async () => {
    const { turn } = await open();
    hook("MessageDisplay", { message_id: "m1", delta: "Half\n" });
    hook("Interrupt", { source: "user", reason: "stop", via: "terminal" });
    mocks.lines.push(
      saved("a", "Half\nof a"),
      JSON.stringify({
        type: "user",
        uuid: "stopped",
        message: {
          content: [{ type: "text", text: "[Request interrupted by user]" }],
        },
      }),
    );
    // A hook that was still on its way must not reopen the turn.
    await settle();
    hook("MessageDisplay", { message_id: "m9", delta: "Late\n" });
    await vi.advanceTimersByTimeAsync(1500);
    await turn;
    expect(statuses()).toContain("Stopped in the terminal");
    expect(texts("message.delta")).toEqual(["Half\nof a"]);
    expect(texts("message.preview")).toEqual(["Half\n"]);
  });

  it("does not let a late interrupt end the turn after it", async () => {
    const { done, turn } = await open();
    mocks.phase = "busy";
    hook("Interrupt", { source: "user", reason: "stop", via: "terminal" });
    hook("MessageDisplay", { message_id: "m1", delta: "Fresh\n", final: true });
    mocks.phase = "ready";
    await vi.advanceTimersByTimeAsync(3000);
    expect(done()).toBe(false);
    // Claude's own record settles it if the turn was interrupted after all.
    mocks.lines.push(
      JSON.stringify({
        type: "user",
        uuid: "stopped",
        message: { content: "[Request interrupted by user for tool use]" },
      }),
    );
    await vi.advanceTimersByTimeAsync(1500);
    await turn;
    expect(done()).toBe(true);
  });

  it("ignores an interrupt once the turn has ended", async () => {
    await running();
    events = [];
    hook("Interrupt", { source: "user", reason: "stop", via: "terminal" });
    await vi.advanceTimersByTimeAsync(2000);
    expect(statuses()).toEqual([]);
  });

  it("reports only a model change Claude made by itself", async () => {
    const { turn } = await open();
    const change = {
      from_model: "claude-opus-5-6",
      to_model: "claude-sonnet-5-6[1m]",
    };
    hook("PostModelSwitch", { ...change, source: "command" });
    hook("PostModelSwitch", { ...change, source: "auto" });
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
    expect(statuses()).toEqual([
      "Claude Code switched models by itself: Opus 5.6 → Sonnet 5.6",
    ]);
  });
});

describe("subagents at work and the context size (L-560, L-561)", () => {
  const agentStates = (): boolean[] =>
    events.flatMap((e) => (e.type === "agent.running" ? [e.running] : []));
  const contexts = (): (number | undefined)[] =>
    events.flatMap((e) => (e.type === "context" ? [e.window] : []));
  const agentTool = (name: string): void =>
    hook(name, {
      agent_id: "a1",
      parent_tool_use_id: "spawn",
      tool_use_id: "s1",
      tool_name: "Read",
      tool_input: { file_path: "/repo/a.ts" },
      context_window: { context_window_size: 200_000 },
    });

  it("shows a subagent's steps on its call, also after the reply ended", async () => {
    await running();
    events = [];
    hook("SubagentStart", { agent_id: "a1" });
    agentTool("PreToolUse");
    await vi.advanceTimersByTimeAsync(2000);
    expect(agentStates()).toContain(true);
    expect(events).toContainEqual(
      expect.objectContaining({
        type: "agent.step",
        callId: "spawn",
        stepId: "s1",
        status: "in_progress",
        detached: true,
      }),
    );
    // Its own context size says nothing about the chat's.
    expect(contexts()).toEqual([]);
    hook("SubagentStop", { agent_id: "a1" });
    await vi.advanceTimersByTimeAsync(2000);
    expect(agentStates().at(-1)).toBe(false);
  });

  it("clears a running subagent when Claude is stopped", async () => {
    await running();
    hook("SubagentStart", { agent_id: "a1" });
    agentTool("PreToolUse");
    await vi.advanceTimersByTimeAsync(2000);
    await stopInteractiveClaude("interactive-test", true);
    expect(agentStates().at(-1)).toBe(false);
  });

  it("uses the size Claude reports for the chat's own model", async () => {
    const turn = sendInteractiveClaude(input());
    await waitFor(() => onAccepted.mock.calls.length === 1);
    mocks.phase = "busy";
    const root = {
      tool_use_id: "t1",
      tool_name: "Read",
      tool_input: {},
      context_window: { context_window_size: 1_000_000 },
    };
    hook("PreToolUse", root);
    hook("PostToolUse", { ...root, duration_ms: 5 });
    mocks.lines.push(
      JSON.stringify({
        type: "assistant",
        uuid: "a",
        message: {
          model: "claude-sonnet-5",
          usage: { input_tokens: 1000, output_tokens: 10 },
          content: [{ type: "text", text: "Hi" }],
        },
      }),
    );
    await settle();
    // Told once for the two hooks, then with every new level.
    expect(contexts().length).toBeGreaterThanOrEqual(2);
    expect(new Set(contexts())).toEqual(new Set([1_000_000]));
    mocks.phase = undefined;
    finish();
    await vi.advanceTimersByTimeAsync(1000);
    await turn;
  });
});
