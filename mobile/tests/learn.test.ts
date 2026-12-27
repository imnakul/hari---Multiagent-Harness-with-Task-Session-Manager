import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SyncRecord } from "@/features/cloud/cloudCrypto";
import { applyReply, changesAfter, closeLearnDb, readCursor } from "@/features/learn/learnDb";
import { setLearnAgent } from "@/features/learn/learnAgent";
import {
  getLearnJobs,
  makeMore,
  requestFeedback,
  resetLearnJobs,
  sendTalk,
  setComputerOutdated,
  stopLearnJob,
  takeJobsSignal,
} from "@/features/learn/learnJobs";
import { getLearnState, onLearnWrite, removeLearn, resetLearnStore, saveLearn } from "@/features/learn/learnStore";
import { feedbackJob, makeMoreJob, talkJob } from "@/features/learn/shared/jobKeys";
import { STARTER_QUESTIONS } from "@/features/learn/shared/bank";
import type { LearnAttempt } from "@/features/learn/shared/types";
import { setLearnComputer, syncLearn, type LearnCommand } from "@/features/learn/syncLearn";

// Fork (Hari, L-565): Learn on the phone. Its database is a real SQLite one in
// memory; the computer is a stand-in that follows learn.rs's rules.
const phone = vi.hoisted(() => ({
  kv: new Map<string, string>(),
  db: null as unknown,
  notices: [] as string[],
}));

vi.mock("expo-sqlite/kv-store", () => ({
  default: {
    getItemSync: (key: string) => phone.kv.get(key) ?? null,
    setItemSync: (key: string, value: string) => void phone.kv.set(key, value),
    setItem: (key: string, value: string) => Promise.resolve(void phone.kv.set(key, value)),
    removeItem: (key: string) => Promise.resolve(phone.kv.delete(key)),
  },
}));
vi.mock("@/ui/notices", () => ({ showNotice: (title: string) => void phone.notices.push(title) }));
vi.mock("expo-sqlite", () => ({
  openDatabaseSync: () => {
    const db = phone.db as DatabaseSync;
    return {
      execSync: (sql: string) => db.exec(sql),
      runSync: (sql: string, values: SQLInputValue[]) => db.prepare(sql).run(...values),
      getFirstSync: (sql: string, values: SQLInputValue[]) => db.prepare(sql).get(...values) ?? null,
      getAllSync: (sql: string, values: SQLInputValue[]) => db.prepare(sql).all(...values),
      withTransactionSync: (run: () => void) => {
        db.exec("BEGIN");
        try {
          run();
          db.exec("COMMIT");
        } catch (reason) {
          db.exec("ROLLBACK");
          throw reason;
        }
      },
    };
  },
}));

class Computer {
  rows = new Map<string, SyncRecord & { rev: number }>();
  rev = 0;
  jobs: Record<string, unknown> = {};
  calls: { method: string; params: Record<string, unknown> }[] = [];
  /** Runs while a request is away. */
  during: (() => void) | null = null;
  page = 500;

  put(record: Omit<SyncRecord, "deleted"> & { deleted?: boolean }) {
    this.rev += 1;
    this.rows.set(`${record.kind}/${record.id}`, { deleted: false, ...record, rev: this.rev });
  }

  command = (async (method: string, params: Record<string, unknown> = {}) => {
    this.calls.push({ method, params });
    const during = this.during;
    this.during = null;
    during?.();
    if (method !== "learn.sync") return null;
    const sent = params.records as SyncRecord[];
    const kept = new Set<string>();
    for (const record of sent) {
      const key = `${record.kind}/${record.id}`;
      const before = this.rows.get(key);
      if (before && before.updatedAt >= record.updatedAt) continue;
      this.put(record);
      kept.add(key);
    }
    const since = params.since as number | null;
    const found = [...this.rows.entries()]
      .filter(([, row]) => since === null || row.rev > since)
      .sort(([, a], [, b]) => a.rev - b.rev);
    const slice = found.slice(0, this.page);
    const more = found.length > slice.length;
    return {
      records: slice
        .filter(([key]) => !kept.has(key))
        .map(([, { rev: _rev, ...record }]) => record),
      rev: more ? slice.at(-1)![1].rev : this.rev,
      more,
      jobs: this.jobs,
    };
  }) as LearnCommand;
}

const question = STARTER_QUESTIONS[0]!;
const attempt = (id: string, change: Partial<LearnAttempt> = {}): LearnAttempt => ({
  id,
  questionId: question.id,
  track: question.track,
  topic: question.topic,
  prompt: question.prompt,
  answer: `Answer ${id}`,
  createdAt: 1_000,
  ...change,
});
const asRecord = (value: LearnAttempt, updatedAt: number): Omit<SyncRecord, "deleted"> => ({
  kind: "attempt",
  id: value.id,
  json: JSON.stringify(value),
  updatedAt,
});
const attempts = () => getLearnState().tables.attempt;

let computer: Computer;

beforeEach(() => {
  phone.db = new DatabaseSync(":memory:");
  phone.kv.clear();
  phone.notices.length = 0;
  closeLearnDb();
  resetLearnStore();
  resetLearnJobs();
  setLearnAgent(null);
  computer = new Computer();
  setLearnComputer(null);
});

const connect = (fingerprint = "fp-1") => setLearnComputer({ fingerprint, command: computer.command });

describe("records on the phone", () => {
  it("keeps answers without a computer, across a restart", () => {
    saveLearn({ kind: "attempt", value: attempt("a1") });
    closeLearnDb();
    resetLearnStore();
    expect(attempts().get("a1")?.answer).toBe("Answer a1");
  });

  it("shows nothing it couldn't save", () => {
    const wrote = vi.fn();
    const stop = onLearnWrite(wrote);
    getLearnState();
    (phone.db as DatabaseSync).exec("DROP TABLE records");
    expect(() => saveLearn({ kind: "attempt", value: attempt("a1") })).toThrow();
    expect(attempts().size).toBe(0);
    expect(wrote).not.toHaveBeenCalled();
    stop();
  });

  it("replaces a copy whose date is ahead of this phone's clock", async () => {
    computer.put(asRecord(attempt("a1"), Date.now() + 3_600_000));
    connect();
    await syncLearn();
    saveLearn({ kind: "attempt", value: attempt("a1", { answer: "Changed here" }) });
    await syncLearn();
    expect(computer.rows.get("attempt/a1")?.json).toContain("Changed here");
  });
});

describe("syncing", () => {
  it("trades both sides' records, then has nothing left to send", async () => {
    saveLearn({ kind: "attempt", value: attempt("mine") });
    computer.put(asRecord(attempt("theirs"), 5));
    connect();
    await syncLearn();
    expect([...attempts().keys()].sort()).toEqual(["mine", "theirs"]);
    expect(computer.rows.has("attempt/mine")).toBe(true);
    await syncLearn();
    expect(computer.calls.at(-1)?.params).toEqual({ since: computer.rev, records: [] });
  });

  it("carries deletions both ways", async () => {
    saveLearn({ kind: "attempt", value: attempt("a1") }, { kind: "attempt", value: attempt("a2") });
    connect();
    await syncLearn();
    removeLearn("attempt", "a1");
    computer.put({ kind: "attempt", id: "a2", json: "{}", updatedAt: Date.now() + 10, deleted: true });
    await syncLearn();
    expect(computer.rows.get("attempt/a1")?.deleted).toBe(true);
    expect(attempts().size).toBe(0);
  });

  it("sends what was saved while a request was away", async () => {
    saveLearn({ kind: "attempt", value: attempt("a1") });
    computer.during = () => saveLearn({ kind: "attempt", value: attempt("a2") });
    connect();
    await syncLearn();
    expect(computer.rows.has("attempt/a2")).toBe(true);
  });

  it("sends the same records again after an answer that never came", async () => {
    saveLearn({ kind: "attempt", value: attempt("a1") });
    setLearnComputer({ fingerprint: "fp-1", command: () => Promise.reject(new Error("lost")) });
    await expect(syncLearn()).rejects.toThrow("lost");
    connect();
    await syncLearn();
    expect(computer.rows.has("attempt/a1")).toBe(true);
  });

  it("goes through long histories in parts", async () => {
    saveLearn(...Array.from({ length: 450 }, (_, i) => ({ kind: "attempt" as const, value: attempt(`p${i}`) })));
    for (let i = 0; i < 30; i += 1) computer.put(asRecord(attempt(`c${i}`), 5));
    computer.page = 7;
    connect();
    await syncLearn();
    expect(attempts().size).toBe(480);
    expect(computer.rows.size).toBe(480);
    expect(changesAfter(readCursor("fp-1").pushed).records).toEqual([]);
  });

  it("keeps a place per computer", async () => {
    saveLearn({ kind: "attempt", value: attempt("a1") });
    connect();
    await syncLearn();
    const second = new Computer();
    setLearnComputer({ fingerprint: "fp-2", command: second.command });
    await syncLearn();
    expect(second.rows.has("attempt/a1")).toBe(true);
  });

  it("sends everything again to a computer that lost its records", async () => {
    saveLearn({ kind: "attempt", value: attempt("a1") }, { kind: "attempt", value: attempt("a2") });
    connect();
    await syncLearn();
    computer.rows.clear();
    computer.rev = 0;
    await syncLearn();
    expect(computer.rows.size).toBe(2);
  });

  it("keeps the newer copy, and the computer's on a tie", () => {
    saveLearn({ kind: "attempt", value: attempt("a1") });
    const { records, last } = changesAfter(0);
    const mine = records[0]!;
    const reply = (updatedAt: number, answer: string) => ({
      rev: 1,
      records: [{ ...mine, updatedAt, json: JSON.stringify(attempt("a1", { answer })) }],
    });
    expect(applyReply("fp", last, reply(mine.updatedAt - 1, "older")).taken).toEqual([]);
    expect(applyReply("fp", last, reply(mine.updatedAt, "tie")).taken).toHaveLength(1);
  });
});

describe("AI work", () => {
  const jobCall = () => computer.calls.find((call) => call.method === "learn.job");

  it("saves the answer on the computer before asking for feedback", async () => {
    saveLearn({ kind: "attempt", value: attempt("a1") });
    connect();
    await requestFeedback(["a1"]);
    expect(computer.calls.map((call) => call.method)).toEqual(["learn.sync", "learn.job", "learn.sync"]);
    expect(computer.calls[0]?.params.records).toHaveLength(1);
    expect(jobCall()?.params).toEqual({ action: "feedback", ids: ["a1"], keys: [feedbackJob("a1")] });
  });

  it("names the model picked on this phone", async () => {
    setLearnAgent({ provider: "codex", model: "m", settings: { effort: "low" }, accountId: "acc", label: "M · Low" });
    connect();
    await makeMore("design");
    expect(jobCall()?.params.agent).toEqual({
      provider: "codex",
      model: "m",
      settings: { effort: "low" },
      accountId: "acc",
    });
  });

  it("keeps a message sent without the computer, and says why there is no reply", async () => {
    sendTalk({ question, text: " Why? ", answerShown: false });
    await vi.waitFor(() => expect(getLearnJobs().get(talkJob(question.id))?.state).toBe("failed"));
    expect(getLearnState().tables.talk.get(question.id)?.messages.map((m) => m.text)).toEqual(["Why?"]);
    expect(getLearnJobs().get(talkJob(question.id))).toMatchObject({
      message: expect.stringContaining("Connect to your computer"),
    });
  });

  it("says when the computer's Hari is too old", async () => {
    setComputerOutdated(true);
    await requestFeedback(["a1"]);
    expect(getLearnJobs().get(feedbackJob("a1"))).toMatchObject({
      message: expect.stringContaining("Update Hari"),
    });
  });

  it("holds finished work on screen until its result is here", async () => {
    connect();
    const key = feedbackJob("a1");
    saveLearn({ kind: "attempt", value: attempt("a1") });
    computer.jobs = { [key]: { state: "running" } };
    await requestFeedback(["a1"]);
    expect(getLearnJobs().get(key)?.state).toBe("running");
    const feedback = { score: 2 as const, good: "g", missing: "m", stronger: "s", term: "t", by: "Codex", at: 1 };
    computer.jobs = {};
    computer.put(asRecord(attempt("a1", { feedback }), Date.now() + 10));
    takeJobsSignal({ jobs: {} });
    expect(getLearnJobs().get(key)?.state).toBe("running");
    await vi.waitFor(() => expect(getLearnJobs().has(key)).toBe(false));
    expect(attempts().get("a1")?.feedback?.score).toBe(2);
  });

  it("says when new questions this phone asked for are here", async () => {
    connect();
    computer.jobs = { [makeMoreJob("product")]: { state: "running" } };
    await makeMore("product");
    expect(phone.notices).toEqual([]);
    computer.jobs = {};
    takeJobsSignal({ jobs: {} });
    await vi.waitFor(() => expect(phone.notices).toEqual(["New questions are ready"]));
  });

  it("stops work at once, on the computer too", async () => {
    connect();
    const key = makeMoreJob("design");
    computer.jobs = { [key]: { state: "running" } };
    await makeMore("design");
    stopLearnJob(key);
    expect(getLearnJobs().has(key)).toBe(false);
    expect(computer.calls.at(-1)).toEqual({ method: "learn.job", params: { action: "stop", keys: [key] } });
  });
});
