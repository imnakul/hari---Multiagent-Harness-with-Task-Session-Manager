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

const next = (): Promise<void> => act(async () => button(host, "Next card").click());
const title = (): string | null | undefined => cards()[0]?.getAttribute("aria-label");

async function open(first: string, ...rows: LearnWrite[]): Promise<void> {
  disk.rows = rows;
  saveTermPlace("all", first);
  await act(async () => root.render(createElement(LearnView, { onClose: vi.fn(), onToggleSidebar: vi.fn() })));
  await act(async () => button(host, "Terminology").click());
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal("IntersectionObserver", Observer);
  // happy-dom rejects a cancelled animation's promise, which browsers keep quiet.
  vi.spyOn(Element.prototype, "animate").mockReturnValue({ cancel: vi.fn() } as unknown as Animation);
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
  vi.restoreAllMocks();
});

describe("Terminology cards", () => {
  it("shows one card instead of the two modes, starting where you were", async () => {
    await open("term-nested-radius");
    expect(host.querySelector('[aria-label^="Way to learn"]')).toBeNull();
    expect(cards()).toHaveLength(1);
    expect(title()).toBe("Nested corner radius");
    expect(cards()[0].textContent).toContain("What to ask for");
    expect(cards()[0].textContent).toContain("Facts and usual values");
  });

  it("notes a card as seen after a moment and keeps the place", async () => {
    vi.useFakeTimers();
    await open("term-scrim");
    expect(getLearnState().tables.card.size).toBe(0);
    await act(async () => vi.advanceTimersByTime(1_300));
    expect(getLearnState().tables.card.get("term-scrim")).toMatchObject({ reviews: 1, box: 0 });
    await next();
    expect(loadTermPlace("all")).not.toBe("term-scrim");
  });

  it("goes to the next card and back, with buttons or arrow keys", async () => {
    await open("term-scrim");
    const first = title();
    expect(button(host, "Previous card").disabled).toBe(true);
    await next();
    expect(title()).not.toBe(first);
    await act(async () => button(host, "Previous card").click());
    expect(title()).toBe(first);
    const press = (target: EventTarget, key: string): Promise<void> =>
      act(async () => void target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })));
    await press(document.body, "ArrowRight");
    expect(title()).not.toBe(first);
    await press(document.body, "ArrowLeft");
    expect(title()).toBe(first);
  });

  it("leaves the arrow keys to a slider", async () => {
    await open("term-nested-radius");
    const slider = host.querySelector('input[type="range"]')!;
    await act(async () => void slider.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })));
    expect(title()).toBe("Nested corner radius");
  });

  it("marks a card as read in place, and brings it back with Include read", async () => {
    await open("term-scrim");
    await act(async () => button(host, "Mark as read").click());
    expect(getLearnState().tables.card.get("term-scrim")?.readAt).toBeGreaterThan(0);
    expect(title()).toBe("Scrim (overlay)");
    expect(cards()[0].textContent).toContain("Read");
    expect(host.textContent).toContain("1 of 66 read");
    // Another topic and back: it is left out now, until asked for.
    await act(async () => button(host, "Design").click());
    await act(async () => button(host, "Terminology").click());
    expect(title()).not.toBe("Scrim (overlay)");
    saveTermPlace("all", "term-scrim");
    await act(async () => host.querySelector<HTMLElement>('[role="switch"][aria-label="Include read"]')!.click());
    expect(title()).toBe("Scrim (overlay)");
    await act(async () => button(host, "Read").click());
    expect(getLearnState().tables.card.get("term-scrim")?.readAt).toBeUndefined();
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
    vi.useFakeTimers();
    await open("term-webhook");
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
    for (let step = 0; step < 10; step += 1) await next();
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
