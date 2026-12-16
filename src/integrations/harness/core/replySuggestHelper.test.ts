// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ run: vi.fn(), warm: vi.fn() }));
vi.mock("./registry", () => ({
  runHarnessHelperPrompt: mocks.run,
  warmupHarnessText: mocks.warm,
}));
vi.mock("./availability", () => ({ isHarnessAvailable: () => true }));

import {
  DEFAULT_PROMPT_IMPROVE,
  savePromptImproveSettings,
} from "../../../features/prompt-improve/model/promptImproveStore";
import type { AiHelperTarget } from "../../../features/settings/model/settings";
import {
  replySuggestionTargets,
  suggestReplies,
  warmReplySuggestionHelper,
} from "./replySuggestHelper";

const turn = {
  replyId: "r",
  reply: "Done. Want me to push?",
  message: "Fix it",
};
const opencode: AiHelperTarget = {
  provider: "opencode",
  model: "opencode:hy4-flash-free",
};
const claude: AiHelperTarget = { provider: "claude" };

beforeEach(() => {
  localStorage.clear();
  mocks.run.mockReset();
  mocks.warm.mockReset().mockResolvedValue(undefined);
});

describe("reply suggestion helper (L-544)", () => {
  it("runs the chosen model with low effort and returns its lines", async () => {
    mocks.run.mockResolvedValue("- Yes, push it\n- Run the tests first?");
    const result = await suggestReplies({
      turn,
      cwd: "/repo",
      harness: "claude",
      targets: [opencode],
      isAvailable: () => true,
    });
    expect(result).toEqual(["Yes, push it", "Run the tests first?"]);
    const [provider, call] = mocks.run.mock.calls[0]!;
    expect(provider).toBe("opencode");
    expect(call).toMatchObject({
      cwd: "/repo",
      model: "opencode:hy4-flash-free",
      modelSettings: { effort: "low" },
    });
    expect(call.prompt).toContain("Done. Want me to push?");
  });

  it("uses the effort chosen in Settings, or none for Automatic (L-548)", async () => {
    mocks.run.mockResolvedValue("- Yes\n- No");
    const ask = () =>
      suggestReplies({
        turn,
        cwd: "/repo",
        harness: "claude",
        targets: [opencode],
        isAvailable: () => true,
      });
    savePromptImproveSettings({
      ...DEFAULT_PROMPT_IMPROVE,
      replySuggestionsEffort: "xhigh",
    });
    await ask();
    expect(mocks.run.mock.calls[0]![1].modelSettings).toEqual({
      effort: "xhigh",
    });
    savePromptImproveSettings({
      ...DEFAULT_PROMPT_IMPROVE,
      replySuggestionsEffort: "auto",
    });
    await ask();
    expect(mocks.run.mock.calls[1]![1]).not.toHaveProperty("modelSettings");
  });

  it("falls back to the next helper and returns null when none answers", async () => {
    mocks.run
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce("- Ship it");
    await expect(
      suggestReplies({
        turn,
        cwd: "/repo",
        harness: "claude",
        targets: [opencode, claude],
        isAvailable: () => true,
      }),
    ).resolves.toEqual(["Ship it"]);
    mocks.run.mockReset().mockRejectedValue(new Error("down"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await expect(
      suggestReplies({
        turn,
        cwd: "/repo",
        harness: "claude",
        targets: [opencode],
        isAvailable: () => true,
      }),
    ).resolves.toBeNull();
    warn.mockRestore();
  });

  it("uses its own model, else Improve prompt's", () => {
    savePromptImproveSettings({ ...DEFAULT_PROMPT_IMPROVE, helper: claude });
    expect(replySuggestionTargets("codex")[0]).toEqual(claude);
    savePromptImproveSettings({
      ...DEFAULT_PROMPT_IMPROVE,
      helper: claude,
      replySuggestionsHelper: opencode,
    });
    expect(replySuggestionTargets("codex")[0]).toEqual(opencode);
  });

  it("warms only providers whose helper reuses the warm process", () => {
    savePromptImproveSettings({
      ...DEFAULT_PROMPT_IMPROVE,
      replySuggestionsHelper: opencode,
    });
    warmReplySuggestionHelper("/repo", "claude");
    expect(mocks.warm).toHaveBeenCalledWith("opencode", "/repo");
    mocks.warm.mockClear();
    savePromptImproveSettings({
      ...DEFAULT_PROMPT_IMPROVE,
      replySuggestionsHelper: claude,
    });
    warmReplySuggestionHelper("/repo", "claude");
    expect(mocks.warm).not.toHaveBeenCalled();
  });
});
