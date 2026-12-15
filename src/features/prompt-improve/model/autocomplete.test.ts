import { describe, expect, it } from "vitest";
import {
  EMPTY_SOURCES,
  suggestCompletions,
  type AutocompleteSources,
} from "./autocomplete";

function sources(patch: Partial<AutocompleteSources>): AutocompleteSources {
  return { ...EMPTY_SOURCES, ...patch };
}

describe("suggestCompletions (L-528)", () => {
  it("finishes a line from an earlier prompt that starts the same way", () => {
    const result = suggestCompletions(
      "Refactor the auth middleware ",
      sources({
        history: [
          "Refactor the auth middleware to use JWT refresh tokens. Then add tests.",
        ],
      }),
    );
    expect(result[0]).toEqual({
      completion: "to use JWT refresh tokens.",
      source: "history",
    });
  });

  it("matches case-insensitively and keeps the typed text", () => {
    const result = suggestCompletions(
      "refactor the",
      sources({ history: ["Refactor the header"] }),
    );
    expect(result[0]?.completion).toBe(" header");
  });

  it("continues a phrase found inside an earlier prompt", () => {
    const result = suggestCompletions(
      "Please fix the header spacing ",
      sources({
        history: ["Also fix the header spacing on mobile, then ship"],
      }),
    );
    expect(result[0]).toEqual({ completion: "on mobile,", source: "history" });
  });

  it("finishes a partly typed word inside a phrase", () => {
    const result = suggestCompletions(
      "now fix the head",
      sources({ history: ["we should fix the header spacing"] }),
    );
    expect(result[0]?.completion).toBe("er spacing");
  });

  it("finishes glossary terms and file names", () => {
    const result = suggestCompletions(
      "add coy",
      sources({
        glossary: ["Coyote time = a grace period to jump"],
        files: ["src/player/coyote.ts"],
      }),
    );
    expect(result).toEqual([
      { completion: "ote time", source: "glossary" },
      { completion: "ote.ts", source: "file" },
    ]);
  });

  it("finishes a path once a slash is typed", () => {
    const result = suggestCompletions(
      "look at src/ser",
      sources({ files: ["src\\server\\auth.ts"] }),
    );
    expect(result[0]).toEqual({ completion: "ver/auth.ts", source: "file" });
  });

  it("ranks history before saved prompts and drops repeats", () => {
    const result = suggestCompletions(
      "Write tests",
      sources({
        history: ["Write tests for the parser"],
        saved: ["Write tests for the parser", "Write tests first, then code"],
      }),
    );
    expect(result).toEqual([
      { completion: " for the parser", source: "history" },
      { completion: " first, then code", source: "saved" },
    ]);
  });

  it("stays quiet for very short lines and works on the last line only", () => {
    const all = sources({ history: ["fix the header"] });
    expect(suggestCompletions("fi", all)).toEqual([]);
    expect(
      suggestCompletions("fix the header\nfix the", all)[0]?.completion,
    ).toBe(" header");
  });

  it("uses this chat's replies: their names and what came next (L-539)", () => {
    const chat = [
      "The jump comes from `usePromptAutocomplete`: hovering a row changes the ghost text, so the box grows.",
    ];
    expect(suggestCompletions("look at usePromptA", sources({ chat }))[0]).toEqual({
      completion: "utocomplete",
      source: "chat",
    });
    expect(
      suggestCompletions("hovering a row ", sources({ chat }))[0],
    ).toEqual({ completion: "changes the ghost text,", source: "chat" });
  });

  it("ranks your own prompts before the chat's replies", () => {
    const result = suggestCompletions(
      "fix the hover ",
      sources({
        history: ["fix the hover glide in Suggestions"],
        chat: ["fix the hover loop first"],
      }),
    );
    expect(result[0]?.source).toBe("history");
    expect(result.some((item) => item.source === "chat")).toBe(true);
  });

  it("returns at most the limit", () => {
    const result = suggestCompletions(
      "make it",
      sources({
        history: [
          "make it faster",
          "make it smaller",
          "make it blue",
          "make it pop",
        ],
      }),
      2,
    );
    expect(result).toHaveLength(2);
  });

  it("cuts long completions on a word edge", () => {
    const long = `Start here ${"with many words ".repeat(20)}`;
    const completion = suggestCompletions(
      "Start here",
      sources({ history: [long] }),
    )[0]?.completion;
    expect(completion?.length).toBeLessThanOrEqual(120);
    expect(completion?.endsWith(" ")).toBe(false);
  });
});
