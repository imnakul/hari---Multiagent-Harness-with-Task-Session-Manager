import { describe, expect, it } from "vitest";
import { readNativeMenu, sameNativeMenu } from "./claudeInteractiveMenu";

const screen = (text: string): string[] => text.split("\n");
const RESUME = `
 ● An earlier reply.

────────────────────────────────────────────────
 This session is 5h old and 180k tokens.

 Resuming the full session uses a lot of your usage limits. Resuming from a
 summary uses less.

 ❯ 1. Resume from summary (instant, recommended)
   2. Resume full session as-is
   3. Don't ask me again

 Enter to confirm · Esc to cancel
`;

describe("Claude's native menus (L-563)", () => {
  it("reads the question and its choices", () => {
    expect(readNativeMenu(screen(RESUME))).toEqual({
      prompt:
        "This session is 5h old and 180k tokens. Resuming the full session uses a lot of your usage limits. Resuming from a summary uses less.",
      options: [
        { label: "Resume from summary (instant, recommended)" },
        { label: "Resume full session as-is" },
        { label: "Don't ask me again" },
      ],
      selected: 0,
    });
  });
  it("reads descriptions, blank rows between choices and a moved pointer", () => {
    const menu = readNativeMenu(
      screen(
        "How should Claude continue?\n\n  1. Resume from summary\n     Uses less of your limits\n\n❯ 2. Resume full session\n     Keeps every\n     message\n",
      ),
    );
    expect(menu).toEqual({
      prompt: "How should Claude continue?",
      options: [
        {
          label: "Resume from summary",
          description: "Uses less of your limits",
        },
        { label: "Resume full session", description: "Keeps every message" },
      ],
      selected: 1,
    });
  });
  it("reads the resume question without numbers, but no other unnumbered list", () => {
    const list = (first: string): string =>
      `Resume?\n\n ❯ ${first}\n   Another choice\n   A third\n`;
    expect(
      readNativeMenu(screen(list("Resume from summary")))?.options,
    ).toHaveLength(3);
    expect(readNativeMenu(screen(list("Dark mode")))).toBeNull();
  });
  it.each([
    ["an empty prompt", "────────────\n❯ \n────────────\n  ? for shortcuts"],
    [
      "a draft that is a list",
      "────────────\n❯ 1. one\n  2. two\n────────────\n  ? for shortcuts",
    ],
    [
      "an earlier message that is a list",
      "❯ 1. one\n  2. two\n\n● Reply\n  with text\n  over\n  rows\n",
    ],
    ["numbers that do not start at one", " ❯ 3. three\n   4. four\n"],
    ["a single choice", " ❯ 1. only\n"],
    ["no pointer", "   1. one\n   2. two\n"],
  ])("does not take %s for a menu", (_name, text) => {
    expect(readNativeMenu(screen(text))).toBeNull();
  });
  it("knows the same menu after the pointer moved", () => {
    const menu = readNativeMenu(screen(RESUME));
    const moved = readNativeMenu(
      screen(RESUME.replace("❯ 1", "  1").replace("  2. R", "❯ 2. R")),
    );
    expect(moved?.selected).toBe(1);
    expect(sameNativeMenu(menu, moved)).toBe(true);
    expect(sameNativeMenu(menu, null)).toBe(false);
  });
});
