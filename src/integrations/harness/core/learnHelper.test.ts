import { describe, expect, it } from "vitest";
import { askLearnAgent } from "./learnHelper";

const base = {
  target: { provider: "codex" as const },
  cwd: "C:/learn",
  prompt: "Mark this",
  parse: (raw: string): string | null => (raw.startsWith("ok") ? raw : null),
  describeExpected: "a reply that starts with ok",
  isAvailable: () => true,
};

describe("learn helper", () => {
  it("returns the parsed reply and asks once more when it can't read the first", async () => {
    const prompts: string[] = [];
    const outcome = await askLearnAgent({
      ...base,
      signal: new AbortController().signal,
      run: async (_target, prompt) => {
        prompts.push(prompt);
        return prompts.length === 1 ? "nope" : "ok then";
      },
    });
    expect(outcome).toEqual({ ok: true, value: "ok then" });
    expect(prompts[1]).toContain("a reply that starts with ok");
  });

  it("says what to do when the provider is missing or signed out", async () => {
    const signal = new AbortController().signal;
    expect(await askLearnAgent({ ...base, signal, isAvailable: () => false })).toMatchObject({
      ok: false,
      message: expect.stringContaining("Codex is not available"),
    });
    const run = async (): Promise<string> => {
      throw new Error("401 not logged in");
    };
    expect(await askLearnAgent({ ...base, signal, run })).toMatchObject({
      ok: false,
      cancelled: false,
      message: "Codex needs sign-in.",
    });
  });

  it("stops at once, even when the provider can't", async () => {
    const controller = new AbortController();
    const outcome = askLearnAgent({
      ...base,
      signal: controller.signal,
      run: () => new Promise<string>(() => undefined),
    });
    controller.abort();
    expect(await outcome).toEqual({ ok: false, cancelled: true, message: "" });
  });
});
