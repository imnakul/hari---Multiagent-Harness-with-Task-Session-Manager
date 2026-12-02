// @vitest-environment happy-dom
import { act, createElement, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LiveAgent } from "../model/liveAgents";
import { LiveAgentsPreview } from "./LiveAgentsPreview";

const labels = vi.hoisted(() => new Map<string, string>());
vi.mock("./useSessionMetadata", () => ({
  useSessionLabel: (id: string | null | undefined) => (id ? (labels.get(id) ?? null) : null),
}));

let container: HTMLDivElement;
let root: Root;

function agent(
  id: string,
  cwd: string,
  patch: Partial<LiveAgent> = {},
): LiveAgent {
  return {
    id,
    cwd,
    title: `Agent ${id}`,
    harness: "codex",
    activity: "Working",
    startedAt: 1_000,
    needsApproval: false,
    done: false,
    ...patch,
  };
}

function render(props: ComponentProps<typeof LiveAgentsPreview>) {
  act(() => root.render(createElement(LiveAgentsPreview, props)));
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const stored = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
    removeItem: (key: string) => stored.delete(key),
    clear: () => stored.clear(),
  });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  labels.clear();
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("LiveAgentsPreview", () => {
  it("shows a chat's saved label in accent in place of its title (L-454)", () => {
    labels.set("a-1", "Scoring policy");
    render({ agents: [agent("a-1", "/repo/a"), agent("a-2", "/repo/a")] });
    const first = container.querySelector('[data-live-agent-card="a-1"]');
    const second = container.querySelector('[data-live-agent-card="a-2"]');
    expect(first?.textContent).toContain("Scoring policy");
    expect(first?.textContent).not.toContain("Agent a-1");
    expect(first?.querySelector(".session-label-text")).not.toBeNull();
    expect(second?.textContent).toContain("Agent a-2");
    expect(second?.querySelector(".session-label-text")).toBeNull();
  });

  it("keeps the incoming activity order and the global four-agent cap", () => {
    render({
      agents: [
        agent("a-1", "/repo/a"),
        agent("b-1", "/repo/b", { needsApproval: true }),
        agent("a-2", "/repo/a"),
        agent("b-2", "/repo/b"),
        agent("c-1", "/repo/c"),
      ],
      groupLabels: { "/repo/a": "Alpha", "/repo/b": "Beta" },
      groupColors: {},
      groupCustomColors: {},
      groupMascots: {},
    });

    const cards = Array.from(
      container.querySelectorAll<HTMLElement>("[data-live-agent-card]"),
    );
    expect(cards.map((card) => card.dataset.liveAgentCard)).toEqual([
      "a-1",
      "b-1",
      "a-2",
      "b-2",
    ]);
    expect(cards[0].textContent).toContain("Alpha");
    expect(cards[1].textContent).toContain("Beta");
    expect(cards[0].querySelector(".mascot-active")).not.toBeNull();
    expect(container.textContent).toContain("1 more");

    const more = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.includes("1 more"),
    )!;
    act(() => more.click());
    expect(container.querySelectorAll("[data-live-agent-card]")).toHaveLength(
      5,
    );
  });

  it("selects an agent from the activity list", () => {
    const onSelect = vi.fn();
    render({
      agents: [agent("a", "/repo/a"), agent("b", "/repo/b")],
      onSelect,
      groupLabels: {},
      groupColors: {},
      groupCustomColors: {},
      groupMascots: {},
    });

    act(() =>
      container
        .querySelector<HTMLButtonElement>('[data-live-agent-card="b"]')!
        .click(),
    );
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("b");
  });

  it("dismisses a card without opening it (L-150)", () => {
    const onSelect = vi.fn();
    const onDismiss = vi.fn();
    const done = agent("b", "/repo/b", { done: true, activity: "Done" });
    render({
      agents: [agent("a", "/repo/a"), done],
      onSelect,
      onDismiss,
      groupLabels: {},
      groupColors: {},
      groupCustomColors: {},
      groupMascots: {},
    });

    act(() =>
      container
        .querySelector<HTMLButtonElement>(
          'button[aria-label="Dismiss Agent b from Working"]',
        )!
        .click(),
    );
    expect(onDismiss).toHaveBeenCalledExactlyOnceWith(done);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("shows when a finished run ended beside how long it took (L-378)", () => {
    const finishedAt = new Date().setHours(5, 0, 0, 0);
    render({
      agents: [
        agent("a", "/repo/a"),
        agent("b", "/repo/b", { done: true, activity: "Done", durationMs: 96_000, finishedAt }),
      ],
      groupLabels: {},
      groupColors: {},
      groupCustomColors: {},
      groupMascots: {},
    });
    const card = container.querySelector<HTMLButtonElement>('[data-live-agent-card="b"]')!;
    expect(card.textContent).toContain("Today, 5am");
    expect(card.textContent).toContain("1m 36s");
    expect(card.getAttribute("aria-label")).toContain("Finished Today, 5am");
    const working = container.querySelector<HTMLButtonElement>('[data-live-agent-card="a"]')!;
    expect(working.getAttribute("aria-label")).not.toContain("Finished");
  });

  it("has no dismiss button without a handler", () => {
    render({
      agents: [agent("a", "/repo/a"), agent("b", "/repo/b")],
      groupLabels: {},
      groupColors: {},
      groupCustomColors: {},
      groupMascots: {},
    });
    expect(container.querySelector('button[aria-label^="Dismiss"]')).toBeNull();
  });

  it("keeps elapsed timers out of its live region", () => {
    render({
      agents: [agent("a", "/repo/a"), agent("b", "/repo/b")],
      groupLabels: {},
      groupColors: {},
      groupCustomColors: {},
      groupMascots: {},
    });

    const liveRegion = container.querySelector('[aria-live="polite"]')!;
    expect(liveRegion.textContent).toBe("2 working agents");
    expect(liveRegion.textContent).not.toMatch(/\d+s/);
    expect(container.querySelector("[role=status]")).toBeNull();
  });
});
