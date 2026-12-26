import { describe, expect, it } from "vitest";
import { STARTER_QUESTIONS } from "./bank";
import { inFeed, PICTURED_TERMS, termCard } from "./cards";
import { canAsk, dragScene, dragState, parsePicture, picturePanels, pictureSteps } from "./cards/pictures";
import { springAt, type Scene, type Shape } from "./cards/scene";
import { isScreenRow, rowsHeight } from "./cards/screens";
import { cornerGap, greyContrast } from "./cards/valuePictures";
import { parseQuestionsReply } from "./replies";
import { FACT_TERMS, termFacts } from "./cards/facts";
import { markCard, readCount, seenCard, termFeed, withNewTerms } from "./termFeed";
import { reviewCard } from "./schedule";
import type { LearnCard, LearnQuestion } from "./types";

const terms = STARTER_QUESTIONS.filter((question) => question.track === "terminology");
const pictured = terms.filter(inFeed);
const seenAt = (id: string, reviewedAt: number): [string, LearnCard] => [
  id,
  { id, box: 0, dueAt: 0, reviews: 1, lapses: 0, reviewedAt },
];

/** Roughly how wide text is drawn, to catch labels that run off the picture. */
function overflow(scene: Scene): string[] {
  const all: Shape[] = [...scene.shapes, ...scene.movers.flatMap((mover) => mover.shapes)];
  return all.flatMap((shape) => {
    if (shape.kind !== "text") return [];
    const width = shape.text.length * shape.size * (shape.bold ? 0.56 : 0.52);
    const left = shape.anchor === "middle" ? shape.x - width / 2 : shape.anchor === "end" ? shape.x - width : shape.x;
    return left < -2 || left + width > scene.width + 2 || shape.y > scene.height ? [shape.text] : [];
  });
}

describe("picture cards", () => {
  it("has about sixty, each for a term in the bank", () => {
    expect(PICTURED_TERMS.filter((id) => !terms.some((question) => question.id === id))).toEqual([]);
    expect(pictured.length).toBeGreaterThanOrEqual(60);
  });

  it.each(pictured.map((question) => [question.id, question] as const))("%s draws without spilling", (_, question) => {
    const { picture, rule, drag } = termCard(question);
    expect(rule.length).toBeGreaterThan(10);
    expect(rule.length).toBeLessThan(100);
    if (!picture) throw new Error("no picture");
    if (picture.kind === "screens") expect(picture.panels.flatMap((panel) => panel.rows).filter((row) => !isScreenRow(row))).toEqual([]);
    if (picture.kind === "states") expect(picture.steps.flatMap((step) => step.rows).filter((row) => !isScreenRow(row))).toEqual([]);
    const steps = Math.max(1, pictureSteps(picture).length);
    const scenes = Array.from({ length: steps }, (_step, step) => picturePanels(picture, step)).flat();
    if (scenes.length === 2 && steps === 1) expect(scenes.every((panel) => panel.label)).toBe(true);
    expect(scenes.flatMap((panel) => overflow(panel.scene))).toEqual([]);
    expect(JSON.stringify(scenes)).not.toMatch(/NaN|null/);
    if (drag && picture.kind === "value") {
      expect(dragState(drag, picture.values[0])).not.toBe("done");
      expect(dragState(drag, picture.values[1])).toBe("done");
      for (const value of [drag.min, picture.values[0], drag.max]) {
        const scene = dragScene(picture, value);
        expect(JSON.stringify(scene)).not.toMatch(/NaN|null/);
        expect(value === drag.max ? [] : overflow(scene)).toEqual([]);
      }
      if (drag.min < drag.right[0]) expect(drag.under).not.toBe("");
      if (drag.max > drag.right[1]) expect(drag.over).not.toBe("");
    }
  });

  it("has about ten you can drag, and enough to ask about", () => {
    expect(pictured.filter((question) => termCard(question).drag)).toHaveLength(10);
    expect(pictured.filter((question) => canAsk(termCard(question).picture)).length).toBeGreaterThan(25);
  });

  it("draws numbers that are true", () => {
    expect(cornerGap(16)).toBeCloseTo(24, 5);
    expect(Math.round(cornerGap(40))).toBe(34);
    expect(greyContrast(53)).toBeLessThan(4.5);
    expect(greyContrast(54)).toBeGreaterThanOrEqual(4.5);
    expect(springAt(3, 180, 24)).toBeCloseTo(1, 3);
    expect(springAt(3, 180, 60)).toBeCloseTo(1, 2);
  });
});

describe("facts", () => {
  it("belong to terms in the bank", () => {
    expect(FACT_TERMS.filter((id) => !terms.some((question) => question.id === id))).toEqual([]);
  });

  it.each(pictured.map((question) => [question.id, question] as const))("%s says where it comes from", (_, question) => {
    expect(question.source?.url ?? "").toMatch(/^https:\/\//);
    for (const fact of termFacts(question.id)) {
      if (fact.kind !== "practice") expect(fact.source?.url).toMatch(/^https:\/\//);
      expect(fact.text.length).toBeLessThan(180);
    }
  });
});

describe("the feed", () => {
  it("puts unseen cards first, then the ones seen longest ago", () => {
    const [a, b, ...fresh] = pictured.slice(0, 6);
    const feed = termFeed([a, b, ...fresh], new Map([seenAt(a.id, 200), seenAt(b.id, 100)]), { seed: 1 });
    expect(feed.map((item) => item.key).slice(-3)).toEqual([b.id, a.id, "end"]);
    expect(new Set(feed.slice(0, 4).map((item) => item.key))).toEqual(new Set(fresh.map((question) => question.id)));
  });

  it("asks about an earlier card after every ten", () => {
    const feed = termFeed(pictured, new Map(), { seed: 2 });
    const asked = feed.flatMap((item, index) => (item.kind === "which" ? [{ item, index }] : []));
    expect(asked[0].index).toBe(10);
    expect(asked.length).toBeGreaterThanOrEqual(5);
    for (const { item, index } of asked) {
      expect(feed.slice(index - 10, index).some((earlier) => earlier.key === item.question.id)).toBe(true);
    }
    expect(new Set(feed.map((item) => item.key)).size).toBe(feed.length);
  });

  it("starts at the term that was opened, even one without a picture", () => {
    const plain = terms.find((question) => !inFeed(question))!;
    const feed = termFeed(terms, new Map([seenAt(plain.id, 5)]), { first: plain.id });
    expect(feed[0].key).toBe(plain.id);
    expect(feed.filter((item) => item.kind === "term")).toHaveLength(pictured.length + 1);
  });

  it("leaves out cards marked as read, unless asked for or opened", () => {
    const [a, b, c] = pictured;
    const seen = new Map([[a.id, markCard(undefined, a.id, 100, true)]]);
    const keys = (options: Parameters<typeof termFeed>[2]): string[] =>
      termFeed([a, b, c], seen, { seed: 1, ...options }).map((item) => item.key);
    expect(new Set(keys({}))).toEqual(new Set([b.id, c.id, "end"]));
    expect(keys({ first: a.id })).not.toContain(a.id);
    expect(keys({ includeRead: true }).slice(-2)).toEqual([a.id, "end"]);
    expect(keys({ first: a.id, opened: true })[0]).toBe(a.id);
    expect(readCount([a, b, c], seen)).toEqual({ read: 1, total: 3 });
    expect(termFeed([a], seen).map((item) => item.key)).toEqual(["end"]);
  });

  it("puts a new term after the card being read, never after the end", () => {
    const [a, b] = pictured;
    const made = { ...b, id: "g1", origin: "generated" as const };
    const feed = termFeed([a], new Map(), {});
    expect(withNewTerms(feed, [a, made], a.id).map((item) => item.key)).toEqual([a.id, "g1", "end"]);
    expect(withNewTerms(feed, [a, made], "end").map((item) => item.key)).toEqual([a.id, "g1", "end"]);
  });

  it("keeps the read mark through later looks and reviews, until it is taken away", () => {
    const read = markCard(undefined, "x", 50, true);
    expect(read.readAt).toBe(50);
    expect(seenCard(read, "x", 60).readAt).toBe(50);
    expect(reviewCard(read, "x", true, 70).readAt).toBe(50);
    expect("readAt" in markCard(read, "x", 80, false)).toBe(false);
  });

  it("keeps a flashcard's schedule when its card is seen", () => {
    const known: LearnCard = { id: "x", box: 3, dueAt: 900, reviews: 4, lapses: 1, reviewedAt: 1 };
    expect(seenCard(known, "x", 50)).toEqual({ ...known, reviews: 5, reviewedAt: 50 });
    expect(seenCard(undefined, "x", 50)).toEqual({ id: "x", box: 0, dueAt: 50, reviews: 1, lapses: 0, reviewedAt: 50 });
  });
});

describe("pictures made by an AI", () => {
  const reply = (picture: unknown): LearnQuestion => {
    const raw = JSON.stringify({
      questions: [{ topic: "design", prompt: "P?", answer: "A.", say: "s", term: "t", ask: "a", checklist: [], rule: "One line.", picture }],
    });
    return parseQuestionsReply(raw, { track: "terminology", existing: [], now: 1, newId: () => "g1" })![0];
  };

  it("keeps one that can be drawn", () => {
    const picture = { kind: "flow", nodes: ["App", "Server"], steps: [{ from: 0, to: 1, text: "Ask" }] };
    expect(termCard(reply(picture))).toEqual({ rule: "One line.", picture });
    expect(inFeed(reply(picture))).toBe(true);
  });

  it.each([
    ["an unknown kind", { kind: "video" }],
    ["a step to a box that isn't there", { kind: "flow", nodes: ["A", "B"], steps: [{ from: 0, to: 4, text: "x" }] }],
    ["a part it can't draw", { kind: "screens", panels: [{ label: "a", rows: ["constructor:x"] }] }],
    ["no numbers", { kind: "bars", bars: [{ label: "a", value: "4" }, { label: "b", value: 1 }] }],
    ["a screen that is too tall", { kind: "screens", panels: [{ label: "a", rows: ["list*8", "list*8"] }] }],
  ])("becomes a text card with %s", (_, picture) => {
    expect(parsePicture(picture)).toBeNull();
    expect(termCard(reply(picture))).toEqual({ rule: "One line." });
  });

  it("measures rows with their gaps", () => {
    expect(rowsHeight(["button:A", "button:B"])).toBe(46);
  });
});
