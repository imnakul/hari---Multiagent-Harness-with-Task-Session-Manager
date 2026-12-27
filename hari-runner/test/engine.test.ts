import path from "node:path";
import { describe, expect, it } from "vitest";
import { RunnerError, type ErrorCode } from "../src/errors.js";
import { fakeProvider, hang, harness, HOUR, MINUTE, say, START, tempFolder } from "./helpers.js";

const fail = (code: ErrorCode, resetAt?: number) => (): never => {
  throw new RunnerError(code, code, resetAt === undefined ? {} : { resetAt: new Date(resetAt) });
};

describe("running jobs", () => {
  it("runs a job now and saves the answer", async () => {
    const { engine, settle } = harness([fakeProvider("claude")]);
    const { job } = engine.createJob({ prompt: "hi" });
    await settle();
    expect(engine.getJob(job.id)).toMatchObject({ status: "succeeded", result: { text: "claude answer", provider: "claude" } });
  });

  it("holds a future job until its time", async () => {
    const claude = fakeProvider("claude");
    const { engine, advance } = harness([claude]);
    engine.createJob({ prompt: "hi", runAt: new Date(START + HOUR).toISOString() });
    await advance(59 * MINUTE);
    expect(claude.calls).toHaveLength(0);
    await advance(MINUTE);
    expect(claude.calls).toHaveLength(1);
  });

  it("runs one job at a time per provider", async () => {
    const claude = fakeProvider("claude", hang);
    const { engine, settle } = harness([claude]);
    const first = engine.createJob({ prompt: "one" }).job;
    engine.createJob({ prompt: "two" });
    await settle();
    expect(claude.calls).toHaveLength(1);
    claude.answer = () => say("done");
    engine.cancelJob(first.id);
    await settle();
    expect(claude.calls.map((call) => call.prompt)).toEqual(["one", "two"]);
  });

  it("returns the first job when the same key is sent twice, and rejects a different request", async () => {
    const claude = fakeProvider("claude");
    const { engine, settle } = harness([claude]);
    const first = engine.createJob({ prompt: "hi", idempotencyKey: "post-1" });
    const second = engine.createJob({ prompt: "hi", idempotencyKey: "post-1" });
    await settle();
    expect(second).toMatchObject({ created: false, job: { id: first.job.id } });
    expect(claude.calls).toHaveLength(1);
    expect(() => engine.createJob({ prompt: "other", idempotencyKey: "post-1" })).toThrow(/different request/);
  });

  it("refuses unknown providers, bad schemas and jobs that are already useless", () => {
    const { engine } = harness([fakeProvider("claude")]);
    expect(() => engine.createJob({ prompt: "hi", provider: "nope" })).toThrow(/Unknown or switched-off provider: nope/);
    expect(() => engine.createJob({ prompt: "hi", schema: { type: "object", properties: 5 } })).toThrow(/not valid JSON Schema/);
    expect(() => engine.createJob({ prompt: "hi", runAt: "2020-01-01T00:00:00Z" })).toThrow(/too far in the past/);
  });
});

describe("the computer was off", () => {
  it("still runs a job that is late but useful", async () => {
    const claude = fakeProvider("claude");
    const { engine, advance } = harness([claude]);
    const { job } = engine.createJob({ prompt: "hi", runAt: new Date(START + HOUR).toISOString(), usefulForMinutes: 120 });
    await advance(2 * HOUR);
    expect(engine.getJob(job.id)?.status).toBe("succeeded");
  });

  it("marks a job missed when it is too late", async () => {
    const claude = fakeProvider("claude");
    const { engine, advance } = harness([claude]);
    const { job } = engine.createJob({ prompt: "hi", runAt: new Date(START + HOUR).toISOString(), usefulForMinutes: 30 });
    await advance(5 * HOUR);
    expect(engine.getJob(job.id)).toMatchObject({ status: "missed", error: { code: "missed" } });
    expect(claude.calls).toHaveLength(0);
  });

  it("continues interrupted and waiting jobs after a restart", async () => {
    const database = path.join(tempFolder(), "jobs.db");
    const clock = { now: START };
    const before = harness([fakeProvider("claude", hang)], { database, clock });
    const { job } = before.engine.createJob({ prompt: "hi" });
    await before.settle();
    await before.engine.stop();
    expect(before.engine.getJob(job.id)).toMatchObject({ status: "queued", attempts: 0 });
    before.store.close();

    const after = harness([fakeProvider("claude")], { database, clock });
    after.engine.start();
    await after.settle();
    expect(after.engine.getJob(job.id)?.status).toBe("succeeded");
    await after.engine.stop();
    after.store.close();
  });

  it("gives up on a job that was running each time the runner crashed", async () => {
    const database = path.join(tempFolder(), "jobs.db");
    const setup = harness([fakeProvider("claude", hang)], { database });
    const { job } = setup.engine.createJob({ prompt: "hi" });
    for (let crash = 0; crash < 3; crash += 1) {
      setup.store.markRunning(job.id, START);
      setup.store.recoverInterrupted(START);
    }
    setup.store.close();
    const claude = fakeProvider("claude");
    const after = harness([claude], { database });
    after.engine.start();
    await after.settle();
    expect(after.engine.getJob(job.id)?.status).toBe("failed");
    expect(claude.calls).toHaveLength(0);
    await after.engine.stop();
    after.store.close();
  });
});

describe("plan limits", () => {
  it("waits for the reset time, then runs, without using up attempts", async () => {
    const claude = fakeProvider("claude", fail("limit_reached", START + 3 * HOUR));
    const { engine, advance, settle } = harness([claude]);
    const { job } = engine.createJob({ prompt: "hi" });
    await settle();
    expect(engine.getJob(job.id)).toMatchObject({ status: "queued", waitingFor: "limit", attempts: 0 });
    claude.answer = () => say("later");
    await advance(2 * HOUR);
    expect(claude.calls).toHaveLength(1);
    await advance(HOUR + MINUTE);
    expect(engine.getJob(job.id)).toMatchObject({ status: "succeeded", result: { text: "later" } });
  });

  it("does not send other jobs to a provider that is at its limit", async () => {
    const claude = fakeProvider("claude", fail("limit_reached", START + HOUR));
    const { engine, settle } = harness([claude]);
    engine.createJob({ prompt: "one" });
    await settle();
    engine.createJob({ prompt: "two" });
    await settle();
    expect(claude.calls).toHaveLength(1);
  });

  it("never switches provider without permission", async () => {
    const codex = fakeProvider("codex");
    const { engine, settle } = harness([fakeProvider("claude", fail("limit_reached")), codex]);
    const { job } = engine.createJob({ prompt: "hi" });
    await settle();
    expect(engine.getJob(job.id)?.waitingFor).toBe("limit");
    expect(codex.calls).toHaveLength(0);
  });

  it("switches when a fallback is allowed, and drops the first provider's model name", async () => {
    const codex = fakeProvider("codex");
    const { engine, settle } = harness([fakeProvider("claude", fail("limit_reached")), codex]);
    const { job } = engine.createJob({ prompt: "hi", model: "haiku", fallback: ["codex"] });
    await settle();
    expect(engine.getJob(job.id)?.result?.provider).toBe("codex");
    expect(codex.calls).toEqual([{ prompt: "hi" }]);
  });

  it("marks the job missed if the limit outlasts its usefulness", async () => {
    const { engine, advance, settle } = harness([fakeProvider("claude", fail("limit_reached", START + 5 * HOUR))]);
    const { job } = engine.createJob({ prompt: "hi", usefulForMinutes: 60 });
    await settle();
    await advance(2 * HOUR);
    expect(engine.getJob(job.id)).toMatchObject({ status: "missed", error: { message: /plan limit did not reset in time/ } });
  });

  it("remembers the limit across a restart", async () => {
    const database = path.join(tempFolder(), "jobs.db");
    const before = harness([fakeProvider("claude", fail("limit_reached", START + HOUR))], { database });
    before.engine.createJob({ prompt: "hi" });
    await before.settle();
    await before.engine.stop();
    before.store.close();
    const claude = fakeProvider("claude");
    const after = harness([claude], { database });
    after.engine.start();
    await after.settle();
    expect(claude.calls).toHaveLength(0);
    await after.advance(HOUR + MINUTE);
    expect(claude.calls).toHaveLength(1);
    await after.engine.stop();
    after.store.close();
  });

  it("tells a direct caller at once, with the reset time", async () => {
    const { engine } = harness([fakeProvider("claude", fail("limit_reached", START + HOUR))]);
    await expect(engine.generate({ prompt: "hi" })).rejects.toMatchObject({
      code: "limit_reached",
      provider: "claude",
      resetAt: new Date(START + HOUR + MINUTE / 2),
    });
  });
});

describe("sign-in problems", () => {
  it("holds jobs until the user signs in, then continues", async () => {
    const claude = fakeProvider("claude", fail("login_required"));
    const { engine, advance, settle } = harness([claude]);
    const { job } = engine.createJob({ prompt: "hi" });
    await settle();
    await advance(MINUTE);
    expect(engine.getJob(job.id)).toMatchObject({ status: "queued", waitingFor: "login", error: { message: /hari-runner login claude/ } });
    expect(claude.calls).toHaveLength(1);
    claude.answer = () => say("welcome back");
    expect(engine.resumeProvider("claude")).toBe(true);
    await settle();
    expect(engine.getJob(job.id)?.status).toBe("succeeded");
  });
});

describe("sign-in through the provider's own app", () => {
  it("is noticed without telling the runner", async () => {
    const claude = fakeProvider("claude", fail("login_required"));
    const { engine, advance, settle } = harness([claude]);
    const { job } = engine.createJob({ prompt: "hi" });
    await settle();
    claude.answer = () => say("ok");
    await advance(16 * MINUTE);
    expect(engine.getJob(job.id)?.status).toBe("succeeded");
  });
});

describe("other failures", () => {
  it("retries a temporary error, then succeeds", async () => {
    const claude = fakeProvider("claude", fail("provider_error"));
    const { engine, advance, settle } = harness([claude]);
    const { job } = engine.createJob({ prompt: "hi" });
    await settle();
    expect(engine.getJob(job.id)).toMatchObject({ status: "queued", attempts: 1 });
    claude.answer = () => say("ok");
    await advance(2_000);
    expect(engine.getJob(job.id)).toMatchObject({ status: "succeeded", error: null });
  });

  it("stops after three attempts", async () => {
    const claude = fakeProvider("claude", fail("provider_error"));
    const { engine, advance } = harness([claude]);
    const { job } = engine.createJob({ prompt: "hi" });
    for (let step = 0; step < 5; step += 1) await advance(2_000);
    expect(claude.calls).toHaveLength(3);
    expect(engine.getJob(job.id)?.status).toBe("failed");
  });

  it("does not take a refusal to another provider", async () => {
    const codex = fakeProvider("codex");
    const { engine, settle } = harness([fakeProvider("claude", fail("refused")), codex]);
    const { job } = engine.createJob({ prompt: "hi", fallback: ["codex"] });
    await settle();
    expect(engine.getJob(job.id)).toMatchObject({ status: "failed", error: { code: "refused" } });
    expect(codex.calls).toHaveLength(0);
  });

  it("moves to an allowed fallback at once when the provider is not installed", async () => {
    const { engine, settle } = harness([fakeProvider("claude", fail("not_installed")), fakeProvider("codex")]);
    const { job } = engine.createJob({ prompt: "hi", fallback: ["codex"] });
    await settle();
    expect(engine.getJob(job.id)?.result?.provider).toBe("codex");
  });

  it("cancels a running job and stops the provider", async () => {
    let stopped = false;
    const claude = fakeProvider("claude", async (request, signal) => {
      signal.addEventListener("abort", () => { stopped = true; });
      return hang(request, signal);
    });
    const { engine, settle } = harness([claude]);
    const { job } = engine.createJob({ prompt: "hi" });
    await settle();
    engine.cancelJob(job.id);
    await settle();
    expect(stopped).toBe(true);
    expect(engine.getJob(job.id)?.status).toBe("cancelled");
  });

  it("lets a failed job be retried, but not a successful one", async () => {
    const claude = fakeProvider("claude", fail("invalid_request"));
    const { engine, settle } = harness([claude]);
    const { job } = engine.createJob({ prompt: "hi" });
    await settle();
    claude.answer = () => say("ok");
    engine.retryJob(job.id);
    await settle();
    expect(engine.getJob(job.id)?.status).toBe("succeeded");
    expect(() => engine.retryJob(job.id)).toThrow(/cannot be retried/);
  });
});

describe("structured data", () => {
  const schema = { type: "object", properties: { caption: { type: "string" } }, required: ["caption"] };

  it("finds JSON inside a code fence", async () => {
    const { engine } = harness([fakeProvider("claude", () => say('Here you go:\n```json\n{"caption":"chai"}\n```'))]);
    await expect(engine.generate({ prompt: "hi", schema })).resolves.toMatchObject({ json: { caption: "chai" } });
  });

  it("asks again when the answer does not match", async () => {
    const claude = fakeProvider("claude", () => say('{"caption":5}'));
    const { engine, advance, settle } = harness([claude]);
    const { job } = engine.createJob({ prompt: "hi", schema });
    await settle();
    expect(engine.getJob(job.id)).toMatchObject({ attempts: 1, error: { code: "invalid_output", message: /caption must be string/ } });
    claude.answer = () => say('{"caption":"fixed"}');
    await advance(2_000);
    expect(engine.getJob(job.id)?.result?.json).toEqual({ caption: "fixed" });
  });
});

describe("schedules", () => {
  const daily = { name: "Morning post", cron: "0 9 * * *", timezone: "Asia/Kolkata", request: { prompt: "hi" } };

  it("runs at the local time of its zone", async () => {
    const claude = fakeProvider("claude");
    const { engine, advance } = harness([claude]);
    const schedule = engine.createSchedule(daily);
    expect(schedule.nextRunAt).toBe("2026-01-06T03:30:00.000Z"); // 09:00 in India
    await advance(Date.parse("2026-01-06T03:30:00Z") - START);
    expect(claude.calls).toHaveLength(1);
    expect(engine.listSchedules()[0]?.nextRunAt).toBe("2026-01-07T03:30:00.000Z");
  });

  it("makes up only the newest run after days offline", async () => {
    const claude = fakeProvider("claude");
    const { engine, advance } = harness([claude]);
    engine.createSchedule(daily);
    await advance(5 * 24 * HOUR);
    expect(claude.calls).toHaveLength(1);
    expect(engine.listSchedules()[0]).toMatchObject({ skippedRuns: 4, lastRunAt: "2026-01-10T03:30:00.000Z" });
  });

  it("does not pile up runs while one is waiting for a limit", async () => {
    const { engine, advance } = harness([fakeProvider("claude", fail("limit_reached", START + 72 * HOUR))]);
    engine.createSchedule({ ...daily, cron: "0 * * * *", usefulForMinutes: 10_000 });
    for (let hour = 0; hour < 5; hour += 1) await advance(HOUR);
    expect(engine.listJobs({ limit: 50 })).toHaveLength(1);
    expect(engine.listSchedules()[0]?.skippedRuns).toBe(4);
  });

  it("does not make up runs from while it was paused", async () => {
    const claude = fakeProvider("claude");
    const { engine, advance } = harness([claude]);
    const { id } = engine.createSchedule(daily);
    engine.setScheduleEnabled(id, false);
    await advance(3 * 24 * HOUR);
    engine.setScheduleEnabled(id, true);
    await advance(MINUTE);
    expect(claude.calls).toHaveLength(0);
  });

  it("cancels waiting jobs when it is deleted", async () => {
    const { engine, advance } = harness([fakeProvider("claude", fail("login_required"))]);
    const { id } = engine.createSchedule(daily);
    await advance(24 * HOUR);
    expect(engine.deleteSchedule(id)).toBe(true);
    expect(engine.listJobs({ limit: 5 })[0]?.status).toBe("cancelled");
  });

  it.each([
    ["not a cron", /not valid/],
    ["* * * * *", /every 5 minutes/],
    ["0 0 30 2 *", /never runs/],
  ])("rejects %s", (cron, message) => {
    const { engine } = harness([fakeProvider("claude")]);
    expect(() => engine.createSchedule({ ...daily, cron })).toThrow(message);
  });

  it("rejects an unknown time zone", () => {
    const { engine } = harness([fakeProvider("claude")]);
    expect(() => engine.createSchedule({ ...daily, timezone: "Mars/Base" })).toThrow(/not valid/);
  });
});
