import { describe, expect, it } from "vitest";
import type { Block } from "./session";
import { hariToolCall, hariWorkSummary } from "./hariToolCall";

function shell(text: string): Block {
  return { id: text, role: "tool", text, tool: { kind: "shell" } };
}

describe("Hari CLI tool calls", () => {
  it("recognizes app actions with absolute, quoted, or bare executables", () => {
    expect(
      hariToolCall(
        shell(
          "/repo/target/debug/Hari.app/Contents/MacOS/hari app notes.list --json '{}'",
        ),
      )?.label,
    ).toBe("List notes");
    expect(
      hariToolCall(
        shell(
          "'/Applications/Hari App/hari' app folders.move --input -",
        ),
      )?.label,
    ).toBe("Move a session");
    expect(
      hariToolCall(
        shell('"C:\\Program Files\\Hari\\hari.exe" app notes.list'),
      )?.label,
    ).toBe("List notes");
    expect(hariToolCall(shell("hari app --help"))?.label).toBe(
      "View CLI commands",
    );
    expect(
      hariToolCall(shell("hari app sessions.read --json '{}'"))?.label,
    ).toBe("Read a session");
    expect(
      hariToolCall(shell("hari app sessions.send --json '{}'"))?.label,
    ).toBe("Continue a session");
    expect(
      hariToolCall(shell("hari app sessions.draft --json '{}'"))?.label,
    ).toBe("Save a draft");
    for (const [action, label] of [
      ["sessions.stop", "Stop a session"],
      ["sessions.archive", "Archive a session"],
      ["sessions.delete", "Delete a session"],
    ]) {
      expect(
        hariToolCall(shell(`hari app ${action} --json '{}'`))?.label,
      ).toBe(label);
    }
    expect(
      hariToolCall(shell("hari app notes.write --input -"))?.label,
    ).toBe("Write a note");
    expect(
      hariToolCall({
        id: "generic",
        role: "tool",
        text: "Run command:",
        tool: { kind: "other", title: "hari app sessions.start" },
      })?.label,
    ).toBe("Start a session");
    expect(
      hariToolCall({
        id: "codex-action",
        role: "tool",
        text: "List",
        tool: {
          kind: "execute",
          preview: { kind: "shell", title: "hari app notes.list" },
        },
      })?.label,
    ).toBe("List notes");
  });

  it("does not restyle unrelated commands or text mentioning the CLI", () => {
    expect(
      hariToolCall(shell("echo hari app notes.list")),
    ).toBeUndefined();
    expect(hariToolCall(shell("hari control list"))).toBeUndefined();
    expect(
      hariToolCall({
        id: "prose",
        role: "assistant",
        text: "hari app notes.list",
      }),
    ).toBeUndefined();
  });

  it("does not compact compound shell commands or hide a longer shell preview", () => {
    for (const command of [
      "hari app notes.list && echo extra",
      "hari app notes.list; echo extra",
      "hari app notes.list | cat",
      "hari app notes.list\necho extra",
      "hari app notes.list --json \"$(echo extra)\"",
    ]) {
      expect(hariToolCall(shell(command))).toBeUndefined();
    }
    expect(
      hariToolCall({
        id: "short-title",
        role: "tool",
        text: "hari app notes.list",
        tool: {
          kind: "shell",
          title: "hari app notes.list",
          preview: {
            kind: "shell",
            title: "hari app notes.list && echo extra",
          },
        },
      }),
    ).toBeUndefined();
    expect(
      hariToolCall(
        shell("hari app sessions.send --json '{\"prompt\":\"a; b\"}'"),
      )?.command,
    ).toBe("hari app sessions.send --json '{\"prompt\":\"a; b\"}'");
  });

  it("names a group only when all its tool calls use Hari", () => {
    const calls = [
      shell("hari app --help"),
      shell("hari app notes.list"),
    ];
    expect(hariWorkSummary(calls, true)).toBe("Using Hari");
    expect(hariWorkSummary(calls, false)).toBe("Used Hari");
    expect(
      hariWorkSummary([...calls, shell("git status")], true),
    ).toBeUndefined();
  });
});
