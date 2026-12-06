import { describe, expect, it } from "vitest";
import { VISUAL_COMPONENT_SIGNATURES, visualModeContext } from "./visualAnswers";
import { parseVisual, treeFromPaths, visualLibraryPrompt } from "./visualLibrary";

describe("visual library", () => {
  it("gives the agent the same signatures the parser uses", () => {
    const prompt = visualLibraryPrompt();
    for (const signature of VISUAL_COMPONENT_SIGNATURES)
      expect(prompt).toContain(`${signature} — `);
    const listed = prompt.match(/^[A-Z][A-Za-z]*\(.*\) — /gm) ?? [];
    expect(listed).toHaveLength(VISUAL_COMPONENT_SIGNATURES.length);
  });

  it("parses the prompt's own example", () => {
    const example = visualModeContext().split("```openui\n")[1]?.split("\n```")[0] ?? "";
    expect(parseVisual(example)).toEqual({
      kind: "stack",
      direction: "column",
      children: [
        {
          kind: "stack",
          direction: "row",
          children: [
            { kind: "stat", label: "Tests", value: "412", change: "+18" },
            { kind: "stat", label: "Failing", value: "0" },
          ],
        },
        { kind: "flow", steps: ["Parse", "Validate", "Render"], direction: "row" },
      ],
    });
  });

  it("pads short table rows and keeps numbers as text", () => {
    const node = parseVisual(
      'root = Stack([t])\nt = Table(["Agent", "Cost"], [["Research", 77], ["Triage"]])',
    );
    expect(node).toEqual({
      kind: "stack",
      direction: "column",
      children: [{ kind: "table", columns: ["Agent", "Cost"], rows: [["Research", "77"], ["Triage", ""]] }],
    });
  });

  it("drops unknown components and keeps the rest", () => {
    const node = parseVisual('root = Stack([x, h])\nx = Script("alert(1)")\nh = Heading("Hi")');
    expect(node).toEqual({ kind: "stack", direction: "column", children: [{ kind: "heading", text: "Hi" }] });
  });

  it("draws what has streamed so far", () => {
    const node = parseVisual('root = Stack([a, b])\na = Heading("Plan")\nb = List(["One", "Tw');
    expect(node?.kind).toBe("stack");
    expect(node && node.kind === "stack" ? node.children[0] : null).toEqual({ kind: "heading", text: "Plan" });
  });

  it("returns null when nothing is drawable", () => {
    expect(parseVisual("")).toBeNull();
    expect(parseVisual("not openui at all")).toBeNull();
  });

  it("reads the doc and planning components", () => {
    const code = [
      "root = Stack([c, t, e, f, k, tl])",
      'c = Checklist(["Build login", "Write tests"], "My tasks")',
      't = Tabs(["One", "Two", "Three"], [Text("First"), Collapsible("More", [Code("{}", "json")])])',
      'e = Endpoint("get", "/users/{id}", "Fetch a user", "Bearer")',
      'f = Fields([["id", "string", true, "UUID"], ["name", "string", "no"], ["email", "string", "Yes"]])',
      'k = KeyValue([["Base URL", "https://api.example.com"], ["Rate limit"]])',
      'tl = Timeline([["Mon", "Kickoff"], ["Tue"]])',
    ].join("\n");
    const node = parseVisual(code);
    expect(node && node.kind === "stack" ? node.children : null).toEqual([
      { kind: "checklist", items: ["Build login", "Write tests"], title: "My tasks" },
      {
        kind: "tabs",
        tabs: [
          { label: "One", panel: { kind: "text", text: "First", muted: false } },
          {
            label: "Two",
            panel: { kind: "collapsible", title: "More", children: [{ kind: "code", code: "{}", language: "json" }] },
          },
        ],
      },
      { kind: "endpoint", method: "GET", path: "/users/{id}", summary: "Fetch a user", auth: "Bearer" },
      {
        kind: "fields",
        rows: [
          { name: "id", type: "string", required: true, note: "UUID" },
          { name: "name", type: "string", required: false, note: "" },
          { name: "email", type: "string", required: true, note: "" },
        ],
      },
      {
        kind: "keyValue",
        pairs: [
          { key: "Base URL", value: "https://api.example.com" },
          { key: "Rate limit", value: "" },
        ],
      },
      { kind: "timeline", items: [{ when: "Mon", what: "Kickoff" }] },
    ]);
  });

  it("builds a tree from slash paths, folders merged in first-seen order", () => {
    expect(treeFromPaths(["src/app/page.tsx", "src/lib/", "src/app/layout.tsx", "README.md"])).toEqual([
      {
        name: "src",
        children: [
          { name: "app", children: [{ name: "page.tsx", children: [] }, { name: "layout.tsx", children: [] }] },
          { name: "lib", children: [] },
        ],
      },
      { name: "README.md", children: [] },
    ]);
  });
});
