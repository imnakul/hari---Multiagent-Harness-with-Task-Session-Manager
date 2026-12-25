// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LearnWrite } from "../model/types";

const disk = vi.hoisted(() => ({ rows: [] as unknown[], put: vi.fn() }));
vi.mock("../model/records", async (original) => ({
  ...(await original<typeof import("../model/records")>()),
  listLearnRecords: () => Promise.resolve(disk.rows as LearnWrite[]),
  putLearnRecords: disk.put,
  deleteLearnRecord: vi.fn(),
  learnFolder: () => Promise.resolve("C:/learn"),
}));
vi.mock("../../../integrations/harness/core/learnHelper", () => ({ askLearnAgent: vi.fn() }));
vi.mock("./AgentChoice", () => ({ AgentChoice: () => null }));
vi.mock("../../../app/shell/TitleBar", () => ({ OverlayNav: () => null }));
vi.mock("../../../app/shell/WindowControls", () => ({ WindowControls: () => null }));
vi.mock("../../sessions/ui/AgentMarkdown", () => ({ AgentMarkdown: ({ text }: { text: string }) => text }));

import { getLearnState, resetLearnStore } from "../model/learnStore";
import { loadTermPlace, saveTermPlace } from "../model/prefs";
import { LearnView } from "./LearnView";

/** Everything counts as on screen only once a test says so. */
class Observer {
  static all: Observer[] = [];
  target?: Element;
  constructor(
    readonly notify: (entries: { isIntersecting: boolean }[]) => void,
    readonly options: { rootMargin?: string },
  ) {
    Observer.all.push(this);
  }
  observe(target: Element): void {
    this.target = target;
  }
  disconnect(): void {
    Observer.all = Observer.all.filter((entry) => entry !== this);
  }
}

let root: Root;
let host: HTMLElement;
const cards = (): HTMLElement[] => [...host.querySelectorAll<HTMLElement>("article")];
const card = (name: string): HTMLElement => {
  const found = cards().find((entry) => entry.getAttribute("aria-label") === name);
  if (!found) throw new Error(`No card "${name}" in ${cards().map((entry) => entry.getAttribute("aria-label"))}`);
  return found;
};
const button = (within: Element, name: string): HTMLButtonElement =>
  [...within.querySelectorAll("button")].find((entry) =>
    (entry.getAttribute("aria-label") ?? entry.textContent ?? "").startsWith(name),
  )!;
const show = (target: Element): Promise<void> =>
  act(async () => Observer.all.filter((entry) => entry.target === target).forEach((entry) => entry.notify([{ isIntersecting: true }])));

async function open(first: string, ...rows: LearnWrite[]): Promise<void> {
  disk.rows = rows;
  saveTermPlace("all", first);
  await act(async () => root.render(createElement(LearnView, { onClose: vi.fn(), onToggleSidebar: vi.fn() })));
  await act(async () => button(host, "Terminology").click());
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal("IntersectionObserver", Observer);
  Observer.all = [];
  localStorage.clear();
  vi.clearAllMocks();
  disk.put.mockResolvedValue(undefined);
  resetLearnStore();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Terminology feed", () => {
  it("shows cards instead of the two modes, starting where you were", async () => {
    await open("term-nested-radius");
    expect(host.querySelector('[aria-label^="Way to learn"]')).toBeNull();
    expect(cards()).toHaveLength(8);
    expect(cards()[0].textContent).toContain("Nested corner radius");
    expect(cards()[0].textContent).toContain("What to ask for");
  });

  it("notes a card as seen after a moment, keeps the place, and loads more near the end", async () => {
    await open("term-scrim");
    vi.useFakeTimers();
    await show(card("Scrim (overlay)"));
    expect(getLearnState().tables.card.size).toBe(0);
    await act(async () => vi.advanceTimersByTime(1_300));
    expect(getLearnState().tables.card.get("term-scrim")).toMatchObject({ reviews: 1, box: 0 });
    expect(loadTermPlace("all")).toBe("term-scrim");
    await show(host.querySelector("[aria-hidden].h-px")!);
    expect(cards()).toHaveLength(16);
  });

  it("says when the dragged value is right", async () => {
    await open("term-nested-radius");
    const slider = card("Nested corner radius").querySelector<HTMLInputElement>('input[type="range"]')!;
    const status = (): string => card("Nested corner radius").querySelector('[role="status"]')!.innerHTML;
    expect(status()).toContain("Wrong:");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(slider, "16");
      slider.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(status()).toContain("Right:");
    expect(status()).toContain("40 − 24 = 16");
  });

  it("walks through a diagram's steps and stops on the one you pick", async () => {
    await open("term-webhook");
    vi.useFakeTimers();
    const webhook = cards()[0];
    expect(webhook.textContent).toContain("Someone pays.");
    await show(webhook);
    await act(async () => vi.advanceTimersByTime(2_700));
    expect(webhook.textContent).toContain("calls your address");
    await act(async () => button(webhook, "Step 1").click());
    await act(async () => vi.advanceTimersByTime(9_000));
    expect(webhook.textContent).toContain("Someone pays.");
  });

  it("asks which one is right, without giving it away, and keeps the first answer", async () => {
    await open("term-nested-radius");
    await show(host.querySelector("[aria-hidden].h-px")!);
    const which = card("Which one is right?");
    const [first, second] = which.querySelectorAll("button");
    expect(which.innerHTML).not.toMatch(/Right:|Wrong:/);
    await act(async () => first.click());
    const answer = which.querySelector('[role="status"]')!.textContent;
    expect(answer).toMatch(/^(Yes|Not this one)\./);
    expect(which.innerHTML).toContain("Right:");
    await act(async () => second.click());
    expect(which.querySelector('[role="status"]')!.textContent).toBe(answer);
  });

  it("opens an old answer's term from History, even one without a picture", async () => {
    await open("term-scrim", {
      kind: "attempt",
      value: {
        id: "a1",
        questionId: "term-breadcrumb",
        prompt: "Old question",
        track: "terminology",
        topic: "design",
        answer: "x",
        createdAt: Date.now(),
      },
    });
    await act(async () => button(host, "History").click());
    await act(async () => button(host, "Old question").click());
    await act(async () => button(host, "Open question").click());
    expect(cards()[0].textContent).toMatch(/breadcrumb/i);
  });
});
