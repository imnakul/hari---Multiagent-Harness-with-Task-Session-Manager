import { describe, expect, it } from "vitest";
import {
  asidePrompt,
  classifyAsideRequest,
  parseAsideRequest,
  promptWithHistory,
  splitAsidePrompt,
  unseenExchanges,
} from "./asideRequest";

const SYSTEM = { role: "system", content: "You are Aside, a browser agent." };
const tools = [{ type: "function", function: { name: "repl" } }];

function turn(messages: unknown[]) {
  return classifyAsideRequest(
    parseAsideRequest({ model: "claude/opus", stream: true, tools, messages }),
  );
}

function panel(title: string, url: string) {
  return {
    role: "user",
    content:
      "<system_message>You're being opened as a sidepanel alongside user's current tab.\n" +
      "`page` is now set to the tab: title=\"" + title + "\" url=\"" + url + "\"\n\n" +
      "<sidepanel_instructions>Use the page tool.</sidepanel_instructions></system_message>",
  };
}

describe("Aside prompts (L-449)", () => {
  it("names the page only when it changed and the guide only for a new session", () => {
    const same = turn([
      SYSTEM,
      panel("PostHog", "https://posthog.com"),
      { role: "user", content: "hi" },
      { role: "assistant", content: "Hello" },
      panel("PostHog", "https://posthog.com"),
      { role: "user", content: "again" },
    ]);
    if (same.kind !== "turn") throw new Error("not a turn");
    expect(same.pageChanged).toBe(false);
    expect(asidePrompt(same, false)).toBe("again");
    const fresh = asidePrompt(same, true);
    expect(fresh).toContain('title="PostHog"');
    expect(fresh).toContain("<sidepanel_instructions>");
    expect(fresh).not.toContain("You're being opened");

    const moved = turn([
      SYSTEM,
      panel("PostHog", "https://posthog.com"),
      { role: "user", content: "hi" },
      { role: "assistant", content: "Hello" },
      panel("Docs", "https://docs.example.com"),
      { role: "user", content: "and here?" },
    ]);
    if (moved.kind !== "turn") throw new Error("not a turn");
    expect(moved.pageChanged).toBe(true);
    const prompt = asidePrompt(moved, false);
    expect(prompt).toContain('title="Docs"');
    expect(prompt).not.toContain("<sidepanel_instructions>");
  });

  it("reads Aside's attached files and lets a files-only turn through", () => {
    const work = turn([
      SYSTEM,
      {
        role: "user",
        content:
          '<system_message>User attached the following files:\n1. File: "./attachments/image.png"\n2. File: "./attachments/notes.txt"\nCall read_file to see them.</system_message>',
      },
    ]);
    expect(work).toMatchObject({
      kind: "turn",
      files: ["./attachments/image.png", "./attachments/notes.txt"],
    });
  });

  it("splits a sent prompt into text, page chip and earlier-chat chip", () => {
    const prompt = promptWithHistory(
      'look\n\n<aside_page>\n`page` is now set to the tab: title="PostHog" url="https://posthog.com/x"\n</aside_page>',
      "User: hi",
    );
    expect(splitAsidePrompt(prompt)).toEqual({
      text: "look",
      history: true,
      page: { title: "PostHog", url: "https://posthog.com/x" },
    });
    expect(splitAsidePrompt("plain")).toEqual({ text: "plain", history: false });
  });

  it("sends only the exchanges after the last user text MonoCode saw", () => {
    const exchanges = [
      { role: "user" as const, text: "a" },
      { role: "assistant" as const, text: "A" },
      { role: "user" as const, text: "b" },
      { role: "assistant" as const, text: "B" },
    ];
    expect(unseenExchanges(exchanges, 1)).toEqual(exchanges.slice(2));
    expect(unseenExchanges(exchanges, 2)).toEqual([]);
  });
});
