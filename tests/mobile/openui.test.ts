import { describe, expect, it } from "vitest";

import { parseVisual as onPhone } from "../../mobile/src/features/sessions/shared/openui";
import { visualModeContext } from "../../src/features/visual/model/visualAnswers";
import { parseVisual as onDesktop } from "../../src/features/visual/model/visualLibrary";

/** Fork (Hari, L-577): the phone's own reader draws what the desktop draws. */
const EVERY_COMPONENT = [
  "root = Stack([head, row, card, list, steps, flow, table, bars, meter, check, tabs, more, call, fields, code, facts, tree, when])",
  'head = Heading("Release \\"0.16\\"")',
  'row = Stack([Stat("Tests", "412", "+18"), Stat("Failing", 0), Badge("Beta", "warning"), Badge("Plain")], "row")',
  'card = Card([Text("Body, with (brackets) and [more]"), Text("Quiet", "muted"), Callout("Careful", "danger"), Callout("Note")], "Title")',
  'list = List(["One", "Two"])',
  'steps = List(["One", "Two"], true)',
  'flow = Flow(["Parse", "Draw"], "column")',
  'table = Table(["Agent", "Cost"], [["Research", 77], ["Triage"], ["Net", -1.5]])',
  'bars = BarChart(["A", "B"], [3, 4.5], "ms")',
  'meter = Progress("Done", 3, 8)',
  'check = Checklist(["Build", "Test"], "Today")',
  'tabs = Tabs(["One", "Two", "Three"], [Text("First"), Stack([Text("Second")])])',
  'more = Collapsible("More", [Text("Inside")])',
  'call = Endpoint("get", "/users/{id}", "Fetch a user", "Bearer")',
  'fields = Fields([["id", "string", true, "UUID"], ["name", "string", "no"], ["email", "string", "Yes"]])',
  'code = Code("{\\n  \\"a\\": 1\\n}", "json")',
  'facts = KeyValue([["Base URL", "https://api.example.com"], ["Limit"]])',
  'tree = Tree(["src/app/page.tsx", "src/app/layout.tsx", "README.md"])',
  'when = Timeline([["Mon", "Kickoff"], ["Tue"]])',
].join("\n");

const same = (code: string): void => expect(onPhone(code)).toEqual(onDesktop(code));

describe("openui on the phone", () => {
  it("draws every component as the desktop does", () => {
    const drawn = onPhone(EVERY_COMPONENT);
    expect(drawn && drawn.kind === "stack" ? drawn.children : []).toHaveLength(18);
    same(EVERY_COMPONENT);
  });

  it("draws the example the agent is given", () => {
    same(visualModeContext().split("```openui\n")[1]?.split("\n```")[0] ?? "");
  });

  it("drops what it doesn't know and keeps the rest", () => {
    same('root = Stack([x, h])\nx = Script("alert(1)")\nh = Heading("Hi")');
    same('root = Stack([missing, Heading("Hi")])');
  });

  it("reads values over several lines", () => {
    same('root = Stack([\n  Heading("Plan"),\n  List([\n    "One",\n    "Two",\n  ]),\n])');
  });

  it("draws what has been written so far", () => {
    const drawn = onPhone('root = Stack([a, b])\na = Heading("Plan")\nb = List(["One", "Tw');
    expect(drawn).toEqual({
      kind: "stack",
      direction: "column",
      children: [
        { kind: "heading", text: "Plan" },
        { kind: "list", items: ["One", "Tw"], ordered: false },
      ],
    });
    // No cut of a real block may throw or hang.
    for (let end = 0; end < EVERY_COMPONENT.length; end += 7) onPhone(EVERY_COMPONENT.slice(0, end));
  });

  it("has nothing to draw for other text, or lines that name each other", () => {
    expect(onPhone("")).toBeNull();
    expect(onPhone("not openui at all")).toBeNull();
    expect(onPhone("root = a\na = root")).toBeNull();
    const nested = onPhone("root = Stack([root, root, root])");
    expect(JSON.stringify(nested).length).toBeLessThan(200_000);
  });
});
