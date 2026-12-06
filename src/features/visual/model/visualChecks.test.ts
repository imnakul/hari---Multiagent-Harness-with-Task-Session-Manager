// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { checklistKey, readChecks, writeChecks } from "./visualChecks";

describe("visual checklist ticks", () => {
  beforeEach(() => localStorage.clear());

  it("keys a checklist by its text, so the same list finds its ticks again", () => {
    expect(checklistKey("Tasks", ["a", "b"])).toBe(checklistKey("Tasks", ["a", "b"]));
    expect(checklistKey("Tasks", ["a", "b"])).not.toBe(checklistKey("Tasks", ["a", "c"]));
    expect(checklistKey(undefined, ["ab"])).not.toBe(checklistKey(undefined, ["a", "b"]));
  });

  it("saves ticks once each, in order, and forgets an emptied list", () => {
    writeChecks("k", [2, 0, 2]);
    expect(readChecks("k")).toEqual([0, 2]);
    writeChecks("k", []);
    expect(readChecks("k")).toEqual([]);
    expect(localStorage.getItem("monocode.visualChecks")).toBe("{}");
  });

  it("reads a damaged store as nothing ticked", () => {
    localStorage.setItem("monocode.visualChecks", '{"k":[1,"x",-1,2.5,3],"bad":5}');
    expect(readChecks("k")).toEqual([1, 3]);
    expect(readChecks("bad")).toEqual([]);
    localStorage.setItem("monocode.visualChecks", "not json");
    expect(readChecks("k")).toEqual([]);
  });

  it("lets the oldest lists go past its limit", () => {
    for (let index = 0; index < 305; index += 1) writeChecks(`list-${index}`, [0]);
    expect(readChecks("list-0")).toEqual([]);
    expect(readChecks("list-304")).toEqual([0]);
  });
});
