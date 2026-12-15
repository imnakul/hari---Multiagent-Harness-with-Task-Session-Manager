import { describe, expect, it } from "vitest";
import {
  buildModePrompt,
  DEFAULT_REFRAME_INSTRUCTIONS,
  DEFAULT_SHARPEN_INSTRUCTIONS,
  glossaryLine,
  lookupUrl,
  parseModeReply,
  type ModePromptInput,
} from "./promptModes";

const DRAFT = "make the jump in player.ts feel less floaty";

function input(patch: Partial<ModePromptInput> = {}): ModePromptInput {
  return {
    draft: DRAFT,
    project: "game",
    turns: "",
    instructions: "",
    profile: "",
    glossary: "",
    rules: [],
    samples: [],
    learn: false,
    mode: "reframe",
    webAccess: false,
    ...patch,
  };
}

describe("buildModePrompt", () => {
  it("keeps Improve's own prompt for the improve mode", () => {
    const prompt = buildModePrompt(input({ mode: "improve" }));
    expect(prompt).toContain("rewrite the owner's draft prompt");
    expect(prompt).not.toContain("<lesson>");
  });

  it("uses the pstack defaults when no instructions are saved", () => {
    expect(buildModePrompt(input())).toContain(DEFAULT_REFRAME_INSTRUCTIONS);
    expect(buildModePrompt(input({ mode: "sharpen" }))).toContain(
      DEFAULT_SHARPEN_INSTRUCTIONS,
    );
  });

  it("uses the owner's instructions when saved", () => {
    const prompt = buildModePrompt(input({ instructions: "- Only 3 terms." }));
    expect(prompt).toContain("- Only 3 terms.");
    expect(prompt).not.toContain(DEFAULT_REFRAME_INSTRUCTIONS);
  });

  it("allows web tools only when the helper has web access", () => {
    expect(buildModePrompt(input())).toContain("Do not use any tools");
    const web = buildModePrompt(input({ webAccess: true }));
    expect(web).toContain("You may use web search and web fetch");
    expect(web).not.toContain("Do not use any tools");
  });

  it("asks for the picked reading and no choices", () => {
    const prompt = buildModePrompt(
      input({ focus: "Game feel of the jump arc" }),
    );
    expect(prompt).toContain(
      "The owner picked this reading of the draft: Game feel of the jump arc.",
    );
  });

  it("puts the draft last, as data", () => {
    expect(buildModePrompt(input()).trimEnd()).toMatch(
      new RegExp(`<draft>\\n${DRAFT}\\n</draft>$`),
    );
  });
});

describe("parseModeReply", () => {
  const reframeReply = `<choices>
choice: Jump arc feels slow | game feel | complaints about hang time
choice: Input feels late | input latency | complaints about delay
</choices>
<lesson>
term: Coyote time | A short grace period to jump after leaving a ledge. | jump | https://example.com/coyote.
term: Variable jump height | Releasing early cuts the jump short. | floaty | none
field: Animation | Squash and stretch carries over; frame timing does not.
watch: Feel test | Players judge it in seconds.
bogus: not a kind | ignored
</lesson>
<prompt>
Tune the jump in player.ts: add coyote time and variable jump height.
</prompt>`;

  it("reads the rewrite, lesson and choices of a Reframe reply", () => {
    const reply = parseModeReply(reframeReply, DRAFT, "reframe", true);
    expect(reply?.prompt).toBe(
      "Tune the jump in player.ts: add coyote time and variable jump height.",
    );
    expect(reply?.choices).toEqual([
      {
        problem: "Jump arc feels slow",
        term: "game feel",
        sign: "complaints about hang time",
      },
      {
        problem: "Input feels late",
        term: "input latency",
        sign: "complaints about delay",
      },
    ]);
    expect(reply?.lesson.map((item) => item.kind)).toEqual([
      "term",
      "term",
      "field",
      "watch",
    ]);
    expect(reply?.lesson[0]).toEqual({
      kind: "term",
      title: "Coyote time",
      detail: "A short grace period to jump after leaving a ledge.",
      anchor: "jump",
      link: { url: "https://example.com/coyote", verified: true },
    });
    expect(reply?.lesson[1]?.link).toEqual({
      url: lookupUrl("Variable jump height"),
      verified: false,
    });
  });

  it("never marks a link verified when the helper had no web access", () => {
    const reply = parseModeReply(reframeReply, DRAFT, "reframe", false);
    expect(reply?.lesson[0]?.link).toEqual({
      url: lookupUrl("Coyote time"),
      verified: false,
    });
  });

  it("drops a single reading, which is no choice", () => {
    const reply = parseModeReply(
      "<choices>\nchoice: Only one | x | y\n</choices>\n<prompt>\nTune player.ts.\n</prompt>",
      DRAFT,
      "reframe",
    );
    expect(reply?.choices).toEqual([]);
  });

  it("reads Sharpen's four kinds and ignores Reframe kinds", () => {
    const reply = parseModeReply(
      `<lesson>
pro: Record arcs | Compare frame-by-frame against reference games.
source: Raw input logs | Start from per-frame input, not notes.
method: Side-by-side variants | Prototype three gravity curves.
proof: Latency measured | Input-to-takeoff under 50 ms.
term: Coyote time | not for sharpen
</lesson>
<prompt>
In player.ts, record the jump arc and prototype three gravity variants.
</prompt>`,
      DRAFT,
      "sharpen",
    );
    expect(reply?.lesson.map((item) => item.kind)).toEqual([
      "pro",
      "source",
      "method",
      "proof",
    ]);
    expect(reply?.choices).toEqual([]);
  });

  it("rejects a rewrite that drops a protected path", () => {
    expect(
      parseModeReply("<prompt>\nTune the jump.\n</prompt>", DRAFT, "sharpen"),
    ).toBeNull();
  });

  it("rejects a reply without a prompt block", () => {
    expect(parseModeReply("<lesson>\n</lesson>", DRAFT, "reframe")).toBeNull();
  });

  it("allows Sharpen to grow the prompt more than Improve does", () => {
    const long = `In player.ts ${"measure and compare. ".repeat(20)}`;
    expect(
      parseModeReply(`<prompt>\n${long}\n</prompt>`, DRAFT, "sharpen"),
    ).not.toBeNull();
  });

  it("parses Improve replies with Improve's rules and no lesson", () => {
    const reply = parseModeReply(
      "<prompt>\nMake the jump in player.ts less floaty.\n</prompt>",
      DRAFT,
      "improve",
    );
    expect(reply?.lesson).toEqual([]);
    expect(reply?.prompt).toBe("Make the jump in player.ts less floaty.");
  });
});

describe("glossaryLine", () => {
  it("writes term = meaning on one line", () => {
    expect(
      glossaryLine({
        kind: "term",
        title: "Coyote time",
        detail: "A grace period\nafter a ledge.",
      }),
    ).toBe("Coyote time = A grace period after a ledge.");
  });
});
