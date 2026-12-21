import { describe, expect, it } from "vitest";
import type { Block } from "../../sessions/model/session";
import {
  addPick,
  buildReplySuggestionPrompt,
  composePicks,
  finishedTurn,
  instantSuggestions,
  mergeSuggestions,
  sameSuggestion,
  turnWorkSummary,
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

describe("mergeSuggestions caps (L-551)", () => {
  const reply = (text: string) =>
    ({ kind: "message", text, source: "reply" }) as const;
  const texts = (items: ReturnType<typeof mergeSuggestions>) =>
    items.map((item) => (item.kind === "message" ? `${item.source}:${item.text}` : "q"));

  it("shows at most 3: 2 from the reply, then AI, best first", () => {
    const merged = mergeSuggestions(
      [reply("Ship it"), reply("Go ahead: build it now"), reply("Go ahead: write a spec")],
      ["Why not add a test first?", "Can we check the real API?", "Keep the old cache?"],
    );
    expect(texts(merged)).toEqual([
      "reply:Ship it",
      "reply:Go ahead: build it now",
      "ai:Why not add a test first?",
    ]);
  });

  it("keeps 2 reply rows while AI is coming, 3 when no AI comes", () => {
    const instant = [reply("A one"), reply("B two"), reply("C three")];
    expect(mergeSuggestions(instant, [], true)).toHaveLength(2);
    expect(mergeSuggestions(instant, [], false)).toHaveLength(3);
  });

  it("lets AI fill all 3 when the reply offers nothing, questions apart", () => {
    const merged = mergeSuggestions([], ["One thing", "Two things", "Three things", "Four"]);
    expect(texts(merged)).toEqual(["ai:One thing", "ai:Two things", "ai:Three things"]);
  });

  it("drops an AI rewording or a second go-ahead", () => {
    const merged = mergeSuggestions(
      [reply("Go ahead: i can draft a short message for the backend about point 1")],
      [
        "Go ahead, draft the backend message and log it",
        "Should we compute it from Score % instead?",
      ],
    );
    expect(texts(merged)).toEqual([
      "reply:Go ahead: i can draft a short message for the backend about point 1",
      "ai:Should we compute it from Score % instead?",
    ]);
  });
});

describe("sameSuggestion", () => {
  it("matches rewordings and go-aheads, not different asks", () => {
    expect(sameSuggestion("Yes, go ahead", "Sure, do it")).toBe(true);
    expect(
      sameSuggestion("Add a test for the logout flow", "Please add a logout flow test"),
    ).toBe(true);
    expect(sameSuggestion("Add a test for logout", "Check the real API response")).toBe(false);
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
      recent: ["old"],
    });
  });

  it("adds what the agent did and the developer's recent messages (L-552)", () => {
    const tool = (id: string, tool: NonNullable<Block["tool"]>, text = "") =>
      ({ id, role: "tool", text, tool }) as Block;
    const turn = finishedTurn([
      ...["one", "two", "three", "four", "five", "six"].map((text) =>
        block("user", `do: ${text}`, { id: text }),
      ),
      block("user", "draft", { draft: true }),
      block("user", "Fix login"),
      tool("t1", { kind: "edit", status: "completed", preview: { kind: "diff", path: "src/a/login.ts" } as never }),
      tool("t2", { kind: "edit", status: "completed", paths: ["src/b/auth.ts", "src/a/login.ts"] }),
      tool("t3", { kind: "execute", status: "failed", title: "npx vitest run" }, "npx vitest run"),
      tool("t4", { kind: "read", status: "completed", preview: { kind: "file", path: "README.md" } as never }),
      block("assistant", "Tests fail. Fix?", { id: "last" }),
    ]);
    expect(turn?.recent).toEqual(["do: two", "do: three", "do: four", "do: five", "do: six"]);
    expect(turn?.work).toContain("Edited 2 files: login.ts, auth.ts");
    expect(turn?.work).toContain("Ran 1 command");
    expect(turn?.work).toMatch(/Failed: .*vitest/);
    expect(turn?.work).not.toContain("README");
  });

  it("has no work line when the agent only read files", () => {
    expect(
      turnWorkSummary([
        { id: "r", role: "tool", text: "", tool: { kind: "read", status: "completed" } },
      ]),
    ).toBeUndefined();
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

describe("helper prompt context (L-552)", () => {
  it("gives the developer's voice and the agent's work, in order", () => {
    const prompt = buildReplySuggestionPrompt({
      replyId: "r",
      reply: "Two tests fail.",
      message: "Fix it",
      work: "Failed: npx vitest run",
      recent: ["do: push and release"],
    });
    const at = (tag: string) => prompt.indexOf(tag);
    expect(at("<developer_earlier_messages>")).toBeGreaterThan(at("Rules:"));
    expect(at("<developer_message>")).toBeGreaterThan(at("</developer_earlier_messages>"));
    expect(at("<agent_work>")).toBeGreaterThan(at("</developer_message>"));
    expect(at("<agent_reply>")).toBeGreaterThan(at("</agent_work>"));
    expect(prompt).toContain("- do: push and release");
    expect(prompt).toContain("reply with only NONE");
  });

  it("reads NONE as no suggestions, not a failure", () => {
    expect(parseReplySuggestions("NONE")).toEqual([]);
    expect(parseReplySuggestions(" none. ")).toEqual([]);
    expect(parseReplySuggestions("")).toBeNull();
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
    expect(prompt).not.toContain("<already_offered>");
  });

  it("lists the reply's shown messages so the AI doesn't repeat them (L-551)", () => {
    const prompt = buildReplySuggestionPrompt(
      { replyId: "r", reply: "Want me to push?", message: "" },
      ["Yes, go ahead", "Not yet"],
    );
    expect(prompt).toContain("write up to 3 short messages");
    expect(prompt.trimEnd().endsWith(
      "<already_offered>\n- Yes, go ahead\n- Not yet\n</already_offered>",
    )).toBe(true);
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
