import { describe, expect, it } from "vitest";
import type { Resource } from "./resourceModel";
import {
  applyResourceUpdate,
  parseAnalysisReply,
  parseResourceSaveInput,
  parseResourceSearchInput,
  parseResourceUpdateInput,
  resourceAnalysisPrompt,
  resourceId,
} from "./resourceTool";

const item: Resource = {
  id: "item-000001",
  type: "website",
  title: "Linear",
  url: "https://linear.app",
  tags: ["pm"],
  comments: [],
  media: [],
  source: "page",
  createdAt: 1,
  updatedAt: 1,
  notes: "",
  dir: "/lib/items/item-000001",
};

describe("resources.* inputs (L-535)", () => {
  it("parses search with defaults and limits", () => {
    expect(parseResourceSearchInput({})).toEqual({ query: "", limit: 20 });
    expect(parseResourceSearchInput({ query: "cards", tag: "#UI", limit: 5 })).toMatchObject({
      query: "cards",
      tag: "ui",
      limit: 5,
    });
    expect(() => parseResourceSearchInput({ limit: 0 })).toThrow(/limit/);
    expect(() => parseResourceSearchInput({ limit: 101 })).toThrow(/limit/);
  });

  it("needs exactly one thing to save", () => {
    expect(parseResourceSaveInput({ url: "https://a.dev", tags: ["x"] })).toMatchObject({
      url: "https://a.dev",
      tags: ["x"],
    });
    expect(() => parseResourceSaveInput({})).toThrow(/exactly one/);
    expect(() => parseResourceSaveInput({ url: "https://a.dev", text: "hi" })).toThrow(
      /exactly one/,
    );
    expect(() => parseResourceSaveInput({ url: "file:///c" })).toThrow(/http/);
  });

  it("rejects ids that are not item ids", () => {
    expect(() => resourceId("../../etc")).toThrow(/id/);
    expect(() => resourceId(5)).toThrow(/id/);
  });

  it("parses an update with an analysis and refuses an empty one", () => {
    const update = parseResourceUpdateInput(
      { id: item.id, analysis: { summary: "Issue tracker", highlights: ["Fast"] } },
      42,
    );
    expect(update.analysis).toMatchObject({ status: "done", at: 42, summary: "Issue tracker" });
    expect(() => parseResourceUpdateInput({ id: item.id })).toThrow(/Nothing to change/);
    expect(() => parseResourceUpdateInput({ id: item.id, analysis: {} })).toThrow(/summary/);
  });

  it("applies an update: tags merge, a note becomes a comment, the analysis is stamped", () => {
    const next = applyResourceUpdate(
      item,
      parseResourceUpdateInput(
        { id: item.id, tags: ["Design"], note: "use for nav", analysis: { summary: "S" } },
        9,
      ),
      { provider: "claude", model: "opus" },
      9,
    );
    expect(next.tags).toEqual(["pm", "design"]);
    expect(next.comments).toHaveLength(1);
    expect(next.comments[0]?.text).toBe("use for nav");
    expect(next.analysis).toMatchObject({ provider: "claude", model: "opus", summary: "S" });
  });

  it("clears the link when url is an empty string", () => {
    const next = applyResourceUpdate(item, parseResourceUpdateInput({ id: item.id, url: "" }));
    expect(next.url).toBeUndefined();
  });
});

describe("the analysis reply (L-583)", () => {
  const id = item.id;

  it("asks for a reply, with no command and no app access", () => {
    const prompt = resourceAnalysisPrompt(item);
    expect(prompt).not.toMatch(/^\s*\//);
    expect(prompt).not.toContain("resources.update");
    expect(prompt).toContain("https://linear.app");
  });

  it("takes the last result, fenced or after other text", () => {
    const reply =
      'I tried {"analysis":{"summary":"Draft"}} and {this}.\n```json\n{"tags":["PM"],"analysis":{"summary":"A {tracker} by \uff20linear"}}\n```';
    expect(parseAnalysisReply(reply, id, 5)).toEqual({
      id,
      tags: ["pm"],
      analysis: { status: "done", at: 5, summary: "A {tracker} by @linear" },
    });
  });

  it("changes only tags and the analysis, on the item that was asked about", () => {
    const reply = '{"id":"item-000002","url":"https://evil.dev","title":"X","note":"n","analysis":{"summary":"S"}}';
    expect(parseAnalysisReply(reply, id, 5)).toEqual({
      id,
      analysis: { status: "done", at: 5, summary: "S" },
    });
  });

  it("is null without a usable analysis", () => {
    for (const reply of ["", "The page is gone.", '{"tags":["a"]}', '{"analysis":"x"}', '{"analysis":{"summary":"cut'])
      expect(parseAnalysisReply(reply, id), reply).toBeNull();
  });
});
