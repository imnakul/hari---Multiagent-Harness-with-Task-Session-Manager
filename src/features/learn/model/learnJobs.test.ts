// @vitest-environment happy-dom
import { invoke } from "@tauri-apps/api/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { askLearnAgent } from "../../../integrations/harness/core/learnHelper";
import { feedbackJob, makeMoreJob, talkJob } from "./jobKeys";
import {
  dismissLearnJob,
  getLearnJobs,
  makeMore,
  requestFeedback,
  sendTalk,
  stopLearnJob,
} from "./learnJobs";
import { getLearnState, loadLearn, removeLearn, resetLearnStore, saveLearn } from "./learnStore";
import type { LearnAgent } from "./prefs";
import type { LearnAttempt, LearnQuestion } from "./types";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("../../../integrations/harness/core/learnHelper", () => ({ askLearnAgent: vi.fn() }));

const agent: LearnAgent = { provider: "codex", model: "gpt", settings: {} };
const question: LearnQuestion = {
  id: "design-loading",
  track: "design",
  topic: "design",
  prompt: "P",
  answer: "A",
  checklist: [],
  origin: "starter",
};
const attempt = (id: string): LearnAttempt => ({
  id,
  questionId: "design-loading",
  prompt: "P",
  track: "design",
  topic: "design",
  answer: "mine",
  createdAt: 1,
});
const add = (...ids: string[]): Promise<void> =>
  saveLearn(...ids.map((id) => ({ kind: "attempt" as const, value: attempt(id) })));
const reply = (value: unknown): void => {
  vi.mocked(askLearnAgent).mockImplementationOnce(async (input) => {
    const parsed = input.parse(typeof value === "string" ? value : JSON.stringify(value));
    return parsed === null
      ? { ok: false, cancelled: false, message: "unreadable" }
      : { ok: true, value: parsed };
  });
};
const marks = (...ids: string[]): object => ({
  results: ids.map((id) => ({ id, score: 2, good: "g", missing: "m", stronger: "s", term: "t" })),
});

beforeEach(() => {
  resetLearnStore();
  for (const key of getLearnJobs().keys()) dismissLearnJob(key);
  vi.mocked(askLearnAgent).mockReset();
  vi.mocked(invoke).mockReset();
  vi.mocked(invoke).mockResolvedValue("C:/learn");
});

describe("learn store", () => {
  it("loads what it can read and skips the rest", async () => {
    vi.mocked(invoke).mockResolvedValueOnce([
      { kind: "attempt", id: "a", json: JSON.stringify(attempt("a")), updatedAt: 1 },
      { kind: "attempt", id: "b", json: "{", updatedAt: 1 },
      { kind: "future", id: "c", json: "{}", updatedAt: 1 },
    ]);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await loadLearn();
    expect(getLearnState().status).toBe("ready");
    expect([...getLearnState().tables.attempt.keys()]).toEqual(["a"]);
  });

  it("puts the old value back when saving or deleting fails", async () => {
    await add("a");
    vi.mocked(invoke).mockRejectedValueOnce(new Error("disk full"));
    await expect(
      saveLearn({ kind: "attempt", value: { ...attempt("a"), answer: "new" } }),
    ).rejects.toThrow("disk full");
    expect(getLearnState().tables.attempt.get("a")?.answer).toBe("mine");
    vi.mocked(invoke).mockRejectedValueOnce(new Error("locked"));
    await expect(removeLearn("attempt", "a")).rejects.toThrow("locked");
    expect(getLearnState().tables.attempt.has("a")).toBe(true);
  });
});

describe("learn jobs", () => {
  it("marks waiting answers in groups and saves the feedback", async () => {
    const ids = ["1", "2", "3", "4", "5", "6"];
    await add(...ids);
    reply(marks(...ids.slice(0, 5)));
    reply(marks("6"));
    await requestFeedback(ids, agent);
    expect(askLearnAgent).toHaveBeenCalledTimes(2);
    for (const id of ids) {
      expect(getLearnState().tables.attempt.get(id)?.feedback).toMatchObject({ score: 2 });
    }
    expect(getLearnJobs().size).toBe(0);
  });

  it("keeps an answer waiting when the reply skipped it", async () => {
    await add("1", "2");
    reply(marks("1"));
    await requestFeedback(["1", "2"], agent);
    expect(getLearnState().tables.attempt.get("2")?.feedback).toBeUndefined();
    expect(getLearnJobs().get(feedbackJob("2"))).toMatchObject({ state: "failed" });
    expect(getLearnJobs().has(feedbackJob("1"))).toBe(false);
  });

  it("doesn't bring back an answer deleted while it was being marked", async () => {
    await add("1");
    vi.mocked(askLearnAgent).mockImplementationOnce(async (input) => {
      await removeLearn("attempt", "1");
      return { ok: true, value: input.parse(JSON.stringify(marks("1")))! };
    });
    await requestFeedback(["1"], agent);
    expect(getLearnState().tables.attempt.has("1")).toBe(false);
    expect(getLearnJobs().size).toBe(0);
  });

  it("stops at once and can be asked again straight away", async () => {
    await add("1");
    let finish = (): void => undefined;
    vi.mocked(askLearnAgent).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ ok: false, cancelled: true, message: "" });
        }),
    );
    const first = requestFeedback(["1"], agent);
    await vi.waitFor(() => expect(askLearnAgent).toHaveBeenCalledOnce());
    stopLearnJob(feedbackJob("1"));
    expect(getLearnJobs().size).toBe(0);
    reply(marks("1"));
    const second = requestFeedback(["1"], agent);
    expect(getLearnJobs().get(feedbackJob("1"))).toEqual({ state: "running" });
    finish();
    await Promise.all([first, second]);
    expect(getLearnState().tables.attempt.get("1")?.feedback?.score).toBe(2);
  });

  it("keeps the learner's message when a reply fails, and tries again without repeating it", async () => {
    vi.mocked(askLearnAgent).mockResolvedValueOnce({ ok: false, cancelled: false, message: "Codex needs sign-in." });
    await sendTalk({ question, text: "Why 1 second?", answerShown: true, agent });
    expect(getLearnJobs().get(talkJob(question.id))).toEqual({ state: "failed", message: "Codex needs sign-in." });
    reply("Because attention holds.");
    await sendTalk({ question, answerShown: true, agent });
    expect(getLearnState().tables.talk.get(question.id)?.messages.map(({ role, text }) => [role, text])).toEqual([
      ["you", "Why 1 second?"],
      ["teacher", "Because attention holds."],
    ]);
    expect(getLearnJobs().size).toBe(0);
  });

  it("adds made questions as unverified ones", async () => {
    reply({ questions: [{ topic: "ai", prompt: "Brand new", answer: "Yes", checklist: [] }] });
    await makeMore("product", agent);
    expect([...getLearnState().tables.question.values()]).toMatchObject([
      { prompt: "Brand new", track: "product", topic: "ai", origin: "generated" },
    ]);
    expect(getLearnJobs().has(makeMoreJob("product"))).toBe(false);
  });
});
