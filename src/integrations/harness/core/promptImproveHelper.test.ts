import { describe, expect, it, vi } from "vitest";

vi.mock("./registry", () => ({ runHarnessHelperPrompt: vi.fn() }));
vi.mock("./availability", () => ({ isHarnessAvailable: () => true }));

import {
  DEFAULT_PROMPT_IMPROVE,
  EMPTY_PROMPT_MEMORY,
  memoryProjectKey,
  type PromptMemory,
} from "../../../features/prompt-improve/model/promptImproveStore";
import { HARNESS_TITLE } from "../../../features/sessions/model/session";
import type { AiHelperTarget } from "../../../features/settings/model/settings";
import { improvePrompt } from "./promptImproveHelper";

const claude: AiHelperTarget = { provider: "claude" };
const codex: AiHelperTarget = { provider: "codex", model: "m" };
const CWD = "/home/me/shop";
const memory: PromptMemory = {
  ...EMPTY_PROMPT_MEMORY,
  profile: "- terse",
  samples: [{ rewrite: "Fix it.", sent: "Fix the header.", at: 1 }],
  projects: {
    [memoryProjectKey(CWD)]: {
      name: "shop",
      glossary: "PDP = product page",
      rules: [{ text: "Use pnpm", count: 1 }],
    },
  },
};
const base = {
  text: "/plan fix the bug in src/a.ts quickly",
  cwd: CWD,
  harness: "claude" as const,
  settings: DEFAULT_PROMPT_IMPROVE,
  memory,
  targets: [claude, codex],
  isAvailable: () => true,
};

describe("improvePrompt (L-252)", () => {
  it("rewrites the draft, keeps the leading command and returns what to learn", async () => {
    const run = vi.fn(
      async () =>
        "<prompt>Fix the bug in src/a.ts.</prompt><learned>rule: Use pnpm</learned>",
    );
    const outcome = await improvePrompt({ ...base, run });
    expect(outcome).toEqual({
      ok: true,
      prompt: "/plan Fix the bug in src/a.ts.",
      learned: { styles: [], terms: [], rules: ["Use pnpm"] },
      usedSamples: 1,
      helper: claude,
      mode: "improve",
      lesson: [],
      choices: [],
      webAccess: false,
    });
    const sent = run.mock.calls[0]![1] as string;
    expect(sent).toContain(
      "<draft>\nfix the bug in src/a.ts quickly\n</draft>",
    );
    expect(sent).not.toContain("/plan");
    expect(sent).toContain("Project: shop");
    expect(sent).toContain("PDP = product page");
    expect(sent).toContain("<owner_edits>");
  });

  it("sends no edits and learns nothing when learning is off", async () => {
    const run = vi.fn(
      async () =>
        "<prompt>Fix the bug in src/a.ts.</prompt><learned>rule: Use pnpm</learned>",
    );
    const outcome = await improvePrompt({
      ...base,
      settings: { ...DEFAULT_PROMPT_IMPROVE, learn: false },
      run,
    });
    expect(outcome).toMatchObject({
      ok: true,
      learned: { styles: [], terms: [], rules: [] },
      usedSamples: 0,
    });
    expect(run.mock.calls[0]![1]).not.toContain("<owner_edits>");
  });

  it("falls back to the next helper when the first needs sign-in", async () => {
    const run = vi.fn(async (target: AiHelperTarget) => {
      if (target.provider === "claude") throw new Error("401 unauthorized");
      return "<prompt>Fix src/a.ts.</prompt>";
    });
    const outcome = await improvePrompt({ ...base, run });
    expect(outcome).toMatchObject({
      ok: true,
      prompt: "/plan Fix src/a.ts.",
      helper: codex,
    });
  });

  it("says why the chosen helper was passed over when a fallback rewrites", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const run = vi.fn(async (target: AiHelperTarget) => {
      if (target.provider === "claude")
        throw new Error("AI helper tried to use a tool");
      return "<prompt>Fix src/a.ts.</prompt>";
    });
    const outcome = await improvePrompt({ ...base, run });
    expect(outcome).toMatchObject({
      ok: true,
      helper: codex,
      fallbackReason: `${HARNESS_TITLE.claude} tried a tool`,
    });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("claude failed (tool-attempt)"),
    );
    warn.mockRestore();
  });

  it("names a chosen helper that is unavailable instead of skipping it silently", async () => {
    const chosen: AiHelperTarget = { provider: "command-code", model: "meta/muse-ember" };
    const run = vi.fn(async () => "<prompt>Fix src/a.ts.</prompt>");
    const outcome = await improvePrompt({
      ...base,
      settings: { ...DEFAULT_PROMPT_IMPROVE, helper: chosen },
      targets: [chosen, codex],
      isAvailable: (target) => target !== chosen,
      run,
    });
    expect(outcome).toMatchObject({
      ok: true,
      helper: codex,
      fallbackReason: `${HARNESS_TITLE["command-code"]} is not available`,
    });
  });

  it("explains every failure and leaves the text unchanged", async () => {
    const run = vi.fn(async (target: AiHelperTarget) => {
      if (target.provider === "claude") throw new Error("401 unauthorized");
      return "<prompt>Fix the bug in the file.</prompt>";
    });
    const outcome = await improvePrompt({ ...base, run });
    expect(outcome).toEqual({
      ok: false,
      cancelled: false,
      message: `Couldn't improve the prompt: ${HARNESS_TITLE.claude} needs sign-in, ${HARNESS_TITLE.codex} dropped part of your text. Your text is unchanged.`,
    });
  });

  it("skips helpers that are not installed", async () => {
    const run = vi.fn(async () => "<prompt>Fix src/a.ts.</prompt>");
    const outcome = await improvePrompt({
      ...base,
      isAvailable: () => false,
      run,
    });
    expect(outcome).toEqual({
      ok: false,
      cancelled: false,
      message:
        "Couldn't improve the prompt: no AI helper is available. Your text is unchanged.",
    });
    expect(run).not.toHaveBeenCalled();
  });

  it("stops quietly when cancelled", async () => {
    const controller = new AbortController();
    const run = vi.fn(async () => {
      controller.abort();
      return "<prompt>Fix src/a.ts.</prompt>";
    });
    const outcome = await improvePrompt({
      ...base,
      signal: controller.signal,
      run,
    });
    expect(outcome).toEqual({ ok: false, cancelled: true, message: "" });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("does not call a helper for an empty draft", async () => {
    const run = vi.fn(async () => "");
    const outcome = await improvePrompt({ ...base, text: "/plan   ", run });
    expect(outcome).toEqual({
      ok: false,
      cancelled: false,
      message: "There is nothing to improve yet.",
    });
    expect(run).not.toHaveBeenCalled();
  });
});

describe("Reframe and Sharpen (L-527)", () => {
  const reframeReply = `<lesson>
term: Root cause | The first fault in the chain. | the bug | https://example.com/rca
</lesson>
<prompt>Find the root cause of the bug in src/a.ts.</prompt>`;

  it("gives Reframe web access on Claude, with verified links and a longer timeout", async () => {
    const run = vi.fn(async () => reframeReply);
    const outcome = await improvePrompt({ ...base, mode: "reframe", run });
    expect(outcome.ok && outcome.webAccess).toBe(true);
    expect(outcome.ok && outcome.lesson[0]?.link).toEqual({
      url: "https://example.com/rca",
      verified: true,
    });
    expect(outcome.ok && outcome.prompt).toBe(
      "/plan Find the root cause of the bug in src/a.ts.",
    );
    const [, sent, timeoutMs, allowWeb] = run.mock.calls[0] as unknown as [
      unknown,
      string,
      number,
      boolean,
    ];
    expect(allowWeb).toBe(true);
    expect(timeoutMs).toBe(180_000);
    expect(sent).toContain("You may use web search and web fetch");
    // Only Improve learns the owner's style.
    expect(sent).not.toContain("<owner_edits>");
  });

  it("keeps other helpers tool-free and marks their links not verified", async () => {
    const run = vi.fn(async () => reframeReply);
    const outcome = await improvePrompt({
      ...base,
      mode: "reframe",
      targets: [codex],
      run,
    });
    expect(outcome.ok && outcome.webAccess).toBe(false);
    expect(outcome.ok && outcome.lesson[0]?.link?.verified).toBe(false);
    expect(run.mock.calls[0]![3]).toBe(false);
  });

  it("never gives Sharpen web access and uses the saved instructions", async () => {
    const run = vi.fn(
      async () =>
        "<lesson>\nproof: Tests | A failing test first.\n</lesson><prompt>Fix the bug in src/a.ts with a failing test first.</prompt>",
    );
    const outcome = await improvePrompt({
      ...base,
      mode: "sharpen",
      settings: {
        ...DEFAULT_PROMPT_IMPROVE,
        modeInstructions: { reframe: "", sharpen: "- Always add a test." },
      },
      run,
    });
    expect(outcome.ok && outcome.mode).toBe("sharpen");
    expect(outcome.ok && outcome.lesson.map((item) => item.kind)).toEqual([
      "proof",
    ]);
    expect(outcome.ok && outcome.learned).toEqual({
      styles: [],
      terms: [],
      rules: [],
    });
    expect(run.mock.calls[0]![3]).toBe(false);
    expect(run.mock.calls[0]![1]).toContain("- Always add a test.");
  });

  it("passes the picked reading to Reframe", async () => {
    const run = vi.fn(async () => reframeReply);
    await improvePrompt({
      ...base,
      mode: "reframe",
      focus: "Debugging a crash",
      run,
    });
    expect(run.mock.calls[0]![1]).toContain(
      "The owner picked this reading of the draft: Debugging a crash.",
    );
  });

  it("names the mode in the failure message", async () => {
    const run = vi.fn(async () => "no prompt block");
    const outcome = await improvePrompt({
      ...base,
      mode: "sharpen",
      targets: [claude],
      run,
    });
    expect(!outcome.ok && outcome.message).toMatch(
      /^Couldn't sharpen the prompt:/,
    );
  });
});
