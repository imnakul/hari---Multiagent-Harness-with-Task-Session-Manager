import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  blockCopyText,
  inlinePlain,
  parseMarkdown,
  type Inline,
  type MarkdownBlock,
} from "@/features/sessions/markdownParser";
import { markReply } from "@/features/sessions/replyMarks";
import { answerReader, latestReplyIds } from "@/features/sessions/replyPicks";
import { replyQuestions } from "@/features/sessions/shared/replyChoices";
import { checklistKey, forgetHeldChecks, readChecks, writeChecks } from "@/features/sessions/visualChecks";
import type { Turn } from "@/features/workspace/types";

const disk = vi.hoisted(() => new Map<string, string>());
vi.mock("expo-sqlite/kv-store", () => ({
  default: {
    getItemSync: (key: string) => disk.get(key) ?? null,
    setItem: (key: string, value: string) => {
      disk.set(key, value);
      return Promise.resolve();
    },
  },
}));

const marked = (text: string) => markReply(parseMarkdown(text), replyQuestions(text));
const every = (blocks: MarkdownBlock[]): MarkdownBlock[] =>
  blocks.flatMap((block) => [
    block,
    ...(block.type === "list" ? block.items.flatMap(every) : []),
    ...(block.type === "quote" ? every(block.children) : []),
  ]);
const options = (text: string) =>
  every(marked(text)).flatMap((block) =>
    block.type === "options"
      ? [{ number: block.number, texts: block.options.map((option) => `${option.letter}:${option.blocks.map(blockCopyText).join(" ")}`) }]
      : [],
  );
const labels = (text: string) => {
  const found: string[] = [];
  const inline = (nodes: Inline[]) =>
    nodes.forEach((node) => {
      if (node.type === "label") found.push(`${node.tone}:${node.text}`);
      else if ("children" in node) inline(node.children);
    });
  every(marked(text)).forEach((block) => {
    if (block.type === "paragraph" || block.type === "heading") inline(block.inline);
    if (block.type === "table") block.rows.flat().forEach(inline);
    if (block.type === "options")
      block.options.forEach((option) =>
        option.blocks.forEach((inside) => inside.type === "paragraph" && inline(inside.inline)),
      );
  });
  return found;
};

describe("a reply's options (L-577)", () => {
  it("draws the discuss format's questions as options, with their letters", () => {
    const text = [
      "**Your calls**",
      "",
      "1. Where should it open?",
      "   - **A. In a panel** — recommended",
      "   - B. In a new window",
      "2. When should it save?",
      "   - A. On every change",
      "   - B. On close",
      "",
      "Reply like \"1A 2B\".",
    ].join("\n");
    const found = options(text);
    expect(found.map((question) => question.number)).toEqual(["1", "2"]);
    expect(found[0]!.texts[1]).toBe("B:B. In a new window");
    expect(found[0]!.texts[0]).toMatch(/^A:A\. In a panel/);
    expect(labels(text)).toContain("decision:Your calls");
  });

  it("splits options written as plain lines from the question above them", () => {
    const text = "Which one do you want?\nA. Keep it\nB. Remove it";
    const [question, choice] = marked(text);
    expect(question!.type === "paragraph" && inlinePlain(question!.inline)).toBe("Which one do you want?");
    expect(choice!.type).toBe("options");
    expect(options(text)[0]!.texts).toEqual(["A:A. Keep it", "B:B. Remove it"]);
  });

  it("puts a reason under the options, not into the last one", () => {
    const list = "1. Which one?\n   - A. Keep it\n   - B. Remove it\n   *Research:* people keep it.";
    const lines = "Which one do you want?\nA. Keep it\nB. Remove it\nMy take: A.";
    expect(options(list)[0]!.texts).toEqual(["A:A. Keep it", "B:B. Remove it"]);
    expect(labels(list)).toEqual(["research:Research"]);
    expect(options(lines)[0]!.texts).toEqual(["A:A. Keep it", "B:B. Remove it"]);
    expect(labels(lines)).toEqual(["take:My take"]);
    // A second line that isn't a reason stays with its option.
    expect(options("1. Which one?\n   - A. Keep it\n   - B. Remove it\n     and its files")[0]!.texts[1]).toContain("and its files");
  });

  it("takes any lettered list, whatever the line above it says", () => {
    expect(options("It's easy to restore. Your options:\n\n- **A.** Now\n- B. Later")[0]!.texts).toEqual(["A:A. Now", "B:B. Later"]);
    expect(options("- A note\n- B side")).toEqual([]);
  });
});

describe("a reply's labels (L-577)", () => {
  it("colours the reasons and the recommended option", () => {
    expect(labels("*My take:* go with the first.")).toEqual(["take:My take"]);
    expect(labels("*Common practice:* most apps do this.")).toEqual(["practice:Common practice"]);
    expect(labels("A mix of both (recommended).")).toEqual(["recommended:Recommended"]);
  });

  it("drops no words around a label", () => {
    const [block] = marked("**My take**: go now.");
    expect(block!.type === "paragraph" && inlinePlain(block!.inline)).toBe("My take go now.");
  });

  it("does not colour a heading that only names a section", () => {
    expect(labels("## Research")).toEqual([]);
  });
});

describe("a reply's checklist (L-577)", () => {
  beforeEach(() => {
    disk.clear();
    forgetHeldChecks();
  });

  it("turns boxes into rows and keeps the agent's own ticks", () => {
    const [block] = marked("- [x] Built the reader\n- [ ] Test it on the phone");
    expect(block!.type).toBe("checks");
    if (block!.type !== "checks") return;
    expect(block!.items.map((item) => [item.done, inlinePlain(item.inline)])).toEqual([
      [true, "Built the reader"],
      [false, "Test it on the phone"],
    ]);
  });

  it("leaves a list alone when only some items have a box", () => {
    expect(marked("- [x] done\n- plain")[0]!.type).toBe("list");
  });

  it("keeps ticks across a restart, and forgets an untouched list", () => {
    const key = checklistKey(undefined, ["one", "two"]);
    writeChecks(key, [1]);
    forgetHeldChecks();
    expect(readChecks(key)).toEqual([1]);
    writeChecks(key, []);
    forgetHeldChecks();
    expect(readChecks(key)).toEqual([]);
  });

  it("reads a damaged store as nothing ticked", () => {
    disk.set("hari.visualChecks", "{oops");
    expect(readChecks("any")).toEqual([]);
  });
});

describe("which replies can be answered by a tap (L-577)", () => {
  const turn = (id: string, items: Turn["items"]): Turn => ({ id, items }) as Turn;
  const user = (id: string) => ({ type: "user", id, text: "hi" }) as Turn["items"][number];
  const text = (id: string, streaming = false) =>
    ({ type: "text", id, text: "A. one", streaming }) as Turn["items"][number];

  it("takes the finished replies after the last message", () => {
    expect(latestReplyIds([turn("1", [user("u1"), text("old")]), turn("2", [user("u2"), text("a"), text("b")])])).toBe("b\na");
  });

  it("reads what an older reply was answered with", () => {
    const ask = { type: "text", id: "a", text: "1. When?\n- A. Now\n- B. Later" } as Turn["items"][number];
    const said = (words: string) => answerReader([turn("1", [user("u1"), ask]), turn("2", [{ ...user("u2"), text: words } as Turn["items"][number]])])("a");
    expect(said("1B, go")).toEqual(["1B"]);
    expect(said("your call")).toEqual([]);
    expect(answerReader([turn("1", [user("u1"), ask])])("a")).toEqual([]);
  });

  it("takes none while a reply is written, or once you have answered", () => {
    expect(latestReplyIds([turn("1", [user("u1"), text("a", true)])])).toBe("");
    expect(latestReplyIds([turn("1", [user("u1"), text("a")]), turn("2", [user("u2")])])).toBe("");
  });
});
