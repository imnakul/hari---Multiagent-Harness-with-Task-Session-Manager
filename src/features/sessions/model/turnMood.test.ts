import { describe, expect, it } from "vitest";
import type { Block } from "./session";
import { endedMood, lastTurnFailed, turnMarks, turnSummaries, turnSummaryText } from "./turnMood";

const prompt = (id: string): Block => ({ id, role: "user", text: id });
const reply = (id: string): Block => ({ id, role: "assistant", text: id });
const edit = (id: string): Block => ({ id, role: "tool", text: "", tool: { kind: "edit" } });
const failure = (id: string): Block => ({ id, role: "system", text: "boom", notice: "error" });

describe("lastTurnFailed", () => {
  it("looks only at the last turn", () => {
    expect(lastTurnFailed([prompt("p1"), failure("e1"), prompt("p2"), reply("r2")])).toBe(false);
    expect(lastTurnFailed([prompt("p1"), reply("r1"), failure("e1")])).toBe(true);
  });

  it("gives the mood a finished turn leaves", () => {
    expect(endedMood([prompt("p1"), reply("r1")])).toBe("done");
    expect(endedMood([prompt("p1"), failure("e1")])).toBe("error");
  });
});

describe("turnMarks", () => {
  it("marks edits and errors per prompt, error first", () => {
    const marks = turnMarks([
      prompt("p1"),
      edit("t1"),
      prompt("p2"),
      reply("r2"),
      prompt("p3"),
      edit("t3"),
      failure("e3"),
      edit("t3b"),
    ]);
    expect(marks.get("p1")).toBe("edit");
    expect(marks.has("p2")).toBe(false);
    expect(marks.get("p3")).toBe("error");
  });

  it("skips internal prompts as turn starts", () => {
    const internal: Block = { ...prompt("i1"), internal: true };
    const marks = turnMarks([prompt("p1"), internal, edit("t1")]);
    expect(marks.get("p1")).toBe("edit");
    expect(marks.has("i1")).toBe(false);
  });
});

describe("turnSummaries (L-448)", () => {
  const run = (id: string): Block => ({ id, role: "tool", text: "", tool: { kind: "execute" } });
  const editFile = (id: string, path: string): Block => ({
    id,
    role: "tool",
    text: "",
    tool: { kind: "edit", preview: { kind: "write", path } },
  });

  it("colours by what the turn did: commands, plans, files, errors", () => {
    const planned: Block = { ...reply("plan1"), plan: { status: "ready" } };
    const marks = turnMarks([
      prompt("p1"),
      run("c1"),
      prompt("p2"),
      planned,
      run("c2"),
      prompt("p3"),
      reply("r3"),
    ]);
    expect(marks.get("p1")).toBe("run");
    expect(marks.get("p2")).toBe("plan");
    expect(marks.has("p3")).toBe(false);
  });

  it("counts distinct files and commands for the card", () => {
    const summary = turnSummaries([
      prompt("p1"),
      editFile("e1", "a.ts"),
      editFile("e2", "a.ts"),
      editFile("e3", "b.ts"),
      run("c1"),
    ]).get("p1");
    expect(summary).toMatchObject({ mark: "edit", filesChanged: 2, commands: 1 });
    expect(summary && turnSummaryText(summary)).toBe("Changed 2 files · Ran 1 command");
    const plain = turnSummaries([prompt("p2"), reply("r2")]).get("p2");
    expect(plain && turnSummaryText(plain)).toBeNull();
  });
});
