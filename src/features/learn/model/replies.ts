import { parsePicture } from "./cards/pictures";
import { extractJsonObject } from "../../../shared/lib/jsonText";
import {
  LEARN_TOPICS,
  type LearnQuestion,
  type LearnScore,
  type LearnTopic,
  type LearnTrack,
} from "./types";

type JsonRecord = Record<string, unknown>;

export type FeedbackResult = {
  id: string;
  score: LearnScore;
  good: string;
  missing: string;
  stronger: string;
  term: string;
};

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown, max = 6_000): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** The first JSON object in a reply that holds a list under `key`. */
function listUnder(raw: string, key: string): unknown[] | null {
  let from = raw.indexOf("{");
  while (from >= 0) {
    const json = extractJsonObject(raw.slice(from));
    if (json) {
      try {
        const parsed: unknown = JSON.parse(json);
        if (isRecord(parsed) && Array.isArray(parsed[key])) return parsed[key];
      } catch {
        // Prose can hold a brace; keep looking for the real object.
      }
    }
    from = raw.indexOf("{", from + 1);
  }
  return null;
}

/** Trimmed, non-empty strings from a list a model wrote. */
function textList(value: unknown, maxItems: number, maxLength: number): string[] {
  return Array.isArray(value)
    ? value.map((entry) => text(entry, maxLength)).filter(Boolean).slice(0, maxItems)
    : [];
}

function scoreOf(value: unknown): LearnScore | null {
  const score = typeof value === "string" ? Number(value) : value;
  return score === 0 || score === 1 || score === 2 || score === 3 ? score : null;
}

/** Feedback by answer id. Null when nothing usable came back. */
export function parseFeedbackReply(raw: string, ids: readonly string[]): FeedbackResult[] | null {
  const list = listUnder(raw, "results");
  if (!list) return null;
  const wanted = new Set(ids);
  const results: FeedbackResult[] = [];
  for (const item of list) {
    if (!isRecord(item)) continue;
    // One answer was sent: a reply that forgot its id can only be about that one.
    const id = ids.length === 1 && !item.id ? ids[0] : text(item.id, 200);
    const score = scoreOf(item.score);
    const stronger = text(item.stronger);
    if (!wanted.has(id) || score === null || !stronger) continue;
    wanted.delete(id);
    results.push({
      id,
      score,
      good: text(item.good),
      missing: text(item.missing),
      stronger,
      term: text(item.term),
    });
  }
  return results.length ? results : null;
}

export function normalizePrompt(prompt: string): string {
  return prompt.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function topicOf(value: unknown, track: LearnTrack): LearnTopic {
  const topic = text(value, 40).toLowerCase();
  const known = LEARN_TOPICS.find((candidate) => candidate === topic);
  if (known) return known;
  return track === "product" ? "product" : "design";
}

/** The rule and picture for a new term. A picture that can't be drawn is left out. */
function cardFrom(item: Record<string, unknown>): Pick<LearnQuestion, "card"> {
  const rule = text(item.rule, 140);
  const picture = parsePicture(item.picture);
  return rule ? { card: { rule, ...(picture ? { picture } : {}) } } : {};
}

/** New questions from a reply, without repeats of `existing`. */
export function parseQuestionsReply(
  raw: string,
  input: { track: LearnTrack; existing: readonly string[]; now: number; newId: () => string },
): LearnQuestion[] | null {
  const list = listUnder(raw, "questions");
  if (!list) return null;
  const seen = new Set(input.existing.map(normalizePrompt));
  const questions: LearnQuestion[] = [];
  for (const item of list.slice(0, 20)) {
    if (!isRecord(item)) continue;
    const prompt = text(item.prompt, 1_000);
    const answer = text(item.answer);
    const key = normalizePrompt(prompt);
    if (!prompt || !answer || seen.has(key)) continue;
    seen.add(key);
    const term = {
      say: text(item.say, 400),
      term: text(item.term, 120),
      ask: text(item.ask, 400),
    };
    const examples = textList(item.examples, 3, 600);
    questions.push({
      id: input.newId(),
      track: input.track,
      topic: topicOf(item.topic, input.track),
      prompt,
      answer,
      checklist: textList(item.checklist, 6, 300),
      ...(examples.length ? { examples } : {}),
      ...(term.say && term.term && term.ask ? { term, ...cardFrom(item) } : {}),
      origin: "generated",
      createdAt: input.now,
    });
  }
  return questions.length ? questions : null;
}

/** A discussion reply. Rules files on the computer can add a mode label; drop it. */
export function parseTalkReply(raw: string): string | null {
  const reply = raw
    .trim()
    .replace(/^[*_]*\((?:ask|do|suggest|discuss)\)[*_]*\s*/i, "")
    .trim();
  return reply || null;
}
