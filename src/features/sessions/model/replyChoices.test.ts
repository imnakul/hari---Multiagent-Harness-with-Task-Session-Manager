import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  answeredPicks,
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

  it("skips code and a repeated number", () => {
    const code = "```";
    expect(replyQuestions(`${code}\n1. Which?\n- A. x\n- B. y\n${code}`)).toEqual([]);
    expect(replyQuestions("1. A?\n- A. x\n- B. y\n\n1. B?\n- A. p\n- B. q")).toHaveLength(1);
  });

  it("takes a lettered list whatever the line above it says", () => {
    const reply = "Nothing is deleted, so it's easy to restore. Your options:\n\n- **A. Now**\n- B. Later\n- C. Never";
    expect(replyQuestions(reply)).toMatchObject([{ number: "", options: [{ text: "Now" }, { text: "Later" }, { text: "Never" }] }]);
    expect(replyQuestions("1. Read\n2. Fix it\n\nParts:\n- A. x\n- B. y")[0]?.number).toBe("");
    expect(replyQuestions("- A. only one")).toEqual([]);
    // Of two such lists, the one that asks.
    expect(replyQuestions("Parts:\n- A. x\n- B. y\n\nWhich one?\n- A. Red\n- B. Blue")[0]?.options[0]?.text).toBe("Red");
  });

  it("reads the other ways agents write a letter", () => {
    for (const [a, b] of [
      ["**A.** Red", "**B.** Blue"],
      ["(A) Red", "(B) Blue"],
      ["A) Red", "B) Blue"],
      ["**Option A:** Red", "**Option B:** Blue"],
      ["**A** — Red", "**B** — Blue"],
    ])
      expect(replyQuestions(`Pick one:\n- ${a}\n- ${b}`)[0]?.options.map((option) => option.text)).toEqual(["Red", "Blue"]);
    expect(replyQuestions("- A button is red\n- B is blue")).toEqual([]);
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

describe("what a reply was answered with (L-573)", () => {
  const two = replyQuestions(DISCUSS);
  const one = replyQuestions("Your options:\n- A. Now\n- B. Later");
  const numbered = replyQuestions("1. When?\n- A. Now\n- B. Later");

  it("reads the usual ways to answer", () => {
    for (const message of ["1A 2B", "1a, 2b", "Fix, 1A 2B", "1-A\n2-B", "1. A\n2. B", "1 A and 2 B", "sure 1A, and for the second 2B please"])
      expect(answeredPicks(two, message), message).toEqual(["1A", "2B"]);
    for (const message of ["A", "a, go", "Option A", "go with A", "A + push it", "1A"])
      expect(answeredPicks(one, message), message).toEqual(["Option A"]);
    expect(answeredPicks(numbered, "B")).toEqual(["1B"]);
  });

  it("ticks nothing it is not sure about", () => {
    for (const message of ["Sure", "A quick thing first", "1. A button here\n2. B side", "not 1A", "1A 1B", "9A", "> 1A 2B\nwhy?", "v1A2"])
      expect(answeredPicks(two, message), message).toEqual([]);
    for (const message of ["A quick thing first", "a new idea", "A, B", "A or B", "option a bit later"])
      expect(answeredPicks(one, message), message).toEqual([]);
    expect(answeredPicks(two, "A")).toEqual([]);
    expect(answeredPicks(two, "1A rather than 1B")).toEqual(["1A"]);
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
