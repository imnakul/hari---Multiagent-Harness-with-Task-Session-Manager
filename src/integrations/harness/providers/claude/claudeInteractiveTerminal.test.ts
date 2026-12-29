import fixture from "./fixtures/interactive-cli-2.1.301.json";
import longHistory from "./fixtures/interactive-conpty-long-history-2.1.302.json";
import conpty from "./fixtures/interactive-conpty-2.1.302.json";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createInteractiveTerminal } from "./claudeInteractiveTerminal";

const mocks = vi.hoisted(() => ({
  data: undefined as ((data: Uint8Array, start: number) => void) | undefined,
  invoke: vi.fn(async () => undefined),
  write: vi.fn(async () => undefined),
  resize: vi.fn(async () => undefined),
  windows: false,
}));
vi.mock("../../../../platform/tauri/platform", () => ({
  get IS_WIN(): boolean {
    return mocks.windows;
  },
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: mocks.invoke }));
vi.mock("../../../../platform/tauri/pty", () => ({
  subscribePty: (
    _id: string,
    data: (data: Uint8Array, start: number) => void,
  ) => {
    mocks.data = data;
    return () => undefined;
  },
  ptyReplayFrom: async () => ({ start: 0, data: new Uint8Array(), total: 0 }),
  writePty: mocks.write,
  resizePty: mocks.resize,
}));
let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  vi.useRealTimers();
  vi.clearAllMocks();
  mocks.windows = false;
});

describe("real VT parser input gate", () => {
  it("requests one geometry repaint for captured long history and still requires a new empty frame", async () => {
    mocks.windows = true;
    const terminal = await createInteractiveTerminal("long-history", vi.fn());
    cleanup = terminal.dispose;
    await terminal.started();
    const broken = new TextEncoder().encode(longHistory.vt);
    mocks.data?.(broken, 0);
    await new Promise<void>((resolve) => terminal.term.write("", resolve));
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(terminal.ready()).toBe(false);
    await terminal.repaint?.();
    expect(mocks.resize.mock.calls).toEqual([
      ["claude-interactive:long-history", 119, 100],
      ["claude-interactive:long-history", 120, 100],
    ]);
    expect(terminal.ready()).toBe(false);
    await terminal.repaint?.();
    expect(mocks.resize).toHaveBeenCalledTimes(2);
    expect(mocks.invoke).not.toHaveBeenCalled();
    mocks.data?.(new TextEncoder().encode(conpty.empty), broken.length);
    await new Promise<void>((resolve) => terminal.term.write("", resolve));
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(terminal.ready()).toBe(true);
    expect(terminal.owner).toBe(false);
  });
  it.each([false, true])(
    "answers cursor queries once per owner (Windows %s)",
    async (windows) => {
      mocks.windows = windows;
      const terminal = await createInteractiveTerminal(
        "dsr-ownership",
        vi.fn(),
      );
      cleanup = terminal.dispose;
      const initial = new TextEncoder().encode("\x1b[6n");
      mocks.data?.(initial, 0);
      await new Promise<void>((resolve) => terminal.term.write("", resolve));
      expect(mocks.write).toHaveBeenCalledTimes(windows ? 0 : 1);
      mocks.data?.(
        new TextEncoder().encode("\x1b[3;5H\x1b[6n"),
        initial.length,
      );
      await new Promise<void>((resolve) => terminal.term.write("", resolve));
      expect(mocks.write).toHaveBeenLastCalledWith(
        "claude-interactive:dsr-ownership",
        "\x1b[3;5R",
      );
      expect(mocks.write).toHaveBeenCalledTimes(windows ? 1 : 2);
      expect(terminal.owner).toBe(false);
      expect(mocks.invoke).not.toHaveBeenCalled();
    },
  );
  it.each([false, true])(
    "fails closed on a parked cursor without one unique Windows frame (Windows %s)",
    async (windows) => {
      mocks.windows = windows;
      const terminal = await createInteractiveTerminal(
        "frame-identity",
        vi.fn(),
      );
      cleanup = terminal.dispose;
      // On Unix the physical cursor stays authoritative. On Windows, add a second
      // framed prompt and park the cursor in it: ambiguity must still block sends.
      const border = "─".repeat(120);
      const extra = windows
        ? `\x1b[34;1H${border}\x1b[35;1H❯ \x1b[36;1H${border}\x1b[35;3H`
        : "";
      mocks.data?.(new TextEncoder().encode(conpty.empty + extra), 0);
      await new Promise<void>((resolve) => terminal.term.write("", resolve));
      vi.useFakeTimers();
      await vi.advanceTimersByTimeAsync(200);
      expect(terminal.ready()).toBe(false);
    },
  );
  it.each([false, true])(
    "reads Claude's input box as drawn, not raw output bytes (Windows %s)",
    async (windows) => {
      mocks.windows = windows;
      const terminal = await createInteractiveTerminal("composer", vi.fn());
      cleanup = terminal.dispose;
      const border = "─".repeat(120);
      const box = (rows: string): string =>
        `\x1b[2J\x1b[3;1H${border}\r\n${rows}\r\n${border}\x1b[40;1H? for shortcuts`;
      let offset = 0;
      const draw = async (screen: string): Promise<string | null> => {
        const bytes = new TextEncoder().encode(screen);
        mocks.data?.(bytes, offset);
        offset += bytes.length;
        await new Promise<void>((resolve) => terminal.term.write("", resolve));
        return terminal.composer();
      };
      expect(await draw(box("❯ "))).toBe("");
      expect(await draw(box('❯ \x1b[2mTry "fix lint errors"\x1b[m'))).toBe("");
      expect(await draw(box('❯ Try "fix lint errors"'))).toBe("");
      expect(await draw(box("❯ Reply with just OK"))).toBe("Reply with just OK");
      expect(
        await draw(box("❯ R[Pasted text #1 +4 lines]\r\n  and more")),
      ).toBe("R[Pasted text #1 +4 lines]\n  and more");
      expect(await draw(box("❯ नमस्ते 你好"))).toBe("नमस्ते 你好");
      // Claude 2.1.326 scrolls a tall draft inside a capped box (L-329).
      const up = "── ↑ 21 more " + "─".repeat(107);
      const down = "── ↓ 3 more " + "─".repeat(108);
      expect(
        await draw(
          `\x1b[2J\x1b[3;1H${up}\r\nappropriate buttons on tests to Teachers.\r\n${border}`,
        ),
      ).toBe("appropriate buttons on tests to Teachers.");
      expect(
        await draw(`\x1b[2J\x1b[3;1H${border}\r\n❯ first rows\r\n${down}`),
      ).toBe("first rows");
      // Two boxes (or none) are ambiguous: delivery must not guess.
      expect(
        await draw(`${box("❯ one")}\x1b[20;1H${border}\r\n❯ two\r\n${border}`),
      ).toBeNull();
      expect(await draw("\x1b[2J\x1b[1;1HLoading…")).toBeNull();
    },
  );
  it("reads a draft whose box starts above the screen (L-584)", async () => {
    const terminal = await createInteractiveTerminal("tall-draft", vi.fn());
    cleanup = terminal.dispose;
    await terminal.resize(120, 12);
    const border = "─".repeat(120);
    const rows = Array.from({ length: 9 }, (_, i) => `  line ${i + 20} of the message`);
    let offset = 0;
    const draw = async (screen: string): Promise<void> => {
      const bytes = new TextEncoder().encode(`\x1b[2J\x1b[1;1H${screen}`);
      mocks.data?.(bytes, offset);
      offset += bytes.length;
      await new Promise<void>((resolve) => terminal.term.write("", resolve));
    };
    await draw(`${rows.join("\r\n")}\r\n${border}\r\n  auto mode on`);
    expect(terminal.composer()).toBeNull();
    expect(terminal.draftTail()).toEqual(rows);
    // A whole box, or no border at all, is not a topless draft.
    await draw(`${border}\r\n❯ hi\r\n${border}`);
    expect(terminal.draftTail()).toBeNull();
    await draw("Loading…");
    expect(terminal.draftTail()).toBeNull();
  });
  it("reads the input box on a captured ConPTY screen", async () => {
    mocks.windows = true;
    const terminal = await createInteractiveTerminal("composer-real", vi.fn());
    cleanup = terminal.dispose;
    const empty = new TextEncoder().encode(conpty.empty);
    mocks.data?.(empty, 0);
    await new Promise<void>((resolve) => terminal.term.write("", resolve));
    expect(terminal.composer()).toBe("");
    mocks.data?.(
      new TextEncoder().encode("\x1b[38;1H\x1b[2K❯ Radhe Radhe\x1b[40;120H"),
      empty.length,
    );
    await new Promise<void>((resolve) => terminal.term.write("", resolve));
    expect(terminal.composer()).toBe("Radhe Radhe");
  });
  it("checks menu footers throughout a classic renderer's remaining viewport", async () => {
    mocks.windows = true;
    const terminal = await createInteractiveTerminal("classic-menu", vi.fn());
    cleanup = terminal.dispose;
    const border = "─".repeat(120);
    mocks.data?.(
      new TextEncoder().encode(
        `\x1b[2J\x1b[3;1H${border}\r\n❯ \r\n${border}\x1b[40;1HEnter to select · Esc to cancel\x1b[40;120H`,
      ),
      0,
    );
    await new Promise<void>((resolve) => terminal.term.write("", resolve));
    vi.useFakeTimers();
    await vi.advanceTimersByTimeAsync(200);
    expect(terminal.inspect()).toMatchObject({
      promptSource: "conpty-frame",
      reason: "native-dialog",
    });
    expect(terminal.ready()).toBe(false);
  });
  it("finds the Windows prompt when a named chat draws its name in the top border", async () => {
    mocks.windows = true;
    const terminal = await createInteractiveTerminal("named-frame", vi.fn());
    cleanup = terminal.dispose;
    const label = " Process monitor and idle shutdown ─";
    const titled = "─".repeat(120 - label.length) + label;
    const border = "─".repeat(120);
    const at = conpty.empty.indexOf(border);
    expect(at).toBeGreaterThan(-1);
    const named =
      conpty.empty.slice(0, at) + titled + conpty.empty.slice(at + border.length);
    mocks.data?.(new TextEncoder().encode(named), 0);
    await new Promise<void>((resolve) => terminal.term.write("", resolve));
    vi.useFakeTimers();
    await vi.advanceTimersByTimeAsync(200);
    expect(terminal.inspect()).toMatchObject({ promptSource: "conpty-frame" });
    expect(terminal.ready()).toBe(true);
  });
  it("flags a folder trust question drawn above the cursor row", async () => {
    mocks.windows = true;
    const terminal = await createInteractiveTerminal("trust", vi.fn());
    cleanup = terminal.dispose;
    mocks.data?.(
      new TextEncoder().encode(
        `\x1b[2J\x1b[2;1HDo you trust the files in this folder?\x1b[4;1H❯ 1. Yes, I trust this folder\x1b[5;1H  2. No, exit\x1b[7;1HEnter to confirm · Esc to exit\x1b[40;1H`,
      ),
      0,
    );
    await new Promise<void>((resolve) => terminal.term.write("", resolve));
    vi.useFakeTimers();
    await vi.advanceTimersByTimeAsync(200);
    expect(terminal.inspect().dialogOnScreen).toBe(true);
    expect(terminal.ready()).toBe(false);
  });
  it.each(["default", "empty", "resumed"] as const)(
    "checks the complete captured ConPTY %s input while its output cursor is elsewhere",
    async (stage) => {
      mocks.windows = true;
      const terminal = await createInteractiveTerminal(
        "conpty-screen",
        vi.fn(),
      );
      cleanup = terminal.dispose;
      mocks.data?.(new TextEncoder().encode(conpty[stage]), 0);
      await new Promise<void>((resolve) => terminal.term.write("", resolve));
      vi.useFakeTimers();
      await vi.advanceTimersByTimeAsync(200);
      expect(terminal.inspect()).toMatchObject({
        promptSource: "conpty-frame",
        cursorX: stage === "resumed" ? 118 : 119,
        checks: { cursorAtPrompt: true, emptyDraft: stage !== "default" },
      });
      expect(terminal.ready()).toBe(stage !== "default");
      expect(mocks.invoke).not.toHaveBeenCalled();
    },
  );
  it.each([
    ["unfinished", "? for shortcuts"],
    ["\x1b[2munfinished\x1b[22m", "? for shortcuts"],
    [
      "\x1b[38;2;153;153;153mI started the bridge, try again\x1b[m",
      "? for shortcuts",
    ],
    ["", "Enter to select · Esc to cancel"],
    ["", "esc to interrupt"],
  ])(
    "rejects a ConPTY draft/menu even with a parked output cursor (%s / %s)",
    async (draft, footer) => {
      mocks.windows = true;
      const terminal = await createInteractiveTerminal("conpty-guard", vi.fn());
      cleanup = terminal.dispose;
      mocks.data?.(
        new TextEncoder().encode(
          conpty.empty +
            `\x1b[38;1H\x1b[2K❯ ${draft}\x1b[40;1H\x1b[2K${footer}\x1b[40;120H`,
        ),
        0,
      );
      await new Promise<void>((resolve) => terminal.term.write("", resolve));
      vi.useFakeTimers();
      await vi.advanceTimersByTimeAsync(200);
      expect(terminal.inspect().promptSource).toBe("conpty-frame");
      expect(terminal.ready()).toBe(false);
      await expect(terminal.reclaim()).rejects.toThrow("empty Claude prompt");
      expect(mocks.invoke).not.toHaveBeenCalled();
    },
  );
  it("distinguishes missing output from an incomplete prompt without exporting terminal text", async () => {
    const terminal = await createInteractiveTerminal(
      "diagnostic-test",
      vi.fn(),
    );
    cleanup = terminal.dispose;
    await terminal.started();
    expect(terminal.inspect()).toMatchObject({
      reason: "no-output",
      receivedBytes: 0,
    });
    const partial = new TextEncoder().encode(
      "\x1b[2J\x1b[HPRIVATE ACCOUNT TEXT\r\n────────────────────\r\n❯ ",
    );
    mocks.data?.(partial, 0);
    await new Promise<void>((resolve) => terminal.term.write("", resolve));
    vi.useFakeTimers();
    await vi.advanceTimersByTimeAsync(200);
    const blocked = terminal.inspect();
    expect(blocked).toMatchObject({
      reason: "prompt-mismatch",
      pendingParses: 0,
      checks: { cursorAtPrompt: true, frameAbove: true, frameBelow: false },
    });
    expect(JSON.stringify(blocked)).not.toContain("PRIVATE");
    vi.useRealTimers();
    mocks.data?.(
      new TextEncoder().encode("\r\n────────────────────\x1b[3;3H"),
      partial.length,
    );
    await new Promise<void>((resolve) => terminal.term.write("", resolve));
    vi.useFakeTimers();
    await vi.advanceTimersByTimeAsync(200);
    expect(terminal.inspect().reason).toBe("ready");
    expect(blocked.reason).toBe("prompt-mismatch");
  });
  it("preserves real input provenance even when typed data resembles a parser reply", async () => {
    const terminal = await createInteractiveTerminal("input-source", vi.fn());
    cleanup = terminal.dispose;
    terminal.term.input("\x1b[I\x1b[?1;2c", false);
    terminal.term.input("\x1b[?997;1n", false);
    expect(terminal.owner).toBe(false);
    expect(mocks.invoke).not.toHaveBeenCalled();
    terminal.term.input("\x1b[1;2R", true);
    expect(terminal.owner).toBe(true);
    expect(mocks.invoke).toHaveBeenCalledWith("claude_interactive_terminal", {
      sessionId: "input-source",
      data: "\x1b[1;2R",
    });
  });
  it("defers view resizing until the native process acknowledges startup", async () => {
    const terminal = await createInteractiveTerminal("resize-start", vi.fn());
    cleanup = terminal.dispose;
    await terminal.resize(80, 24);
    expect(mocks.resize).not.toHaveBeenCalled();
    await terminal.started();
    expect(mocks.resize).toHaveBeenCalledWith(
      "claude-interactive:resize-start",
      80,
      24,
    );
  });
  it.each(["startup", "completed"] as const)(
    "accepts the actual CLI 2.1.301 %s prompt with an undimmed stock placeholder",
    async (stage) => {
      const terminal = await createInteractiveTerminal("captured-vt", vi.fn());
      cleanup = terminal.dispose;
      mocks.data?.(new TextEncoder().encode(fixture[stage]), 0);
      await new Promise<void>((resolve) => terminal.term.write("", resolve));
      vi.useFakeTimers();
      await vi.advanceTimersByTimeAsync(200);
      expect(terminal.ready()).toBe(true);
      // The real startup enables focus reporting and emits CSI O through onData.
      expect(terminal.owner).toBe(false);
      expect(mocks.write).toHaveBeenCalledWith(
        "claude-interactive:captured-vt",
        "\x1b[O",
      );
      expect(mocks.invoke).not.toHaveBeenCalled();
    },
  );
  it("recognizes a native prompt, rejects dialogs and does not replay duplicate bytes", async () => {
    const terminal = await createInteractiveTerminal("vt-test", vi.fn());
    cleanup = terminal.dispose;
    const prompt =
      "\x1b[2J\x1b[H────────────────────────\r\n❯ \r\n────────────────────────\x1b[2;3H";
    const bytes = new TextEncoder().encode(prompt);
    mocks.data?.(bytes, 0);
    await new Promise<void>((resolve) => terminal.term.write("", resolve));
    vi.useFakeTimers();
    await vi.advanceTimersByTimeAsync(200);
    expect(terminal.ready()).toBe(true);
    // Backend replay overlapping a delivered event must not duplicate terminal text.
    mocks.data?.(bytes, 0);
    expect(terminal.ready()).toBe(true);
    vi.useRealTimers();
    const dialog = new TextEncoder().encode(
      "\x1b[4;1HEnter to select · Esc to cancel\x1b[2;3H",
    );
    mocks.data?.(dialog, bytes.length);
    await new Promise<void>((resolve) => terminal.term.write("", resolve));
    vi.useFakeTimers();
    await vi.advanceTimersByTimeAsync(200);
    expect(terminal.ready()).toBe(false);
    await expect(terminal.reclaim()).rejects.toThrow("empty Claude prompt");
    expect(mocks.invoke).not.toHaveBeenCalled();
  });
  it("reads Claude's own menu and presses keys without taking the input", async () => {
    const terminal = await createInteractiveTerminal("menu-test", vi.fn());
    cleanup = terminal.dispose;
    let offset = 0;
    const draw = async (pointer: number): Promise<void> => {
      const rows = ["Resume from summary", "Resume full session as-is"].map(
        (label, index) =>
          `${index === pointer ? "\x1b[36m❯" : " "} ${index + 1}. ${label}\x1b[0m`,
      );
      const bytes = new TextEncoder().encode(
        `\x1b[2J\x1b[HThis session is 5h old.\r\n\r\n${rows.join("\r\n")}\r\n\r\nEnter to confirm · Esc to cancel`,
      );
      vi.useRealTimers();
      mocks.data?.(bytes, offset);
      offset += bytes.length;
      await new Promise<void>((resolve) => terminal.term.write("", resolve));
    };
    await draw(0);
    // Not before the screen has settled.
    expect(terminal.menu()).toBeNull();
    vi.useFakeTimers();
    await vi.advanceTimersByTimeAsync(400);
    expect(terminal.menu()).toMatchObject({
      prompt: "This session is 5h old.",
      options: [
        { label: "Resume from summary" },
        { label: "Resume full session as-is" },
      ],
      selected: 0,
    });
    await terminal.pressMenuKey("down");
    await terminal.pressMenuKey("enter");
    expect(mocks.write).toHaveBeenCalledWith(
      "claude-interactive:menu-test",
      "\x1b[B",
    );
    expect(mocks.write).toHaveBeenCalledWith(
      "claude-interactive:menu-test",
      "\r",
    );
    expect(terminal.owner).toBe(false);
    expect(mocks.invoke).not.toHaveBeenCalled();
    await draw(1);
    vi.useFakeTimers();
    await vi.advanceTimersByTimeAsync(400);
    expect(terminal.menu()?.selected).toBe(1);
  });
});
