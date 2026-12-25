// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { MonoSpawnedSession } from "../../sessions/model/session";
import { LaunchedSessionCard } from "./LaunchedSessionCard";

const launch: MonoSpawnedSession = {
  sessionId: "app-1",
  cwd: "/repo",
  title: "Fix the header",
  harness: "claude",
  model: "claude:test",
};
let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function notesButton(): HTMLButtonElement | undefined {
  return [...container.querySelectorAll("button")].find((entry) =>
    entry.textContent?.includes("shared"),
  );
}

it("shows the notes a session was given without opening the session", () => {
  const onOpen = vi.fn();
  act(() =>
    root.render(
      createElement(LaunchedSessionCard, {
        launch: { ...launch, notes: ["Uses pnpm", "Short replies"] },
        onOpen,
      }),
    ),
  );
  expect(notesButton()?.textContent).toBe("2 notes shared");
  act(() => notesButton()?.click());
  const list = document.querySelector('[aria-label="Shared notes"]');
  expect([...list!.querySelectorAll("li")].map((li) => li.textContent)).toEqual([
    "Uses pnpm",
    "Short replies",
  ]);
  expect(onOpen).not.toHaveBeenCalled();
});

it("has no notes button when none were shared", () => {
  act(() => root.render(createElement(LaunchedSessionCard, { launch })));
  expect(notesButton()).toBeUndefined();
});
