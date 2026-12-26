/** Learn (fork, L-565): practise design, product and technical words. */
export const LEARN_TRACKS = ["design", "product", "terminology"] as const;
export type LearnTrack = (typeof LEARN_TRACKS)[number];

export const TRACK_LABEL: Record<LearnTrack, string> = {
  design: "Design",
  product: "Product",
  terminology: "Terminology",
};

export const LEARN_TOPICS = [
  "motion",
  "design",
  "product",
  "frontend",
  "backend",
  "architecture",
  "ai",
] as const;
export type LearnTopic = (typeof LEARN_TOPICS)[number];

export const TOPIC_LABEL: Record<LearnTopic, string> = {
  motion: "Motion",
  design: "Design",
  product: "Product",
  frontend: "Frontend",
  backend: "Backend",
  architecture: "Architecture",
  ai: "AI",
};

export type LearnMode = "interactive" | "read";

export type LearnSource = { label: string; url: string };

export type LearnQuestion = {
  id: string;
  track: LearnTrack;
  topic: LearnTopic;
  prompt: string;
  /** The model answer, in Markdown. */
  answer: string;
  /** What a full answer covers. Hidden until the answer is shown. */
  checklist: string[];
  /** Short, concrete examples in Markdown, shown under the model answer. */
  examples?: readonly string[];
  /** Terminology: "What you'd say | The term | What to ask for". */
  term?: { say: string; term: string; ask: string };
  source?: LearnSource;
  /** The one-line rule and picture an AI made for its own term (L-570). Read it with `termCard`. */
  card?: { rule?: unknown; picture?: unknown };
  origin: "starter" | "generated";
  createdAt?: number;
};

export type LearnScore = 0 | 1 | 2 | 3;

export type LearnFeedback = {
  score: LearnScore;
  good: string;
  missing: string;
  stronger: string;
  /** One term worth remembering, with its plain meaning. */
  term: string;
  /** Who marked it, e.g. "Codex · gpt-5.6". */
  by: string;
  at: number;
};

export type LearnAttempt = {
  id: string;
  questionId: string;
  /** Kept with the answer, so history reads right after a question changes. */
  prompt: string;
  track: LearnTrack;
  topic: LearnTopic;
  answer: string;
  createdAt: number;
  feedback?: LearnFeedback;
};

export type LearnCard = {
  id: string;
  /** Position in the review steps; 0 is "not yet". */
  box: number;
  dueAt: number;
  reviews: number;
  lapses: number;
  reviewedAt: number;
  /** When it was marked as read. Terminology leaves these out unless asked. */
  readAt?: number;
};

export type LearnMessage = { role: "you" | "teacher"; text: string; at: number };

/** The discussion under one question; its id is the question's id. */
export type LearnTalk = {
  id: string;
  prompt: string;
  messages: LearnMessage[];
  updatedAt: number;
};

export type LearnSavedKind = "question" | "term" | "feedback" | "reply";

export type LearnSaved = {
  id: string;
  kind: LearnSavedKind;
  title: string;
  body: string;
  questionId?: string;
  createdAt: number;
};

export type LearnExample = {
  id: string;
  title: string;
  story: string;
  createdAt: number;
};

export type LearnSetting = { id: string; text: string };
export const PROFILE_SETTING = "profile";
export const MAKE_MORE_SETTING = "makeMore";

export type LearnRecords = {
  question: LearnQuestion;
  attempt: LearnAttempt;
  card: LearnCard;
  talk: LearnTalk;
  saved: LearnSaved;
  example: LearnExample;
  setting: LearnSetting;
};
export type LearnKind = keyof LearnRecords;
export const LEARN_KINDS: readonly LearnKind[] = [
  "question",
  "attempt",
  "card",
  "talk",
  "saved",
  "example",
  "setting",
];

export type LearnTables = { [K in LearnKind]: ReadonlyMap<string, LearnRecords[K]> };

/** One record to write, with its kind and value kept in step. */
export type LearnWrite = {
  [K in LearnKind]: { kind: K; value: LearnRecords[K] };
}[LearnKind];
