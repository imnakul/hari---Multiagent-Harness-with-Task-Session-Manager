import { chmodSync, copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { RunnerError } from "../src/errors.js";
import { claudeEnvironment } from "../src/providers/claude/args.js";
import { ClaudeOutputReader } from "../src/providers/claude/protocol.js";
import { ClaudeProvider } from "../src/providers/claude/provider.js";
import { setEnv, tempFolder } from "./helpers.js";

const FIXTURE = path.join(import.meta.dirname, "fixtures", "fake-claude.mjs");

/** Installs the fake the way npm does: a script on macOS and Linux, a .cmd file on Windows. */
function fakeClaude(): ClaudeProvider {
  const dir = tempFolder();
  if (process.platform === "win32") {
    const file = path.join(dir, "claude.cmd");
    writeFileSync(file, `@echo off\r\n"${process.execPath}" "${FIXTURE}" %*\r\n`);
    return new ClaudeProvider({ enabled: true, auth: "plan", path: file });
  }
  const file = path.join(dir, "claude");
  copyFileSync(FIXTURE, file);
  chmodSync(file, 0o755);
  return new ClaudeProvider({ enabled: true, auth: "plan", path: file });
}

const signal = (): AbortSignal => new AbortController().signal;

describe("running Claude Code", () => {
  it("sends text exactly, in an empty folder, without the API key", async () => {
    const log = path.join(tempFolder(), "log.json");
    setEnv({ ANTHROPIC_API_KEY: "test-key", FAKE_LOG: log });
    const prompt = 'नमस्ते "quotes" & | > %PATH% $HOME `x`\nsecond line';
    const output = await fakeClaude().generate({ prompt, system: "Be brief." }, signal());
    expect(output.text).toBe(`You said: ${prompt}`);
    const seen = z
      .object({ args: z.array(z.string()), prompt: z.string(), cwd: z.string(), system: z.string(), apiKey: z.string().nullable() })
      .parse(JSON.parse(readFileSync(log, "utf8")));
    expect(seen).toMatchObject({ prompt, system: "Be brief.", apiKey: null });
    expect(seen.args[seen.args.indexOf("--tools") + 1]).toBe("");
    expect(existsSync(seen.cwd)).toBe(false);
  });

  it("passes a schema with special characters unchanged", async () => {
    const log = path.join(tempFolder(), "log.json");
    setEnv({ FAKE_LOG: log });
    const schema = { type: "object", title: 'a "b" & c | %PATH%' };
    await fakeClaude().generate({ prompt: "hi", schema }, signal());
    const seen = z.object({ args: z.array(z.string()), prompt: z.string() }).parse(JSON.parse(readFileSync(log, "utf8")));
    const received = process.platform === "win32" ? seen.prompt.split("\n").at(-1) : seen.args[seen.args.indexOf("--json-schema") + 1];
    expect(JSON.parse(received ?? "")).toEqual(schema);
  });

  it.each([["tools", "tool_blocked"], ["key", "billing_mismatch"]])("stops at once when it starts with %s", async (mode, code) => {
    setEnv({ FAKE_MODE: mode });
    await expect(fakeClaude().generate({ prompt: "hi" }, signal())).rejects.toMatchObject({ code });
  });

  it("stops the process when the job is aborted", async () => {
    setEnv({ FAKE_MODE: "hang" });
    const controller = new AbortController();
    const running = fakeClaude().generate({ prompt: "hi" }, controller.signal);
    setTimeout(() => { controller.abort(new RunnerError("timeout", "late")); }, 300);
    await expect(running).rejects.toMatchObject({ code: "timeout" });
  });

  it("reports login without passing on account details, and warns about an API key", async () => {
    setEnv({ ANTHROPIC_API_KEY: "test-key" });
    const check = await fakeClaude().check();
    expect(check).toMatchObject({ installed: true, version: "2.1.358", login: "signed-in" });
    expect(check.warnings[0]).toMatch(/ANTHROPIC_API_KEY.* is set/);
    expect(JSON.stringify(check)).not.toMatch(/private@example\.com|test-key/);
  });

  it("says so when it is not installed", async () => {
    const provider = new ClaudeProvider({ enabled: true, auth: "plan", path: "/nope/claude" });
    expect((await provider.check()).installed).toBe(false);
    await expect(provider.generate({ prompt: "hi" }, signal())).rejects.toMatchObject({ code: "not_installed" });
  });
});

/** Feeds recorded lines to the reader and returns the error it ends with. */
function failureFrom(lines: object[], stderr = ""): RunnerError {
  const reader = new ClaudeOutputReader("plan");
  lines.forEach((line) => { reader.read(JSON.stringify(line)); });
  try {
    reader.finish(1, stderr);
  } catch (error) {
    if (error instanceof RunnerError) return error;
    throw error;
  }
  throw new Error("Expected a failure.");
}

const failed = (extra: object): object => ({ type: "result", subtype: "success", is_error: true, result: "problem", ...extra });

describe("the environment Claude Code gets", () => {
  it("has the user's login, but nothing from a surrounding session or another bill", () => {
    setEnv({ CLAUDE_CONFIG_DIR: "/config", CLAUDE_CODE_USE_BEDROCK: "1", CLAUDE_CODE_SESSION_ID: "x", ANTHROPIC_BASE_URL: "http://x", ANTHROPIC_API_KEY: "test-key" });
    const names = (auth: "plan" | "api-key"): string[] => Object.keys(claudeEnvironment(auth)).filter((name) => /^(CLAUDE|ANTHROPIC)/.test(name));
    expect(names("plan").filter((name) => name !== "CLAUDE_CODE_OAUTH_TOKEN")).toEqual(["CLAUDE_CONFIG_DIR"]);
    expect(names("api-key")).toContain("ANTHROPIC_API_KEY");
    expect(names("api-key")).not.toContain("CLAUDE_CODE_USE_BEDROCK");
  });
});

describe("reading Claude Code failures", () => {
  it("keeps the reset time of a plan limit", () => {
    const error = failureFrom([{ type: "rate_limit_event", rate_limit_info: { status: "rejected", resetsAt: 1_900_000_000 } }, failed({})]);
    expect(error).toMatchObject({ code: "limit_reached", resetAt: new Date(1_900_000_000_000) });
  });

  it.each([
    ["authentication_failed", 401, "login_required"],
    ["model_not_found", 404, "model_unavailable"],
    ["rate_limit", 429, "limit_reached"],
    ["server_error", 529, "provider_error"],
  ])("%s becomes a clear code", (error, status, code) => {
    expect(failureFrom([{ type: "assistant", error }, failed({ api_error_status: status })]).code).toBe(code);
  });

  it("explains an old version and a crash", () => {
    expect(failureFrom([], "error: unknown option '--json-schema'").message).toMatch(/claude update/);
    expect(failureFrom([], "segfault").code).toBe("provider_error");
  });

  it("warns when paid extra usage was used", () => {
    const reader = new ClaudeOutputReader("plan");
    reader.read(JSON.stringify({ type: "rate_limit_event", rate_limit_info: { status: "allowed", isUsingOverage: true } }));
    reader.read(JSON.stringify({ type: "result", subtype: "success", result: "hi" }));
    expect(reader.finish(0, "").warnings[0]).toMatch(/paid extra usage/);
  });
});
