// @vitest-environment happy-dom
import { invoke } from "@tauri-apps/api/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { askLearnAgent } from "../../../integrations/harness/core/learnHelper";
import { feedbackJob, talkJob } from "./jobKeys";
import { dismissLearnJob, getLearnJobs, stopLearnJob } from "./learnJobs";
import { answerLearnJob } from "./learnPhone";
import { getLearnState, reloadLearn, resetLearnStore, saveLearn } from "./learnStore";
import type { LearnTalk, LearnWrite } from "./types";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), isTauri: () => false }));
vi.mock("../../../integrations/harness/core/learnHelper", () => ({ askLearnAgent: vi.fn() }));

/** What the computer has on disk, as the phone left it. */
let disk: LearnWrite[] = [];
const calls = (command: string): unknown[] =>
  vi.mocked(invoke).mock.calls.filter(([name]) => name === command).map(([, args]) => args);

const attempt: LearnWrite = {
  kind: "attempt",
  value: {
    id: "a",
    questionId: "design-loading",
    prompt: "P",
    track: "design",
    topic: "design",
    answer: "mine",
    createdAt: 1,
  },
};
const talk = (...roles: ("you" | "teacher")[]): LearnWrite => ({
  kind: "talk",
  value: {
    id: "design-loading",
    prompt: "P",
    messages: roles.map((role, at) => ({ role, text: `m${at}`, at })),
    updatedAt: 1,
  },
});

beforeEach(() => {
  resetLearnStore();
  for (const key of getLearnJobs().keys()) {
    stopLearnJob(key);
    dismissLearnJob(key);
  }
  disk = [];
  vi.mocked(askLearnAgent).mockReset();
  vi.mocked(askLearnAgent).mockReturnValue(new Promise(() => undefined));
  vi.mocked(invoke).mockReset();
  vi.mocked(invoke).mockImplementation(async (command, args) => {
    if (command === "learn_list") {
      return disk.map(({ kind, value }) => ({ kind, id: value.id, json: JSON.stringify(value), updatedAt: 1 }));
    }
    if (command === "learn_put") {
      const { records } = args as { records: { kind: string; id: string; json: string }[] };
      for (const { kind, id, json } of records) {
        disk = disk.filter((write) => write.kind !== kind || write.value.id !== id);
        disk.push({ kind, value: JSON.parse(json) } as LearnWrite);
      }
    }
    return "C:/learn";
  });
});

describe("learn on the phone", () => {
  it("marks an answer that was just synced, with the phone's choice of model", async () => {
    disk = [attempt];
    const agent = { provider: "antigravity-cli", model: "gemini", settings: {} };
    await expect(answerLearnJob({ action: "feedback", ids: ["a", "gone"], agent })).resolves.toEqual({
      started: true,
    });
    await vi.waitFor(() => expect(askLearnAgent).toHaveBeenCalledOnce());
    expect(vi.mocked(askLearnAgent).mock.calls[0][0].target.provider).toBe("antigravity-cli");
    expect([...getLearnJobs().keys()]).toEqual([feedbackJob("a")]);
  });

  it("answers the last message once, however often it is asked", async () => {
    disk = [talk("you")];
    vi.mocked(askLearnAgent).mockResolvedValue({ ok: true, value: "Because." });
    const ask = { action: "talk", questionId: "design-loading", answerShown: false };
    await answerLearnJob(ask);
    await vi.waitFor(() => {
      const saved = disk.find((write) => write.kind === "talk")?.value as LearnTalk;
      expect(saved.messages.map((message) => message.role)).toEqual(["you", "teacher"]);
    });
    await answerLearnJob(ask);
    expect(askLearnAgent).toHaveBeenCalledOnce();
    expect(getLearnJobs().has(talkJob("design-loading"))).toBe(false);
  });

  it("stops work, and says so even when none is left here", async () => {
    disk = [attempt];
    await answerLearnJob({ action: "feedback", ids: ["a"] });
    await answerLearnJob({ action: "stop", keys: [feedbackJob("a")] });
    expect(getLearnJobs().size).toBe(0);
    expect(calls("learn_jobs")).toEqual([{ jobs: {} }]);
  });

  it("refuses what it doesn't have or doesn't know", async () => {
    await expect(answerLearnJob({ action: "feedback", ids: ["x"] })).rejects.toThrow("Try again");
    await expect(answerLearnJob({ action: "talk", questionId: "x" })).rejects.toThrow("Try again");
    await expect(answerLearnJob({ action: "more", track: "cooking" })).rejects.toThrow("subject");
    await expect(answerLearnJob({ action: "other" })).rejects.toThrow("request");
  });
});

describe("reading Learn again", () => {
  it("never drops a change made while it reads", async () => {
    disk = [attempt];
    const reading = reloadLearn();
    const saving = saveLearn({ kind: "setting", value: { id: "profile", text: "me" } });
    expect(getLearnState().tables.setting.get("profile")?.text).toBe("me");
    await Promise.all([reading, saving]);
    expect(getLearnState().tables.setting.get("profile")?.text).toBe("me");
    expect([...getLearnState().tables.attempt.keys()]).toEqual(["a"]);
  });
});
