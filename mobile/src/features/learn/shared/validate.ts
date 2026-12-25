import {
  LEARN_KINDS,
  LEARN_TOPICS,
  LEARN_TRACKS,
  type LearnKind,
  type LearnRecords,
  type LearnWrite,
} from "./types";

type Fields = Record<string, unknown>;

const has = (value: Fields, type: "string" | "number", ...keys: string[]): boolean =>
  keys.every((key) => typeof value[key] === type);

const inTrack = (value: Fields): boolean =>
  LEARN_TRACKS.some((track) => track === value.track) &&
  LEARN_TOPICS.some((topic) => topic === value.topic);

function validFeedback(value: unknown): boolean {
  if (value === undefined) return true;
  if (typeof value !== "object" || value === null) return false;
  const feedback = value as Fields;
  return (
    [0, 1, 2, 3].some((score) => score === feedback.score) &&
    has(feedback, "string", "good", "missing", "stronger", "term", "by")
  );
}

function validExamples(value: unknown): boolean {
  return value === undefined || (Array.isArray(value) && value.every((entry) => typeof entry === "string"));
}

const VALID: Record<LearnKind, (value: Fields) => boolean> = {
  question: (value) =>
    has(value, "string", "prompt", "answer") &&
    Array.isArray(value.checklist) &&
    validExamples(value.examples) &&
    inTrack(value),
  attempt: (value) =>
    has(value, "string", "questionId", "prompt", "answer") &&
    has(value, "number", "createdAt") &&
    inTrack(value) &&
    validFeedback(value.feedback),
  card: (value) => has(value, "number", "box", "dueAt", "reviews", "lapses"),
  talk: (value) => Array.isArray(value.messages),
  saved: (value) => has(value, "string", "kind", "title", "body") && has(value, "number", "createdAt"),
  example: (value) => has(value, "string", "title", "story") && has(value, "number", "createdAt"),
  setting: (value) => has(value, "string", "text"),
};

/** Whether a value read from disk or a file can be used as this kind. */
export function isLearnRecord<K extends LearnKind>(
  kind: K,
  value: unknown,
): value is LearnRecords[K] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const fields = value as Fields;
  return typeof fields.id === "string" && fields.id.length > 0 && VALID[kind](fields);
}

/** Reads a stored record, or null when it can't be used. */
export function parseLearnRecord(record: { kind: string; json: string }): LearnWrite | null {
  const kind = LEARN_KINDS.find((candidate) => candidate === record.kind);
  if (!kind) return null;
  try {
    const value: unknown = JSON.parse(record.json);
    return isLearnRecord(kind, value) ? ({ kind, value } as LearnWrite) : null;
  } catch {
    return null;
  }
}
