import { describe, expect, it } from "vitest";


import type { Resource } from "../../features/resources/model/resourceModel";
import { automaticCandidates, idleFor } from "./useResourceAnalysis";

function resource(patch: Partial<Resource>): Resource {
  return {
    id: "item-000001",
    type: "website",
    title: "Untitled",
    tags: [],
    comments: [],
    media: [],
    source: "page",
    createdAt: 1,
    updatedAt: 1,
    notes: "",
    dir: "/lib/items/x",
    ...patch,
  };
}

describe("automatic analysis (L-534)", () => {
  const list = [
    resource({ id: "a" }),
    resource({ id: "b", analysis: { status: "done", at: 1, summary: "S" } }),
    resource({ id: "c", analysis: { status: "failed", at: 1 } }),
    resource({ id: "d", linked: { kind: "glossary", ref: "x" }, dir: null }),
    resource({ id: "e", type: "repo" }),
  ];

  it("picks items not analysed, not failed before, saved in the library", () => {
    expect(automaticCandidates(list, { types: [] })).toEqual(["a", "e"]);
  });

  it("keeps to the chosen types", () => {
    expect(automaticCandidates(list, { types: ["repo"] })).toEqual(["e"]);
  });

  it("waits the full quiet time", () => {
    expect(idleFor(0, 10, 9 * 60_000)).toBe(false);
    expect(idleFor(0, 10, 10 * 60_000)).toBe(true);
  });
});
