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
const accounts = vi.hoisted(() => new Map<string, string>());
vi.mock("./useCompactModelLabels", () => ({
  useSessionAccountLabel: (session: { providerAccountId?: string }) =>
    session.providerAccountId ? (accounts.get(session.providerAccountId) ?? null) : null,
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
    seen: false,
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
  accounts.clear();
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
  });

  it("shows running, waiting and done as coloured numbers, like Session Manager", () => {
    render({
      agents: [
        agent("a", "/repo/a"),
        agent("b", "/repo/b"),
        agent("w", "/repo/w", { needsApproval: true }),
        agent("d", "/repo/d", { done: true }),
      ],
      ...plain,
    });
    expect(container.querySelector("[data-live-agents-counts]")!.textContent).toBe(
      "2 running · 1 needs you · 1 done",
    );
    const chips = Array.from(container.querySelectorAll<HTMLElement>("[data-board-count]")).map(
      (chip) => [chip.dataset.boardCount, chip.textContent],
    );
    expect(chips).toEqual([
      ["inProgress", "2"],
      ["needsAttention", "1"],
      ["done", "1"],
    ]);
  });

  it("has no dismiss button on the card; the whole row opens and closes the panel", () => {
    const onDismiss = vi.fn();
    render({
      agents: [agent("a", "/repo/a"), agent("d", "/repo/b", { done: true })],
      onDismiss,
      ...plain,
    });
    expect(container.querySelectorAll("button")).toHaveLength(1);
    const trigger = container.querySelector<HTMLButtonElement>("[data-live-agents-open]")!;
    act(() => trigger.click());
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    act(() => trigger.click());
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("opens in place, not as a modal, and closes on a press outside", () => {
    render({ agents: [agent("a", "/repo/a")], ...plain });
    const overlay = openPanel();
    expect(overlay.getAttribute("role")).toBe("dialog");
    expect(overlay.getAttribute("aria-modal")).toBeNull();
    expect(overlay.style.bottom).not.toBe("");
    act(() => {
      overlay.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    });
    expect(
      container.querySelector("[data-live-agents-open]")!.getAttribute("aria-expanded"),
    ).toBe("true");
    act(() => {
      document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    });
    expect(
      container.querySelector("[data-live-agents-open]")!.getAttribute("aria-expanded"),
    ).toBe("false");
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

  it("clears done agents, opened or not, from the panel's header", () => {
    const onDismiss = vi.fn();
    const done = agent("d", "/repo/a", { done: true });
    const completed = agent("c", "/repo/a", { done: true, seen: true });
    render({ agents: [agent("a", "/repo/a"), done, completed], onDismiss, ...plain });
    const overlay = openPanel();
    const button = Array.from(overlay.querySelectorAll("button")).find(
      (b) => b.textContent === "Clear finished",
    )!;
    act(() => button.click());
    expect(onDismiss.mock.calls).toEqual([[done], [completed]]);
  });

  it("keeps an opened finished run in Done, below new ones (L-485, L-495)", () => {
    render({
      agents: [
        agent("c", "/repo/b", { done: true, seen: true }),
        agent("d", "/repo/a", { done: true }),
      ],
      ...plain,
    });
    const overlay = openPanel();
    const ids = (key: string) =>
      Array.from(
        overlay.querySelectorAll<HTMLElement>(`[data-working-column="${key}"] [data-live-agent-card]`),
      ).map((card) => card.dataset.liveAgentCard);
    expect(ids("done")).toEqual(["d", "c"]);
    expect(overlay.querySelector('[data-working-column="completed"]')).toBeNull();
    expect(overlay.querySelector('[data-live-agent-card="c"]')?.textContent).toContain("Opened");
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
    expect(overlay.textContent).not.toContain("Clear finished");
  });

  it("keeps elapsed timers out of its live region", () => {
    render({ agents: [agent("a", "/repo/a"), agent("b", "/repo/b")], ...plain });
    const liveRegion = container.querySelector('[aria-live="polite"]')!;
    expect(liveRegion.textContent).toBe("2 working agents");
    expect(container.querySelector("[role=status]")).toBeNull();
  });

  it("shows the model, effort and account a run uses (L-514)", () => {
    accounts.set("acct-work", "work");
    render({
      agents: [
        agent("a", "/repo/a", { model: "Claude Opus 5.5", effort: "High", providerAccountId: "acct-work" }),
        agent("b", "/repo/b", { model: "GPT-5.5", providerAccountId: "acct-solo" }),
      ],
      ...plain,
    });
    const overlay = openPanel();
    const card = overlay.querySelector<HTMLButtonElement>('[data-live-agent-card="a"]')!;
    expect(card.querySelector("[data-live-agent-run]")!.textContent).toBe("Claude Opus 5.5 · High · work");
    expect(card.getAttribute("aria-label")).toContain("Claude Opus 5.5 · High · work");
    expect(card.textContent).toContain("a");
    // One account for the provider: no account name, no stray separator.
    const solo = overlay.querySelector<HTMLButtonElement>('[data-live-agent-card="b"]')!;
    expect(solo.querySelector("[data-live-agent-run]")!.textContent).toBe("GPT-5.5");
  });

  it("folds onto the Working row itself, not a strip beside it (L-514)", () => {
    const row = new DOMRect(8, 600, 232, 32);
    const rects = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        return this.matches("[data-live-agents-open]") ? row : new DOMRect();
      });
    render({ agents: [agent("a", "/repo/a")], ...plain });
    const frame = openPanel();
    rects.mockRestore();
    // Before its first frames the panel is folded; that is also where it ends on close.
    const match = /translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+), ([\d.]+)\)/.exec(
      frame.style.transform,
    );
    expect(match, frame.style.transform).not.toBeNull();
    const [tx, ty, sx, sy] = match!.slice(1).map(Number);
    const left = parseFloat(frame.style.left);
    const top = window.innerHeight - parseFloat(frame.style.bottom) - parseFloat(frame.style.height);
    expect(frame.style.transformOrigin).toBe("0 0");
    expect(left + tx).toBeCloseTo(row.left);
    expect(top + ty).toBeCloseTo(row.top);
    expect(parseFloat(frame.style.width) * sx).toBeCloseTo(row.width);
    expect(parseFloat(frame.style.height) * sy).toBeCloseTo(row.height);
  });

  it("renders nothing without agents", () => {
    render({ agents: [], ...plain });
    expect(container.querySelector("[data-live-agents-preview]")).toBeNull();
  });
});
