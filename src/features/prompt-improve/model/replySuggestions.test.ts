import { describe, expect, it } from "vitest";
import type { Block } from "../../sessions/model/session";
import {
  addPick,
  buildReplySuggestionPrompt,
  composePicks,
  finishedTurn,
  instantSuggestions,
  mergeSuggestions,
  parseReplySuggestions,
  replyExcerpt,
  replyQuestions,
} from "./replySuggestions";

const DISCUSS = `**Your calls**

1. How long should warm helpers stay alive?
   - **A. Warm while a reply streams, stop after 10 min idle** — recommended
   - B. Always on — instant even for your first message
   *My take:* A keeps memory free.
2. Use the warm lane for all helpers?
   - **A. All helpers** — recommended
   - B. Suggestions only

**I'll handle**
- Picking 1B after 1A replaces 1A.

Reply like "1A 2A", or "go with your picks".

Hari Bol!`;

function block(
  role: Block["role"],
  text: string,
  extra: Partial<Block> = {},
): Block {
  return { id: `${role}-${text.slice(0, 8)}`, role, text, ...extra };
}

describe("replyQuestions (L-544)", () => {
  it("reads numbered questions with lettered options and the recommended one", () => {
    const questions = replyQuestions(DISCUSS);
    expect(questions).toHaveLength(2);
    expect(questions[0]).toMatchObject({
      number: "1",
      text: "How long should warm helpers stay alive?",
    });
    expect(questions[0]!.options).toEqual([
      {
        letter: "A",
        text: "Warm while a reply streams, stop after 10 min idle",
        recommended: true,
      },
      {
        letter: "B",
        text: "Always on — instant even for your first message",
        recommended: false,
      },
    ]);
    expect(questions[1]!.options.map((option) => option.letter)).toEqual([
      "A",
      "B",
    ]);
  });

  it("ignores numbered lists without options", () => {
    expect(
      replyQuestions("1. Read the file\n2. Fix the bug\n3. Run tests"),
    ).toEqual([]);
  });
});

describe("instantSuggestions (L-544)", () => {
  it("offers the questions and 'Go with your picks', not the 1A 2A example", () => {
    const items = instantSuggestions(DISCUSS);
    expect(items.filter((item) => item.kind === "question")).toHaveLength(2);
    const messages = items.flatMap((item) =>
      item.kind === "message" ? [item.text] : [],
    );
    expect(messages).toEqual(["Go with your picks"]);
  });

  it("offers yes / not yet for a closing question, even before a sign-off", () => {
    const items = instantSuggestions(
      "Built and pushed.\n\nWant me to build auto-suggestions now on this branch?\n\nHari Bol! 🌸",
    );
    expect(items).toEqual([
      { kind: "message", text: "Yes, go ahead", source: "reply" },
      { kind: "message", text: "Not yet", source: "reply" },
    ]);
  });

  it("offers a quoted reply and the next steps", () => {
    const items = instantSuggestions(
      'Reply with "ship it" when ready.\n\n**Next:** build it now | write a spec',
    );
    expect(
      items.map((item) => (item.kind === "message" ? item.text : "")),
    ).toEqual(["Ship it", "Go ahead: build it now", "Go ahead: write a spec"]);
  });

  it("offers nothing for a plain answer", () => {
    expect(
      instantSuggestions("The bug was a missing await in save()."),
    ).toEqual([]);
    expect(
      instantSuggestions("Next I can look at the tests if you like."),
    ).toEqual([]);
  });
});

describe("mergeSuggestions", () => {
  it("drops AI messages that repeat an instant one", () => {
    const merged = mergeSuggestions(
      [{ kind: "message", text: "Yes, go ahead", source: "reply" }],
      ["yes go ahead!", "Why not keep the old cache?"],
    );
    expect(merged).toEqual([
      { kind: "message", text: "Yes, go ahead", source: "reply" },
      { kind: "message", text: "Why not keep the old cache?", source: "ai" },
    ]);
  });
});

describe("finishedTurn", () => {
  it("joins every assistant message after the last user message", () => {
    const turn = finishedTurn([
      block("user", "old"),
      block("assistant", "old reply"),
      block("user", "Fix login"),
      block("assistant", "Looking."),
      block("tool", "read file"),
      block("assistant", "Fixed it. Want me to add a test?", { id: "last" }),
    ]);
    expect(turn).toEqual({
      replyId: "last",
      reply: "Looking.\n\nFixed it. Want me to add a test?",
      message: "Fix login",
    });
  });

  it("is null while streaming, after an error notice or when an approval waits", () => {
    expect(
      finishedTurn([
        block("user", "Go"),
        block("assistant", "Work", { streaming: true }),
      ]),
    ).toBeNull();
    expect(
      finishedTurn([
        block("user", "Go"),
        block("assistant", "Work"),
        block("system", "Error"),
      ]),
    ).toBeNull();
    expect(
      finishedTurn([
        block("user", "Go"),
        block("assistant", "Work"),
        block("approval", "Run?"),
      ]),
    ).toBeNull();
  });

  it("skips hidden app turns when finding the user's message", () => {
    const turn = finishedTurn([
      block("user", "Real question"),
      block("user", "worker result", { internal: true }),
      block("assistant", "Answer", { id: "a" }),
    ]);
    expect(turn?.message).toBe("Real question");
  });
});

describe("helper prompt and reply", () => {
  it("puts the fixed instructions first and the turn last", () => {
    const prompt = buildReplySuggestionPrompt({
      replyId: "r",
      reply: "Done. Want me to push?",
      message: "Fix it",
    });
    expect(
      prompt.startsWith("You suggest what a developer might send next"),
    ).toBe(true);
    expect(prompt.indexOf("<developer_message>")).toBeGreaterThan(
      prompt.indexOf("Rules:"),
    );
    expect(prompt.trimEnd().endsWith("</agent_reply>")).toBe(true);
    expect(prompt).toContain("Done. Want me to push?");
  });

  it("keeps the start and end of a long reply", () => {
    const reply = `${"a".repeat(3_000)}MIDDLE${"b".repeat(4_000)}`;
    const excerpt = replyExcerpt(reply);
    expect(excerpt.startsWith("a".repeat(1_500))).toBe(true);
    expect(excerpt.endsWith("b".repeat(3_500))).toBe(true);
    expect(excerpt).not.toContain("MIDDLE");
  });

  it("parses the helper's lines and rejects empty or chatty output", () => {
    expect(
      parseReplySuggestions(
        'Here are some suggestions:\n- Yes, push it\n- "Why did the test fail first?"\n1. Add a test for logout\n- Yes, push it',
      ),
    ).toEqual([
      "Yes, push it",
      "Why did the test fail first?",
      "Add a test for logout",
    ]);
    expect(parseReplySuggestions("\n\n")).toBeNull();
  });
});

describe("picks", () => {
  it("puts option picks on one line and messages after it", () => {
    let picks = addPick([], "1A");
    picks = addPick(picks, "Also add a test");
    picks = addPick(picks, "2B");
    expect(composePicks(picks)).toBe("1A 2B\nAlso add a test");
  });

  it("replaces an earlier option for the same question", () => {
    expect(addPick(["1A", "2B"], "1B")).toEqual(["2B", "1B"]);
    expect(composePicks(addPick(["1A", "2B"], "1B"))).toBe("1B 2B");
  });

  it("adds a message only once", () => {
    expect(addPick(["Yes"], "Yes")).toEqual(["Yes"]);
  });
});
