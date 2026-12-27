import { request as httpRequest } from "node:http";
import { statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { createClient } from "../src/client.js";
import { RunnerError } from "../src/errors.js";
import { silentLogger } from "../src/logger.js";
import { startRunner, type Runner } from "../src/runner.js";
import { fakeProvider, hang, say, tempFolder, type FakeProvider } from "./helpers.js";

async function start(provider: FakeProvider = fakeProvider("claude"), config?: object): Promise<Runner & { home: string }> {
  const home = tempFolder();
  if (config) writeFileSync(path.join(home, "config.json"), JSON.stringify(config));
  const runner = await startRunner({ home, port: 0, providers: [provider], logger: silentLogger });
  onTestFinished(() => runner.stop());
  return { ...runner, home };
}

/** `fetch` cannot fake a Host header, so this uses the low-level client. */
function statusFor(runner: Runner, headers: Record<string, string>): Promise<number | undefined> {
  return new Promise((resolve, reject) => {
    httpRequest(`${runner.url}/v1/jobs`, { headers: { authorization: `Bearer ${runner.token}`, ...headers } }, (response) => {
      response.resume();
      resolve(response.statusCode);
    })
      .on("error", reject)
      .end();
  });
}

describe("security", () => {
  it("needs the token for everything except health", async () => {
    const runner = await start();
    expect((await fetch(`${runner.url}/v1/health`)).status).toBe(200);
    expect((await fetch(`${runner.url}/v1/jobs`)).status).toBe(401);
    expect((await fetch(`${runner.url}/v1/jobs`, { headers: { Authorization: "Bearer wrong" } })).status).toBe(401);
  });

  it("refuses other host names and unknown web pages", async () => {
    const runner = await start();
    expect(await statusFor(runner, {})).toBe(200);
    expect(await statusFor(runner, { host: "evil.example:4777" })).toBe(403);
    expect(await statusFor(runner, { origin: "https://evil.example" })).toBe(403);
  });

  it("answers an allowed web page, including its preflight request", async () => {
    const runner = await start(undefined, { allowedOrigins: ["http://localhost:3000"], defaultProvider: "claude" });
    const response = await fetch(`${runner.url}/v1/generate`, {
      method: "OPTIONS",
      headers: { Origin: "http://localhost:3000", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization" },
    });
    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe("http://localhost:3000");
  });

  it.skipIf(process.platform === "win32")("keeps its files private to this user", async () => {
    const { home } = await start();
    const mode = (file: string): number => statSync(path.join(home, file)).mode & 0o777;
    expect(mode("")).toBe(0o700);
    expect([mode("token"), mode("config.json"), mode("jobs.db")]).toEqual([0o600, 0o600, 0o600]);
  });

  it("refuses to run twice on the same folder", async () => {
    const { home } = await start();
    await expect(startRunner({ home, port: 0, providers: [], logger: silentLogger })).rejects.toThrow(/already using this folder/);
  });
});

describe("requests", () => {
  it("rejects bad input with a readable message", async () => {
    const runner = await start();
    const post = async (body: string): Promise<{ status: number; body: unknown }> => {
      const response = await fetch(`${runner.url}/v1/generate`, { method: "POST", body, headers: { Authorization: `Bearer ${runner.token}` } });
      return { status: response.status, body: await response.json() };
    };
    expect(await post("{oops")).toMatchObject({ status: 400, body: { error: { message: /not valid JSON/ } } });
    expect(await post("{}")).toMatchObject({ status: 400, body: { error: { message: /^prompt:/ } } });
    expect(await post('{"prompt":"x","promt":"y"}')).toMatchObject({ status: 400, body: { error: { message: /promt/ } } });
    expect(await post(JSON.stringify({ prompt: "x".repeat(1_100_000) }))).toMatchObject({ status: 413 });
  });

  it("works end to end through the client", async () => {
    const runner = await start(fakeProvider("claude", () => say("namaste")));
    const client = createClient(runner);
    expect(await client.generate({ prompt: "hi" })).toMatchObject({ text: "namaste", provider: "claude" });
    const job = await client.createJob({ prompt: "later", runAt: "2999-01-01T00:00:00+05:30" });
    expect(await client.cancelJob(job.id)).toMatchObject({ status: "cancelled" });
    expect(await client.listJobs({ status: "cancelled" })).toHaveLength(1);
    const schedule = await client.createSchedule({ name: "x", cron: "0 9 * * *", request: { prompt: "hi" } });
    expect(await client.setScheduleEnabled(schedule.id, false)).toMatchObject({ enabled: false, nextRunAt: null });
    await client.deleteSchedule(schedule.id);
    expect(await client.listSchedules()).toEqual([]);
    expect(await client.providers()).toMatchObject([{ id: "claude", onHold: null }]);
    await expect(client.getJob("missing")).rejects.toMatchObject({ code: "not_found", status: 404 });
  });

  it("says when to try again after a plan limit", async () => {
    const resetAt = new Date(Date.now() + 3_600_000);
    const runner = await start(fakeProvider("claude", () => { throw new RunnerError("limit_reached", "limit", { resetAt }); }));
    const response = await fetch(`${runner.url}/v1/generate`, {
      method: "POST",
      body: '{"prompt":"hi"}',
      headers: { Authorization: `Bearer ${runner.token}` },
    });
    expect(response.status).toBe(429);
    expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(3_000);
  });

  it("stops the work when the caller disconnects", async () => {
    const claude = fakeProvider("claude", hang);
    const runner = await start(claude);
    const controller = new AbortController();
    const pending = createClient(runner).generate({ prompt: "hi" }, controller.signal);
    pending.catch(() => undefined);
    await expect.poll(() => claude.calls.length).toBe(1);
    controller.abort();
    await expect.poll(() => runner.engine.listJobs({ limit: 1 })[0]?.status).toBe("cancelled");
  });

  it("explains when the runner is not running", async () => {
    const runner = await start();
    await runner.stop();
    await expect(createClient(runner).generate({ prompt: "hi" })).rejects.toMatchObject({ code: "unreachable" });
  });

  it("explains a broken config file", async () => {
    await expect(start(undefined, { prot: 1 })).rejects.toThrow(/config\.json has a problem.*prot/);
  });
});
