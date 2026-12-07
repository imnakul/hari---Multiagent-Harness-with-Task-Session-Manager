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

const plain = {
  groupLabels: {},
  groupColors: {},
  groupCustomColors: {},
  groupMascots: {},
};

function openPanel() {
  act(() =>
    container.querySelector<HTMLButtonElement>("[data-live-agents-open]")!.click(),
  );
  return document.querySelector<HTMLElement>("[data-working-overlay]")!;
}

describe("LiveAgentsPreview (L-482)", () => {
  it("shows one summary card even for a single agent", () => {
    render({ agents: [agent("a", "/repo/a")], ...plain });
    const counts = container.querySelector("[data-live-agents-counts]")!;
    expect(counts.textContent).toBe("1 running");
    expect(container.querySelector("[data-live-agent-card]")).toBeNull();
    expect(container.querySelector("[data-live-agents-needs-you]")).toBeNull();
  });

  it("counts running, waiting and done, and names the chat that needs you", () => {
    const onSelect = vi.fn();
    labels.set("w", "Scoring policy");
    render({
      agents: [
        agent("a", "/repo/a"),
        agent("b", "/repo/b"),
        agent("w", "/repo/w", { needsApproval: true }),
        agent("d", "/repo/d", { done: true }),
      ],
      onSelect,
      ...plain,
    });
    expect(container.querySelector("[data-live-agents-counts]")!.textContent).toBe(
      "2 running · 1 needs you · 1 done",
    );
    const needsYou = container.querySelector<HTMLButtonElement>(
      '[data-live-agents-needs-you="w"]',
    )!;
    expect(needsYou.textContent).toBe("Needs you: Scoring policy");
    act(() => needsYou.click());
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("w");
  });

  it("dismisses every done agent from the card, and nothing else", () => {
    const onDismiss = vi.fn();
    const onSelect = vi.fn();
    const d1 = agent("d1", "/repo/a", { done: true });
    const d2 = agent("d2", "/repo/b", { done: true });
    render({ agents: [agent("a", "/repo/a"), d1, d2], onDismiss, onSelect, ...plain });
    act(() =>
      container
        .querySelector<HTMLButtonElement>('button[aria-label="Dismiss 2 done from Working"]')!
        .click(),
    );
    expect(onDismiss.mock.calls.map(([a]) => a)).toEqual([d1, d2]);
    expect(onSelect).not.toHaveBeenCalled();
    expect(document.querySelector("[data-working-overlay]")).toBeNull();
  });

  it("opens a panel with Running, Needs attention and Done columns", () => {
    render({
      agents: [
        agent("a", "/repo/a"),
        agent("w", "/repo/b", { needsApproval: true }),
        agent("d", "/repo/c", { done: true }),
      ],
      ...plain,
    });
    const overlay = openPanel();
    const column = (key: string) =>
      Array.from(
        overlay.querySelectorAll<HTMLElement>(
          `[data-working-column="${key}"] [data-live-agent-card]`,
        ),
      ).map((card) => card.dataset.liveAgentCard);
    expect(column("running")).toEqual(["a"]);
    expect(column("waiting")).toEqual(["w"]);
    expect(column("done")).toEqual(["d"]);
    expect(
      container.querySelector("[data-live-agents-open]")!.getAttribute("aria-expanded"),
    ).toBe("true");
  });

  it("opens a chat from the panel and closes it", () => {
    const onSelect = vi.fn();
    render({ agents: [agent("a", "/repo/a"), agent("b", "/repo/b")], onSelect, ...plain });
    const overlay = openPanel();
    act(() =>
      overlay.querySelector<HTMLButtonElement>('[data-live-agent-card="b"]')!.click(),
    );
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("b", undefined);
    expect(
      container.querySelector("[data-live-agents-open]")!.getAttribute("aria-expanded"),
    ).toBe("false");
  });

  it("closes on Escape and returns focus to the card", () => {
    render({ agents: [agent("a", "/repo/a")], ...plain });
    openPanel();
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    const trigger = container.querySelector<HTMLButtonElement>("[data-live-agents-open]")!;
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger);
  });

  it("dismisses done agents from the panel's header", () => {
    const onDismiss = vi.fn();
    const done = agent("d", "/repo/a", { done: true });
    render({ agents: [agent("a", "/repo/a"), done], onDismiss, ...plain });
    const overlay = openPanel();
    const button = Array.from(overlay.querySelectorAll("button")).find(
      (b) => b.textContent === "Dismiss all done",
    )!;
    act(() => button.click());
    expect(onDismiss).toHaveBeenCalledExactlyOnceWith(done);
  });

  it("shows a chat's saved label in accent in the panel (L-454)", () => {
    labels.set("a-1", "Scoring policy");
    render({ agents: [agent("a-1", "/repo/a"), agent("a-2", "/repo/a")], ...plain });
    const overlay = openPanel();
    const first = overlay.querySelector('[data-live-agent-card="a-1"]');
    expect(first?.textContent).toContain("Scoring policy");
    expect(first?.querySelector(".session-label-text")).not.toBeNull();
    expect(overlay.querySelector('[data-live-agent-card="a-2"]')?.textContent).toContain(
      "Agent a-2",
    );
  });

  it("dismisses one card without opening it (L-150)", () => {
    const onSelect = vi.fn();
    const onDismiss = vi.fn();
    const done = agent("b", "/repo/b", { done: true, activity: "Done" });
    render({ agents: [agent("a", "/repo/a"), done], onSelect, onDismiss, ...plain });
    const overlay = openPanel();
    act(() =>
      overlay
        .querySelector<HTMLButtonElement>('button[aria-label="Dismiss Agent b from Working"]')!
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
      ...plain,
    });
    const overlay = openPanel();
    const card = overlay.querySelector<HTMLButtonElement>('[data-live-agent-card="b"]')!;
    expect(card.textContent).toContain("Today, 5am");
    expect(card.textContent).toContain("1m 36s");
    expect(card.getAttribute("aria-label")).toContain("Finished Today, 5am");
    const working = overlay.querySelector<HTMLButtonElement>('[data-live-agent-card="a"]')!;
    expect(working.getAttribute("aria-label")).not.toContain("Finished");
  });

  it("has no dismiss buttons without a handler", () => {
    render({
      agents: [agent("a", "/repo/a"), agent("b", "/repo/b", { done: true })],
      ...plain,
    });
    const overlay = openPanel();
    expect(container.querySelector('button[aria-label^="Dismiss"]')).toBeNull();
    expect(overlay.querySelector('button[aria-label^="Dismiss"]')).toBeNull();
    expect(overlay.textContent).not.toContain("Dismiss all done");
  });

  it("keeps elapsed timers out of its live region", () => {
    render({ agents: [agent("a", "/repo/a"), agent("b", "/repo/b")], ...plain });
    const liveRegion = container.querySelector('[aria-live="polite"]')!;
    expect(liveRegion.textContent).toBe("2 working agents");
    expect(container.querySelector("[role=status]")).toBeNull();
  });

  it("renders nothing without agents", () => {
    render({ agents: [], ...plain });
    expect(container.querySelector("[data-live-agents-preview]")).toBeNull();
  });
});
