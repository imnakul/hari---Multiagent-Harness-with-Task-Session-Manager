// @vitest-environment happy-dom
import { act, createElement, useState, type KeyboardEvent } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Block } from "../../sessions/model/session";
import {
  DEFAULT_PROMPT_IMPROVE,
  savePromptImproveSettings,
} from "../model/promptImproveStore";
import { ReplySuggestionList } from "./ReplySuggestionList";
import {
  DISSOLVE_MS,
  discardReplySuggestions,
  useReplySuggestions,
  type ReplySuggestions,
} from "./useReplySuggestions";

const mocks = vi.hoisted(() => ({
  suggest: vi.fn(),
  warm: vi.fn(),
}));
vi.mock("../../../integrations/harness/core/replySuggestHelper", () => ({
  suggestReplies: mocks.suggest,
  warmReplySuggestionHelper: mocks.warm,
}));

const REPLY =
  "1. Which cache?\n   - **A. Memory** — recommended\n   - B. Disk\n\nWant me to start?";

let root: Root;
let container: HTMLDivElement;
let hook: ReplySuggestions;
let text = "";
let setText: (next: string) => void;
let props: { busy: boolean; blocks: Block[]; question: boolean };
let setProps: (next: typeof props) => void;

function Probe() {
  const [value, setValue] = useState("");
  const [current, setCurrent] = useState(props);
  text = value;
  setText = setValue;
  setProps = setCurrent;
  hook = useReplySuggestions({
    available: true,
    sessionId: "chat-1",
    cwd: "/repo",
    harness: "claude",
    blocks: current.blocks,
    busy: current.busy,
    questionOpen: current.question,
    text: value,
    blocked: false,
    apply: (next) => {
      text = next;
      setValue(next);
    },
  });
  return createElement(ReplySuggestionList, { state: hook });
}

function finished(reply = REPLY): Block[] {
  return [
    { id: "u1", role: "user", text: "Add caching" },
    { id: "a1", role: "assistant", text: reply },
  ];
}

function key(
  name: string,
  extra: Partial<KeyboardEvent<HTMLTextAreaElement>> = {},
): KeyboardEvent<HTMLTextAreaElement> {
  return {
    key: name,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    preventDefault: vi.fn(),
    ...extra,
  } as unknown as KeyboardEvent<HTMLTextAreaElement>;
}

function rowTexts(): string[] {
  return [
    ...container.querySelectorAll<HTMLButtonElement>(
      'button[aria-label^="Add to message"]',
    ),
  ].map(
    // The Tab chip is always laid out (hidden unless picked), so drop it.
    (button) => (button.textContent ?? "").replace(/Tab$/, ""),
  );
}

async function startAndFinishTurn(): Promise<void> {
  await act(async () =>
    setProps({
      busy: true,
      blocks: [{ id: "u1", role: "user", text: "Add caching" }],
      question: false,
    }),
  );
  await act(async () =>
    setProps({ busy: false, blocks: finished(), question: false }),
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  savePromptImproveSettings({ ...DEFAULT_PROMPT_IMPROVE });
  mocks.suggest.mockReset();
  mocks.warm.mockReset();
  discardReplySuggestions("chat-1");
  props = { busy: false, blocks: [], question: false };
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.useRealTimers();
});

describe("useReplySuggestions (L-544)", () => {
  it("shows the reply's own chips at once, then the AI ones, warming up as the reply starts", async () => {
    let resolve!: (value: string[]) => void;
    mocks.suggest.mockReturnValue(
      new Promise<string[]>((done) => (resolve = done)),
    );
    await act(async () => root.render(createElement(Probe)));
    await startAndFinishTurn();

    expect(mocks.warm).toHaveBeenCalledWith("/repo", "claude");
    expect(mocks.suggest).toHaveBeenCalledTimes(1);
    expect(mocks.suggest.mock.calls[0]![0].turn).toMatchObject({
      replyId: "a1",
      message: "Add caching",
    });
    expect(hook.visible).toBe(true);
    expect(hook.loading).toBe(true);
    expect(rowTexts()).toEqual(["Yes, go ahead", "Not yet"]);
    expect(container.textContent).toContain("Writing suggestions");
    // The AI is told what the reply already offers (L-551).
    expect(mocks.suggest.mock.calls[0]![0].offered).toEqual(["Yes, go ahead", "Not yet"]);
    // Two labelled groups (L-551).
    expect(container.textContent).toContain("From the reply");
    expect(container.textContent).toContain("Suggested by AI");

    await act(async () => resolve(["Use Redis instead?", "Yes, go ahead"]));
    expect(hook.loading).toBe(false);
    expect(rowTexts()).toEqual([
      "Yes, go ahead",
      "Not yet",
      "Use Redis instead?",
    ]);
  });

  it("adds several picks, dissolves picked rows and undoes with Ctrl+Z", async () => {
    mocks.suggest.mockResolvedValue([]);
    await act(async () => root.render(createElement(Probe)));
    await startAndFinishTurn();

    const question = hook.items.find((item) => item.kind === "question");
    if (question?.kind !== "question")
      throw new Error("expected a question row");
    await act(async () => hook.pickOption(question, "B"));
    await act(async () => hook.pickMessage("Yes, go ahead"));
    expect(text).toBe("1B\nYes, go ahead");
    // The picked row dissolves, then leaves.
    expect(hook.leaving.has("Yes, go ahead")).toBe(true);
    await act(async () => vi.advanceTimersByTime(DISSOLVE_MS));
    expect(rowTexts()).toEqual(["Not yet"]);
    expect(hook.visible).toBe(true);

    // Another option on the same question replaces the first.
    await act(async () => hook.pickOption(question, "A"));
    expect(text).toBe("1A\nYes, go ahead");

    const undo = key("z", { ctrlKey: true });
    await act(async () => void hook.onKeyDown(undo));
    expect(undo.preventDefault).toHaveBeenCalled();
    expect(text).toBe("Yes, go ahead");
  });

  it("hides while you type, comes back when the box is cleared, and goes on send", async () => {
    mocks.suggest.mockResolvedValue([]);
    await act(async () => root.render(createElement(Probe)));
    await startAndFinishTurn();
    expect(hook.visible).toBe(true);

    await act(async () => setText("Actually, wait"));
    expect(hook.visible).toBe(false);
    await act(async () => setText(""));
    expect(hook.visible).toBe(true);

    await act(async () =>
      setProps({ busy: true, blocks: finished(), question: false }),
    );
    expect(hook.visible).toBe(false);
  });

  it("stays out of the way of the agent's own question card and Esc", async () => {
    mocks.suggest.mockResolvedValue([]);
    await act(async () => root.render(createElement(Probe)));
    await startAndFinishTurn();
    await act(async () =>
      setProps({ busy: false, blocks: finished(), question: true }),
    );
    expect(hook.visible).toBe(false);
    await act(async () =>
      setProps({ busy: false, blocks: finished(), question: false }),
    );
    await act(async () => void hook.onKeyDown(key("Escape")));
    expect(hook.visible).toBe(false);
  });

  it("folds to its title line, remembers it, and unfolds with Alt+Up (L-549)", async () => {
    mocks.suggest.mockResolvedValue([]);
    await act(async () => root.render(createElement(Probe)));
    await startAndFinishTurn();
    const toggle = () =>
      container.querySelector<HTMLButtonElement>("button[aria-expanded]")!;
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    await act(async () => toggle().click());
    expect(hook.collapsed).toBe(true);
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    expect(toggle().textContent).toContain("click or Alt+↑ to show");
    expect(localStorage.getItem("monocode.replySuggestionsCollapsed")).toBe("1");
    // Folded, Tab is the composer's again.
    let used = true;
    await act(async () => void (used = hook.onKeyDown(key("Tab"))));
    expect(used).toBe(false);
    expect(text).toBe("");
    await act(
      async () => void (used = hook.onKeyDown(key("ArrowUp", { altKey: true }))),
    );
    expect(used).toBe(true);
    expect(hook.collapsed).toBe(false);
    expect(localStorage.getItem("monocode.replySuggestionsCollapsed")).toBeNull();
  });

  it("asks the AI only when a reply finishes here, not for an old chat", async () => {
    props = { busy: false, blocks: finished(), question: false };
    await act(async () => root.render(createElement(Probe)));
    expect(mocks.suggest).not.toHaveBeenCalled();
    expect(hook.visible).toBe(true);
    expect(hook.loading).toBe(false);
  });

  it("does nothing when turned off in Settings", async () => {
    savePromptImproveSettings({
      ...DEFAULT_PROMPT_IMPROVE,
      replySuggestions: false,
    });
    await act(async () => root.render(createElement(Probe)));
    await startAndFinishTurn();
    expect(mocks.suggest).not.toHaveBeenCalled();
    expect(mocks.warm).not.toHaveBeenCalled();
    expect(hook.visible).toBe(false);
  });
});
