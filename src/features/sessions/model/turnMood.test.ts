import { describe, expect, it } from "vitest";
import type { Block } from "./session";
import { endedMood, lastTurnFailed, turnMarks } from "./turnMood";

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
