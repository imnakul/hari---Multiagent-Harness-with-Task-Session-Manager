// @vitest-environment happy-dom
import { act, createElement, useState, type KeyboardEvent } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_PROMPT_IMPROVE,
  savePromptHistory,
  savePromptImproveSettings,
} from "../model/promptImproveStore";
import { AutocompleteList } from "./AutocompleteList";
import {
  LIST_DELAY_MS,
  usePromptAutocomplete,
  type PromptAutocomplete,
} from "./usePromptAutocomplete";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => []) }));

let root: Root;
let container: HTMLDivElement;
let hook: PromptAutocomplete;
let text: string;
let setTextState: (next: string) => void;

function Probe({ blocked, ghostCut }: { blocked: boolean; ghostCut: boolean }) {
  const [value, setValue] = useState("");
  text = value;
  setTextState = setValue;
  hook = usePromptAutocomplete({
    available: true,
    text: value,
    caretAtEnd: true,
    ghostCut,
    blocked,
    cwd: "/home/me/shop",
    files: ["src/server/auth.ts"],
    apply: (next) => {
      text = next;
      setValue(next);
    },
  });
  return createElement(AutocompleteList, { state: hook });
}

async function render(blocked = false, ghostCut = false): Promise<void> {
  await act(async () => root.render(createElement(Probe, { blocked, ghostCut })));
}

async function type(next: string): Promise<void> {
  await act(async () => setTextState(next));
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

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  savePromptHistory([
    "Refactor the auth middleware to use JWT refresh tokens.",
    "Refactor the auth middleware and add rate limiting",
  ]);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("usePromptAutocomplete (L-528)", () => {
  it("shows ghost text from sent prompts and Tab accepts it", async () => {
    await render();
    await type("Refactor the auth middleware ");
    expect(hook.ghost).toBe("to use JWT refresh tokens.");
    let used = false;
    await act(async () => {
      used = hook.onKeyDown(key("Tab"));
    });
    expect(used).toBe(true);
    expect(text).toBe(
      "Refactor the auth middleware to use JWT refresh tokens.",
    );
  });

  it("leaves Tab alone when there is nothing to suggest", async () => {
    await render();
    await type("Something new entirely");
    expect(hook.ghost).toBeNull();
    expect(hook.onKeyDown(key("Tab"))).toBe(false);
  });

  it("hides on Esc until the text changes", async () => {
    await render();
    await type("Refactor the auth middleware ");
    await act(async () => {
      hook.onKeyDown(key("Escape"));
    });
    expect(hook.ghost).toBeNull();
    await type("Refactor the auth middleware a");
    expect(hook.ghost).toBe("nd add rate limiting");
  });

  it("opens the list after a pause and picks with Alt+Down", async () => {
    vi.useFakeTimers();
    await render();
    await type("Refactor the auth middleware ");
    expect(hook.listOpen).toBe(false);
    await act(async () => {
      vi.advanceTimersByTime(LIST_DELAY_MS);
    });
    expect(hook.listOpen).toBe(true);
    expect(container.textContent).toContain("Suggestions");
    await act(async () => {
      hook.onKeyDown(key("ArrowDown", { altKey: true }));
    });
    expect(hook.ghost).toBe("and add rate limiting");
  });

  it("lists a single suggestion only when its ghost text is cut", async () => {
    vi.useFakeTimers();
    await render();
    await type("Refactor the auth middleware a");
    await act(async () => {
      vi.advanceTimersByTime(LIST_DELAY_MS);
    });
    expect(hook.suggestions).toHaveLength(1);
    expect(hook.listOpen).toBe(false);
    await render(false, true);
    expect(hook.listOpen).toBe(true);
  });

  it("stays quiet while blocked or switched off", async () => {
    await render(true);
    await type("Refactor the auth middleware ");
    expect(hook.suggestions).toEqual([]);
    await render(false);
    await act(async () =>
      savePromptImproveSettings({
        ...DEFAULT_PROMPT_IMPROVE,
        autocomplete: false,
      }),
    );
    expect(hook.suggestions).toEqual([]);
  });
});
