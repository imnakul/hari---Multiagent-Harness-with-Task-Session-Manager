// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { SessionSummary } from "../data/sessionStore";
import { ChatPanel } from "./ChatPanel";

let root: Root;
let container: HTMLElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const stored = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
    removeItem: (key: string) => stored.delete(key),
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const chat = (id: string, title: string): SessionSummary => ({
  id,
  title,
  pinned: false,
  archived: false,
  createdAt: 1000,
  updatedAt: 2000,
  harness: "claude",
});

function render(props: {
  chats: SessionSummary[];
  folded?: boolean;
  creating?: boolean;
}) {
  const onNew = vi.fn();
  const onToggleFolded = vi.fn();
  act(() =>
    root.render(
      createElement(ChatPanel, {
        variant: "section",
        creating: false,
        error: null,
        onSelect: vi.fn(),
        onNew,
        onToggleFolded,
        ...props,
      }),
    ),
  );
  return { onNew, onToggleFolded };
}
const button = (name: string) =>
  [...container.querySelectorAll("button")].find(
    (el) =>
      el.getAttribute("aria-label") === name || el.textContent?.trim() === name,
  );

it("lists chats under a Chats heading", () => {
  render({ chats: [chat("a", "First chat"), chat("b", "Second chat")] });
  const section = container.querySelector('section[aria-label="Chats"]');
  expect(section).not.toBeNull();
  expect(section?.textContent).toContain("First chat");
  expect(section?.textContent).toContain("Second chat");
  expect(button("Chats")?.getAttribute("aria-expanded")).toBe("true");
});

it("shows an empty line when there are no chats", () => {
  render({ chats: [] });
  expect(container.textContent).toContain("No chats yet");
});

it("hides the list when folded and asks to toggle", () => {
  const { onToggleFolded } = render({
    chats: [chat("a", "First chat")],
    folded: true,
  });
  expect(container.textContent).not.toContain("First chat");
  expect(button("Chats, 1 hidden")?.getAttribute("aria-expanded")).toBe("false");
  act(() => button("Chats, 1 hidden")?.click());
  expect(onToggleFolded).toHaveBeenCalledOnce();
});

it("starts a new chat from +, disabled while one is being made", () => {
  const { onNew } = render({ chats: [] });
  act(() => button("New chat")?.click());
  expect(onNew).toHaveBeenCalledOnce();
  render({ chats: [], creating: true });
  expect(button("New chat")?.hasAttribute("disabled")).toBe(true);
});
