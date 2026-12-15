import { describe, expect, it } from "vitest";
import { isLibraryOnlySkill, splitInactive } from "./skillInactive";

const entry = (
  name: string,
  scope: string,
  source: string,
  sources: string[],
  lock: string | null = null,
) => ({ name, skill: { scope, source }, sources, lock });

describe("isLibraryOnlySkill", () => {
  it("is true for a library skill with no provider copy", () => {
    expect(isLibraryOnlySkill({ scope: "user", source: "agents" }, ["agents"])).toBe(true);
  });

  it("is false once Claude or OpenCode has a copy", () => {
    expect(isLibraryOnlySkill({ scope: "user", source: "agents" }, ["agents", "claude"])).toBe(false);
    expect(isLibraryOnlySkill({ scope: "user", source: "agents" }, ["agents", "opencode"])).toBe(false);
  });

  it("is false for project skills and provider-only skills", () => {
    expect(isLibraryOnlySkill({ scope: "project", source: "agents" }, ["agents"])).toBe(false);
    expect(isLibraryOnlySkill({ scope: "user", source: "claude" }, ["claude"])).toBe(false);
  });
});

describe("splitInactive", () => {
  it("moves library-only skills to inactive and keeps order", () => {
    const list = [
      entry("a", "user", "agents", ["agents", "claude"]),
      entry("b", "user", "agents", ["agents"]),
      entry("c", "project", "agents", ["agents"]),
      entry("d", "user", "agents", ["agents"]),
    ];
    const { active, inactive } = splitInactive(list);
    expect(active.map((e) => e.name)).toEqual(["a", "c"]);
    expect(inactive.map((e) => e.name)).toEqual(["b", "d"]);
  });

  it("never moves a locked skill", () => {
    const { inactive } = splitInactive([entry("p", "user", "agents", ["agents"], "plugin")]);
    expect(inactive).toEqual([]);
  });
});
