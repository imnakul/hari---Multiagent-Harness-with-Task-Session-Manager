// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LearnWrite } from "../model/types";
import type { LearnAttempt } from "../model/types";

const disk = vi.hoisted(() => ({ rows: [] as unknown[], put: vi.fn(), remove: vi.fn() }));
const ask = vi.hoisted(() => vi.fn());
vi.mock("../model/records", async (original) => ({
  ...(await original<typeof import("../model/records")>()),
  listLearnRecords: () => Promise.resolve(disk.rows as LearnWrite[]),
  putLearnRecords: disk.put,
  deleteLearnRecord: disk.remove,
  learnFolder: () => Promise.resolve("C:/learn"),
}));
vi.mock("../../../integrations/harness/core/learnHelper", () => ({ askLearnAgent: ask }));
vi.mock("./AgentChoice", () => ({ AgentChoice: () => null }));
vi.mock("../../../app/shell/TitleBar", () => ({ OverlayNav: () => null }));
vi.mock("../../../app/shell/WindowControls", () => ({ WindowControls: () => null }));
vi.mock("../../sessions/ui/AgentMarkdown", () => ({
  AgentMarkdown: ({ text }: { text: string }) => text,
}));

import { getLearnState, resetLearnStore } from "../model/learnStore";
import { loadDraft } from "../model/prefs";
import { LearnView } from "./LearnView";

let root: Root;
let host: HTMLElement;
const onClose = vi.fn();

const attempt = (over: Partial<LearnAttempt> = {}): LearnAttempt => ({
  id: "a1",
  questionId: "design-loading",
  prompt: "How should loading feel?",
  track: "design",
  topic: "design",
  answer: "Use a skeleton",
  createdAt: Date.now(),
  ...over,
});
const feedback = {
  score: 2 as const,
  good: "Right idea",
  missing: "No number",
  stronger: "Say 300 ms",
  term: "Skeleton",
  by: "Codex",
  at: 1,
};

function button(name: string): HTMLButtonElement {
  const found = [...host.querySelectorAll("button")].find(
    (entry) =>
      entry.getAttribute("aria-label") === name ||
      (name.endsWith(": ") && entry.getAttribute("aria-label")?.startsWith(name)) || entry.textContent?.trim().startsWith(name),
  );
  if (!found) throw new Error(`No button "${name}" in: ${host.textContent}`);
  return found;
}
const click = (name: string): Promise<void> => act(async () => button(name).click());
const press = (key: string, target: EventTarget = document.body): Promise<void> =>
  act(async () => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
async function type(label: string, text: string): Promise<HTMLTextAreaElement> {
  const field = host.querySelector<HTMLTextAreaElement>(`[aria-label="${label}"]`)!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  return field;
}
const attempts = (): LearnAttempt[] => [...getLearnState().tables.attempt.values()];
const heading = (): string => host.querySelector("h2")?.textContent ?? "";

async function open(...rows: LearnWrite[]): Promise<void> {
  disk.rows = rows;
  await act(async () => root.render(createElement(LearnView, { onClose, onToggleSidebar: vi.fn() })));
  await click("Design");
  await choose("Way to learn", "Interactive");
}
async function choose(label: string, option: string): Promise<void> {
  await click(`${label}: `);
  await act(async () => {
    const found = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
      (entry) => entry.textContent?.trim() === option,
    );
    if (!found) throw new Error(`No option "${option}"`);
    found.click();
  });
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  vi.clearAllMocks();
  disk.put.mockResolvedValue(undefined);
  disk.remove.mockResolvedValue(undefined);
  resetLearnStore();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("Learn page", () => {
  it("saves an answer for later and lists it under Waiting", async () => {
    await open();
    const question = heading();
    await type("Your answer", "A person opens it to check leads");
    await click("Save for later");
    expect(ask).not.toHaveBeenCalled();
    expect(attempts()[0]).toMatchObject({ prompt: question, answer: "A person opens it to check leads" });
    expect(loadDraft(attempts()[0].questionId)).toBe("");
    await click("Waiting");
    expect(host.textContent).toContain("A person opens it to check leads");
  });

  it("marks several waiting answers in one request", async () => {
    ask.mockResolvedValue({
      ok: true,
      value: [
        { id: "a1", ...feedback },
        { id: "a2", ...feedback, score: 3 },
      ],
    });
    await open(
      { kind: "attempt", value: attempt() },
      { kind: "attempt", value: attempt({ id: "a2", questionId: "design-delete" }) },
    );
    await click("Waiting");
    await click("Get feedback on all 2");
    expect(ask).toHaveBeenCalledTimes(1);
    expect(attempts().map((entry) => entry.feedback?.score)).toEqual([2, 3]);
    expect(host.textContent).toContain("Nothing is waiting");
  });

  it("keeps the draft when you leave the question, and the text when saving fails", async () => {
    await open();
    const question = heading();
    await type("Your answer", "Half an answer");
    await click("Next question");
    expect(heading()).not.toBe(question);
    await click("Previous question");
    disk.put.mockRejectedValueOnce(new Error("Disk full"));
    await click("Save for later");
    expect(host.textContent).toContain("Couldn't save. Disk full");
    expect(host.querySelector<HTMLTextAreaElement>('[aria-label="Your answer"]')!.value).toBe("Half an answer");
    expect(attempts()).toEqual([]);
  });

  it("improves a marked answer as a new attempt", async () => {
    await open({ kind: "attempt", value: attempt({ feedback }) });
    await click("History");
    await click("How should loading feel?");
    await click("Open question");
    expect(host.textContent).toContain("Say 300 ms");
    await click("Show model answer");
    expect(host.querySelector('[aria-label="Model answer"]')?.textContent).toContain("Examples");
    await click("Rewrite for a new score");
    expect(host.textContent).toContain("Missing last time: No number");
    expect(host.textContent).not.toContain("Say 300 ms");
    await type("Your answer", "A skeleton after 300 ms");
    await click("Save for later");
    expect(attempts()).toHaveLength(2);
    expect(attempts()[0].feedback).toEqual(feedback);
  });

  it("holds the answer back until it is revealed, then schedules the card", async () => {
    await open();
    await choose("Way to learn", "Read");
    const first = heading();
    expect(host.querySelector('[aria-label="Model answer"]')).toBeNull();
    await press("2");
    expect(getLearnState().tables.card.size).toBe(0);
    await press(" ");
    expect(host.querySelector('[aria-label="Model answer"]')).not.toBeNull();
    await press("1");
    expect(heading()).not.toBe(first);
    const [card] = [...getLearnState().tables.card.values()];
    expect(card).toMatchObject({ box: 0, lapses: 1 });
    await click("Undo last");
    expect(heading()).toBe(first);
    expect(getLearnState().tables.card.size).toBe(0);
  });

  it("saves a question, removes it and brings it back with Undo", async () => {
    await open();
    const question = heading();
    await click("Save question");
    await click("Saved");
    expect(host.textContent).toContain(question);
    await click("Remove question from Saved");
    expect(host.textContent).toContain("Nothing saved yet");
    await click("Undo");
    expect(host.textContent).toContain(question);
  });

  it("sends only a hint request before the answer is shown", async () => {
    ask.mockResolvedValue({ ok: true, value: "Think about who opens it." });
    await open();
    const field = await type("Ask about this question", "What does this mean?");
    await press("Enter", field);
    expect(ask.mock.calls[0][0].prompt).toContain("have NOT seen the model answer");
    expect(host.textContent).toContain("Think about who opens it.");
  });

  it("leaves the text field on the first Escape and closes on the second", async () => {
    await open();
    const field = await type("Your answer", "Half");
    field.focus();
    await press("Escape", field);
    expect(onClose).not.toHaveBeenCalled();
    await press("Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
