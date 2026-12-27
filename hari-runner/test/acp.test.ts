import path from "node:path";
import { describe, expect, it } from "vitest";
import { RunnerError } from "../src/errors.js";
import { runAcpPrompt } from "../src/providers/acp/run.js";
import type { ProviderOutput } from "../src/providers/types.js";
import { setEnv } from "./helpers.js";

const FIXTURE = path.join(import.meta.dirname, "fixtures", "fake-agent.mjs");

function run(mode: string, signal = new AbortController().signal): Promise<ProviderOutput> {
  setEnv({ FAKE_MODE: mode });
  return runAcpPrompt(
    { provider: "fake", argv: [process.execPath, FIXTURE], blockedVariables: ["OPENAI_API_KEY"] },
    { prompt: "Write about chai", system: "Be brief" },
    signal,
  );
}

describe("running an ACP agent", () => {
  it("sends the prompt and hides blocked API keys", async () => {
    setEnv({ OPENAI_API_KEY: "test-key" });
    const { text } = await run("echo");
    expect(text).toMatch(/^key=none /);
    expect(text).toContain("Instructions:\nBe brief");
    expect(text).toContain("Request:\nWrite about chai");
  });

  it("returns only the last message, without the thinking", async () => {
    expect((await run("two-messages")).text).toBe("The answer");
  });

  it.each([
    ["signed-out", "login_required"],
    ["error-after-text", "provider_error"],
    ["error-as-answer", "limit_reached"],
    ["tool", "tool_blocked"],
    ["cut-off", "invalid_output"],
    ["crash", "provider_error"],
  ])("%s becomes %s, never an answer", async (mode, code) => {
    await expect(run(mode)).rejects.toMatchObject({ code });
  });

  it("stops a silent agent when the job times out", async () => {
    const controller = new AbortController();
    setTimeout(() => { controller.abort(new RunnerError("timeout", "late")); }, 700);
    const started = Date.now();
    await expect(run("hang", controller.signal)).rejects.toMatchObject({ code: "timeout" });
    expect(Date.now() - started).toBeLessThan(10_000);
  });
});
