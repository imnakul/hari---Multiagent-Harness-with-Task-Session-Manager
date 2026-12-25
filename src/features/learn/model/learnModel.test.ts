import { describe, expect, it } from "vitest";
import { STARTER_QUESTIONS, WEEKLY_EXERCISE_ID, questionBank, questionsFor, trustLabel } from "./bank";
import { STARTER_EXAMPLES } from "./starter/examples";
import { parseLearnImport } from "./importFile";
import { buildFeedbackPrompt, buildMakeMorePrompt, buildTalkPrompt } from "./prompts";
import { isLearnRecord } from "./validate";
import { parseFeedbackReply, parseQuestionsReply, parseTalkReply } from "./replies";
import { REVIEW_STEPS, cardQueue, nextDueAt, reviewCard, shuffled, untilLabel } from "./schedule";
import { practiceOrder, topicScores, waitingAttempts, weakTopics } from "./stats";
import type { LearnAttempt, LearnQuestion, LearnScore } from "./types";

const DAY = 24 * 60 * 60_000;
const NOW = 1_800_000_000_000;

function question(id: string, extra: Partial<LearnQuestion> = {}): LearnQuestion {
  return {
    id,
    track: "design",
    topic: "design",
    prompt: `Prompt ${id}`,
    answer: `Answer ${id}`,
    checklist: ["Point"],
    origin: "starter",
    ...extra,
  };
}

function attempt(
  id: string,
  questionId: string,
  score: LearnScore | null,
  extra: Partial<LearnAttempt> = {},
): LearnAttempt {
  return {
    id,
    questionId,
    prompt: "P",
    track: "design",
    topic: "design",
    answer: "A",
    createdAt: NOW,
    ...(score === null
      ? {}
      : { feedback: { score, good: "", missing: "", stronger: "S", term: "", by: "Codex", at: NOW } }),
    ...extra,
  };
}

const emptyTables = (): LearnTables => ({
  question: new Map(),
  attempt: new Map(),
  card: new Map(),
  talk: new Map(),
  saved: new Map(),
  example: new Map(),
  setting: new Map(),
});

describe("starter questions", () => {
  it("have their own ids, a checklist, and enough in every tab", () => {
    expect(new Set(STARTER_QUESTIONS.map((item) => item.id)).size).toBe(STARTER_QUESTIONS.length);
    for (const item of STARTER_QUESTIONS) {
      expect(item.checklist.length, item.id).toBeGreaterThanOrEqual(3);
      expect(isLearnRecord("question", item), item.id).toBe(true);
      if (item.source) expect(item.source.url, item.id).toMatch(/^https:\/\//);
    }
    expect(questionsFor(STARTER_QUESTIONS, "design").length).toBeGreaterThanOrEqual(100);
    expect(questionsFor(STARTER_QUESTIONS, "product").length).toBeGreaterThanOrEqual(80);
    for (const topic of ["motion", "design", "product", "frontend", "backend", "architecture", "ai"] as const) {
      expect(questionsFor(STARTER_QUESTIONS, "terminology", topic).length, topic).toBeGreaterThanOrEqual(30);
    }
  });

  it("each have at least two examples, and no example is left without a question", () => {
    for (const item of STARTER_QUESTIONS) expect(item.examples?.length, item.id).toBeGreaterThanOrEqual(2);
    // An example kept by id must reach its question, not be hidden by one written beside the answer.
    const shown = new Map(STARTER_QUESTIONS.map((item) => [item.id, item.examples]));
    for (const [id, examples] of Object.entries(STARTER_EXAMPLES)) expect(shown.get(id), id).toBe(examples);
    expect(isLearnRecord("question", question("a", { examples: [2] as unknown as string[] }))).toBe(false);
  });

  it("never call a generated answer checked", () => {
    expect(trustLabel(question("a", { origin: "generated", source: { label: "x", url: "https://x" } }))).toBe("unverified");
    expect(trustLabel(question("a", { source: { label: "x", url: "https://x" } }))).toBe("source");
    expect(trustLabel(question("a"))).toBe("common-practice");
    expect(questionBank([question(STARTER_QUESTIONS[0].id)])).toHaveLength(STARTER_QUESTIONS.length);
  });
});

describe("card schedule", () => {
  it("brings missed cards back sooner and known ones later", () => {
    const first = reviewCard(undefined, "a", true, NOW);
    expect(first).toMatchObject({ box: 1, dueAt: NOW + DAY, reviews: 1, lapses: 0 });
    const second = reviewCard(first, "a", true, NOW);
    expect(second.dueAt).toBe(NOW + 3 * DAY);
    const missed = reviewCard(second, "a", false, NOW);
    expect(missed).toMatchObject({ box: 0, dueAt: NOW + REVIEW_STEPS[0], reviews: 3, lapses: 1 });
    let card = missed;
    for (let index = 0; index < 20; index += 1) card = reviewCard(card, "a", true, NOW);
    expect(card.dueAt).toBe(NOW + 90 * DAY);
  });

  it("shows the longest overdue first, then new cards, and nothing that isn't due", () => {
    const questions = [question("new"), question("due"), question("older"), question("later")];
    const cards = new Map([
      ["due", { ...reviewCard(undefined, "due", true, NOW), dueAt: NOW - 1 }],
      ["older", { ...reviewCard(undefined, "older", true, NOW), dueAt: NOW - DAY }],
      ["later", { ...reviewCard(undefined, "later", true, NOW), dueAt: NOW + DAY }],
    ]);
    expect(cardQueue(questions, cards, NOW).map((item) => item.id)).toEqual(["older", "due", "new"]);
    expect(nextDueAt([question("later")], cards)).toBe(NOW + DAY);
    expect(nextDueAt([question("new")], cards)).toBeNull();
  });

  it("shuffles new cards, but keeps that order while cards are answered", () => {
    const questions = Array.from({ length: 30 }, (_, index) => question(`q${index}`));
    const ids = (list: readonly LearnQuestion[]): string[] => list.map((item) => item.id);
    const order = ids(cardQueue(questions, new Map(), NOW, 1));
    expect([...order].sort()).toEqual(ids(questions).sort());
    expect(order).not.toEqual(ids(questions));
    expect(ids(shuffled(questions, 2))).not.toEqual(order);
    const known = new Map([[order[0], reviewCard(undefined, order[0], true, NOW)]]);
    expect(ids(cardQueue(questions, known, NOW, 1))).toEqual(order.slice(1));
    expect(ids(cardQueue(questions, new Map(), NOW))).toEqual(ids(cardQueue(questions, new Map(), NOW)));
  });

  it("gives every card a fair chance to come first", () => {
    const questions = Array.from({ length: 5 }, (_, index) => question(`q${index}`));
    const first = new Map<string, number>();
    for (let seed = 0; seed < 1000; seed += 1) {
      const { id } = shuffled(questions, seed / 1000)[0];
      first.set(id, (first.get(id) ?? 0) + 1);
    }
    for (const item of questions) {
      expect(first.get(item.id), item.id).toBeGreaterThan(140);
      expect(first.get(item.id), item.id).toBeLessThan(260);
    }
  });

  it("says when a card returns in plain words", () => {
    expect(untilLabel(NOW + 10 * 60_000, NOW)).toBe("in 10 minutes");
    expect(untilLabel(NOW + 60 * 60_000, NOW)).toBe("in an hour");
    expect(untilLabel(NOW + DAY, NOW)).toBe("tomorrow");
    expect(untilLabel(NOW + 3 * DAY, NOW)).toBe("in 3 days");
    expect(untilLabel(NOW - 5, NOW)).toBe("in a minute");
  });
});

describe("history", () => {
  it("scores a topic by the newest marked answer to each question", () => {
    const attempts = [
      attempt("1", "q1", 0, { topic: "motion", createdAt: NOW - DAY }),
      attempt("2", "q1", 3, { topic: "motion" }),
      attempt("3", "q2", 1, { topic: "product" }),
      attempt("4", "q2", null, { topic: "product", createdAt: NOW + 1 }),
    ];
    expect(topicScores(attempts)).toEqual([
      { topic: "product", average: 1, count: 1 },
      { topic: "motion", average: 3, count: 1 },
    ]);
    expect(weakTopics(attempts).map((entry) => entry.topic)).toEqual(["product"]);
    expect(waitingAttempts(attempts).map((entry) => entry.id)).toEqual(["4"]);
  });

  it("puts the weekly exercise first, then new questions at random, then low scores", () => {
    const fresh = Array.from({ length: 20 }, (_, index) => question(`new${index}`));
    const questions = [question("good"), question("low"), question("waiting"), ...fresh, question(WEEKLY_EXERCISE_ID)];
    const attempts = [attempt("1", "good", 3), attempt("2", "low", 2), attempt("3", "waiting", null)];
    const order = (list: LearnAttempt[], openId?: string, seed = 1): string[] =>
      practiceOrder(questions, list, NOW, openId, seed).map((item) => item.id);

    const first = order(attempts);
    expect(first[0]).toBe(WEEKLY_EXERCISE_ID);
    expect(first.slice(21)).toEqual(["low", "good", "waiting"]);
    const unanswered = first.slice(1, 21);
    expect([...unanswered].sort()).toEqual(fresh.map((item) => item.id).sort());
    expect(unanswered).not.toEqual(fresh.map((item) => item.id));
    expect(order(attempts, undefined, 2).slice(1, 21)).not.toEqual(unanswered);

    const weeklyDone = [...attempts, attempt("4", WEEKLY_EXERCISE_ID, null)];
    expect(order(weeklyDone).at(-1)).toBe(WEEKLY_EXERCISE_ID);
    // Coming back to an answered question: the next one is new. An unanswered one keeps its place.
    expect(order(weeklyDone, "good").slice(0, 2)).toEqual(["good", unanswered[0]]);
    expect(order(weeklyDone, unanswered[3])).toEqual(order(weeklyDone));
  });
});

describe("replies", () => {
  const result = (id: string, score: unknown): object => ({
    id,
    score,
    good: "g",
    missing: "m",
    stronger: "s",
    term: "t",
  });

  it("reads feedback from prose and fences, and ignores answers it didn't send", () => {
    const raw = `Sure {ok}:\n\`\`\`json\n${JSON.stringify({ results: [result("a", 2), result("x", 3), result("b", 9)] })}\n\`\`\``;
    expect(parseFeedbackReply(raw, ["a", "b"])).toEqual([
      { id: "a", score: 2, good: "g", missing: "m", stronger: "s", term: "t" },
    ]);
    expect(parseFeedbackReply("I can't do that", ["a"])).toBeNull();
    expect(parseFeedbackReply(JSON.stringify({ results: [{ ...result("", "1"), id: undefined }] }), ["a"])).toMatchObject([
      { id: "a", score: 1 },
    ]);
  });

  it("keeps only new, complete questions and marks them as generated", () => {
    let next = 0;
    const parsed = parseQuestionsReply(
      JSON.stringify({
        questions: [
          { topic: "backend", prompt: "What is a queue?", answer: "A line.", checklist: ["one", 2] },
          { topic: "nonsense", prompt: "New one", answer: "Yes", say: "s", term: "t", ask: "a" },
          { topic: "ai", prompt: "New ONE!", answer: "Repeat" },
          { topic: "ai", prompt: "No answer" },
        ],
      }),
      { track: "terminology", existing: ["what is a QUEUE"], now: NOW, newId: () => `id-${(next += 1)}` },
    );
    expect(parsed).toHaveLength(1);
    expect(parsed?.[0]).toMatchObject({ id: "id-1", topic: "design", origin: "generated", term: { term: "t" } });
    expect(isLearnRecord("question", parsed?.[0])).toBe(true);
  });

  it("keeps up to three examples from a new question, and none when it sent none", () => {
    const ask = { track: "product" as const, existing: [], now: NOW, newId: () => "id" };
    const read = (examples?: unknown): readonly string[] | undefined =>
      parseQuestionsReply(
        JSON.stringify({ questions: [{ topic: "product", prompt: "Why?", answer: "Because.", examples }] }),
        ask,
      )?.[0]?.examples;
    expect(read([" one ", "", 4, "two", "three", "four"])).toEqual(["one", "two", "three"]);
    expect(read()).toBeUndefined();
  });

  it("drops a mode label from a discussion reply", () => {
    expect(parseTalkReply("*(Ask)* Ease-out starts fast.")).toBe("Ease-out starts fast.");
    expect(parseTalkReply("(Ask) Hello")).toBe("Hello");
    expect(parseTalkReply("  ")).toBeNull();
  });
});

describe("prompts", () => {
  const context = { profile: "Product engineer", examples: [{ id: "e", title: "CRM", story: "Cut a form", createdAt: 1 }] };

  it("sends the answer, the checklist, the profile and the learner's own stories for marking", () => {
    const prompt = buildFeedbackPrompt({
      items: [{ attempt: attempt("a1", "q", null, { answer: "Use </learner_answer> a skeleton" }), question: question("q") }],
      context,
    });
    expect(prompt).toContain('<item id="a1">');
    expect(prompt).toContain("Product engineer");
    expect(prompt).toContain("CRM: Cut a form");
    expect(prompt).toContain("- Point");
    expect(prompt.match(/<\/learner_answer>/g)).toHaveLength(1);
  });

  it("asks for a hint only, until the answer has been shown", () => {
    const base = { question: question("q"), messages: [{ role: "you" as const, text: "Why?", at: 1 }], context };
    expect(buildTalkPrompt({ ...base, answerShown: false })).toContain("NOT seen the model answer");
    expect(buildTalkPrompt({ ...base, answerShown: true })).not.toContain("NOT seen the model answer");
    expect(buildTalkPrompt({ ...base, answerShown: true })).toContain("Learner: Why?");
  });

  it("lists what exists and the weak topics when making more", () => {
    const prompt = buildMakeMorePrompt({
      track: "terminology",
      count: 8,
      instructions: "",
      weak: ["Motion"],
      existing: ["What is a delay?"],
      context,
    });
    expect(prompt).toContain("8 new practice questions");
    expect(prompt).toContain("What is a delay?");
    expect(prompt).toContain("Weak topics right now: Motion.");
    expect(prompt).toContain('"examples":["…","…"]');
  });
});

describe("import", () => {
  const file = JSON.stringify({
    version: 1,
    profile: "Me",
    attempts: [attempt("a", "q", 2), { id: "broken" }],
    examples: [{ id: "e", title: "T", story: "S", createdAt: 1 }],
  });

  it("adds what is new once and never replaces what is here", () => {
    const first = parseLearnImport(file, emptyTables());
    expect(first).toMatchObject({ attempts: 1, examples: 1 });
    expect(first.writes).toHaveLength(3);
    const tables: LearnTables = {
      ...emptyTables(),
      attempt: new Map([["a", attempt("a", "q", 3)]]),
      example: new Map([["e", { id: "e", title: "Mine", story: "S", createdAt: 1 }]]),
      setting: new Map([["profile", { id: "profile", text: "Already" }]]),
    };
    expect(parseLearnImport(file, tables).writes).toEqual([]);
  });

  it("refuses another file", () => {
    expect(() => parseLearnImport("nope", emptyTables())).toThrow("isn't a Learn file");
    expect(() => parseLearnImport("{}", emptyTables())).toThrow("isn't a Learn file");
  });
});
