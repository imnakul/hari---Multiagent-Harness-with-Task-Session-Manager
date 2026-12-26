import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  joinPicks,
  labelTone,
  leadingLabel,
  questionForOptions,
  recommendedNote,
  replyQuestions,
  splitPicks,
  togglePick,
} from "./replyChoices";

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

describe("replyQuestions (L-573)", () => {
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

  it("reads headings, bold numbers and one question with no number", () => {
    expect(replyQuestions("### 1. Colour\n\nBoth work.\n\n- A. Red\n- B. Blue")[0]?.number).toBe("1");
    expect(replyQuestions("**2. Size?**\n\nA. Big\nB. Small")[0]?.number).toBe("2");
    expect(replyQuestions("Which one?\n- A. Red\n- B. Blue")[0]?.number).toBe("");
    expect(replyQuestions("**One decision for you**\n\n- A. Red\n- B. Blue")).toHaveLength(1);
  });

  it("skips code, notes about parts and a repeated number", () => {
    const code = "```";
    expect(replyQuestions(`${code}\n1. Which?\n- A. x\n- B. y\n${code}`)).toEqual([]);
    expect(replyQuestions("1. Read\n2. Fix it\n\nParts:\n- A. x\n- B. y")).toEqual([]);
    expect(replyQuestions("1. A?\n- A. x\n- B. y\n\n1. B?\n- A. p\n- B. q")).toHaveLength(1);
  });

  it("needs the number when two questions have the same options", () => {
    const both = replyQuestions("1. Push?\n- A. Yes\n- B. No\n2. Release?\n- A. Yes\n- B. No");
    expect(questionForOptions(both, ["Yes", "No"])).toBeNull();
    expect(questionForOptions(both, ["Yes", "No"], "2")?.number).toBe("2");
  });
});

describe("picks in the message box (L-573)", () => {
  it("reads only picks at the start", () => {
    expect(splitPicks("1A 2B, but small")).toEqual({ picks: ["1A", "2B"], rest: "but small" });
    expect(splitPicks("1A 2B but small")).toEqual({ picks: ["1A", "2B"], rest: "but small" });
    expect(splitPicks("Use 1A")).toEqual({ picks: [], rest: "Use 1A" });
    expect(splitPicks("1Apple")).toEqual({ picks: [], rest: "1Apple" });
  });

  it("adds in question order, swaps and takes back", () => {
    let text = togglePick("", "2", "B");
    text = togglePick(text, "1", "A");
    expect(text).toBe("1A 2B ");
    text = togglePick(`${text}and test it`, "1", "C");
    expect(text).toBe("1C 2B\nand test it");
    expect(togglePick(togglePick(text, "1", "C"), "2", "B")).toBe("and test it");
    expect(togglePick("Option A ", "", "B")).toBe("Option B ");
    expect(joinPicks([], "hi")).toBe("hi");
  });
});

describe("labels (L-574)", () => {
  it("knows the short labels and not sentences", () => {
    expect(labelTone("One decision for you:")).toBe("decision");
    expect(labelTone("Your calls")).toBe("decision");
    expect(labelTone("My take:")).toBe("take");
    expect(labelTone("My take on this")).toBeNull();
    expect(leadingLabel("Common practice: most do")).toMatchObject({ tone: "practice", rest: " most do" });
    expect(leadingLabel("Research shows this")).toBeNull();
  });

  it("finds a recommended note, not the word in a sentence", () => {
    expect(recommendedNote("Mix (recommended): both")).toMatchObject({ before: "Mix", after: ": both" });
    expect(recommendedNote(" — recommended")).toMatchObject({ before: "" });
    expect(recommendedNote("It is recommended to rest")).toBeNull();
    expect(recommendedNote("Rest — recommended by doctors")).toBeNull();
  });
});

it("is the same file on the phone", () => {
  const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
  expect(read("mobile/src/features/sessions/shared/replyChoices.ts")).toBe(
    read("src/features/sessions/model/replyChoices.ts"),
  );
});
