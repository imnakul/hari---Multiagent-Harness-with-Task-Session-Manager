/**
 * Fork (L-573, L-574): what our own code reads from an agent's reply, with no
 * AI and no extra tokens: numbered questions with lettered options (so an
 * option can be clicked), the picks written in the message box ("1A 2B"), and
 * the few short labels that get a colour.
 *
 * The phone keeps an identical copy in
 * `mobile/src/features/sessions/shared/replyChoices.ts`; change both together
 * (a test compares them). No imports, so it runs in both apps.
 */

export type ReplyOption = {
  /** "A", "B"… */
  letter: string;
  text: string;
  recommended: boolean;
};

/** A question from the reply with lettered options. */
export type ReplyQuestion = {
  kind: "question";
  /** "1", "2"… as numbered in the reply; "" for a question with no number. */
  number: string;
  text: string;
  options: ReplyOption[];
};

const QUESTIONS_MAX = 6;
const OPTION_CHARS = 140;

const QUESTION_LINE = /^\s{0,3}(?:#{1,6}\s+)?(?:\*\*)?(\d{1,2})[.)]\s+(.+?)\s*$/;
export const OPTION_LINE = /^\s*(?:[-*•]\s+)?(?:\*\*)?\(?([A-F])[.)]\)?\s+(.+?)\s*$/;

export function cleanMarkdown(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|__|`/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** A line that asks for a choice, even with no number in front of it. */
function asksForChoice(line: string): boolean {
  const text = cleanMarkdown(line).replace(/^#{1,6}\s+/, "");
  return /\?\s*$/.test(text) || leadingLabel(text)?.tone === "decision" || labelTone(text) === "decision";
}

/**
 * Numbered questions followed by lettered options, as the discuss format and
 * most agents write them:
 *
 *     1. Where should suggestions show?
 *        - **A. Above the composer** — recommended
 *        - B. Inside the composer
 *
 * One question with no number counts too, when its line asks for a choice.
 */
export function replyQuestions(reply: string): ReplyQuestion[] {
  const questions: ReplyQuestion[] = [];
  let current: ReplyQuestion | null = null;
  let previous = "";
  let fence = "";
  let headed = false;
  const close = (): void => {
    const open = current;
    current = null;
    if (!open || open.options.length < 2) return;
    // The same number twice would make "1A" mean two things: the first keeps it.
    if (questions.some((question) => question.number === open.number)) return;
    questions.push(open);
  };
  for (const line of reply.split(/\r?\n/)) {
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (mark && (!fence || line.trim().startsWith(fence))) {
      fence = fence ? "" : mark;
      continue;
    }
    if (fence) continue;
    const option = OPTION_LINE.exec(line);
    if (option) {
      const letter = option[1]!;
      if (!current && letter === "A" && asksForChoice(previous))
        current = {
          kind: "question",
          number: "",
          text: clip(cleanMarkdown(previous).replace(/^#{1,6}\s+/, ""), OPTION_CHARS),
          options: [],
        };
      if (current) {
        if (letter !== String.fromCharCode(65 + current.options.length)) continue;
        const raw = option[2]!;
        current.options.push({
          letter,
          text: clip(
            cleanMarkdown(raw.replace(/\s*[—–-]+\s*recommended\b.*$/i, "")),
            OPTION_CHARS,
          ),
          recommended: /\brecommended\b/i.test(raw),
        });
        continue;
      }
    }
    const question = QUESTION_LINE.exec(line);
    if (question) {
      close();
      current = {
        kind: "question",
        number: question[1]!,
        text: clip(cleanMarkdown(question[2]!), OPTION_CHARS),
        options: [],
      };
      headed = line.includes("?") || /^\s*(?:#|\*\*)/.test(line);
      previous = line;
      continue;
    }
    if (!line.trim()) continue;
    // The option's own wrapped text keeps the question open. A plain list step
    // ("2. Fix it") ends at the next paragraph; a question or heading does not.
    if (
      current &&
      !/^\s/.test(line) &&
      (current.options.length > 0 || !headed || asksForChoice(line))
    )
      close();
    previous = line;
  }
  close();
  return questions.slice(0, QUESTIONS_MAX);
}

function textKey(text: string): string {
  return cleanMarkdown(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .slice(0, 30);
}

function sameStart(a: string, b: string): boolean {
  const left = textKey(a);
  const right = textKey(b);
  return !!left && !!right && (left.startsWith(right) || right.startsWith(left));
}

/**
 * Which question a drawn list of options belongs to. The list's own number
 * settles it; without one the options' words must fit a single question.
 */
export function questionForOptions(
  questions: readonly ReplyQuestion[],
  options: readonly string[],
  number?: string,
): ReplyQuestion | null {
  const fits = questions.filter(
    (question) =>
      question.options.length === options.length &&
      question.options.every((option, index) => sameStart(option.text, options[index]!)),
  );
  const numbered = number ? fits.filter((question) => question.number === number) : [];
  if (numbered.length === 1) return numbered[0]!;
  return fits.length === 1 ? fits[0]! : null;
}

/* ---- Picks in the message box -------------------------------------------- */

/** What one pick is called in the message: "1A", or "Option A" with no number. */
export function pickToken(number: string, letter: string): string {
  return number ? `${number}${letter}` : `Option ${letter}`;
}

const TOKEN = String.raw`(?:\d{1,2}[A-F]|Option [A-F])`;
const LEADING_PICKS = new RegExp(String.raw`^\s*(${TOKEN}(?:[ ,]+${TOKEN})*)(?=[\s,;.]|$)`);

/** The picks a message starts with, and the rest of what was typed. */
export function splitPicks(text: string): { picks: string[]; rest: string } {
  const lead = LEADING_PICKS.exec(text);
  if (!lead) return { picks: [], rest: text };
  return {
    picks: lead[1]!.match(new RegExp(TOKEN, "g")) ?? [],
    rest: text.slice(lead[0].length).replace(/^[,;.]?(?:[ \t]*\r?\n|[ \t]+|$)/, ""),
  };
}

const questionOfToken = (token: string): string => /^\d+/.exec(token)?.[0] ?? "";

/** A message that starts with these picks; the typed text keeps its own line. */
export function joinPicks(picks: readonly string[], rest: string): string {
  if (!picks.length) return rest;
  const line = [...picks]
    .sort((a, b) => Number(questionOfToken(a) || 0) - Number(questionOfToken(b) || 0))
    .join(" ");
  // The space lets you go on typing right after the picks.
  return rest.trim() ? `${line}\n${rest}` : `${line} `;
}

/**
 * Clicks an option: adds it, swaps it for the question's other option, or takes
 * it back when it was already picked. Typed text stays as it is.
 */
export function togglePick(text: string, number: string, letter: string): string {
  const { picks, rest } = splitPicks(text);
  const token = pickToken(number, letter);
  const others = picks.filter((pick) => questionOfToken(pick) !== number);
  return joinPicks(picks.includes(token) ? others : [...others, token], rest);
}

/* ---- Coloured labels ------------------------------------------------------ */

export type LabelTone = "decision" | "recommended" | "research" | "practice" | "take";

const COUNT = String.raw`(?:(?:a|one|two|three|four|five|\d{1,2})\s+)?(?:quick\s+)?`;
const LABELS: readonly [LabelTone, string][] = [
  [
    "decision",
    String.raw`${COUNT}(?:decisions?|questions?|choices?|calls?)\s+(?:for|from)\s+you|your\s+(?:calls?|decisions?|choices?|picks?)|(?:needs|waiting\s+(?:on|for))\s+your\s+(?:calls?|decisions?|answers?|picks?)|(?:decisions?|answers?)\s+needed(?:\s+from\s+you)?`,
  ],
  ["recommended", String.raw`recommended|my\s+pick`],
  ["research", "research"],
  ["practice", String.raw`common\s+practice`],
  ["take", String.raw`my\s+take`],
];
const WHOLE = LABELS.map(([tone, words]) => [tone, new RegExp(`^(?:${words})$`, "i")] as const);
const LEADING = LABELS.map(
  ([tone, words]) => [tone, new RegExp(String.raw`^\s*((?:${words}))\s*:(?=\s|$)`, "i")] as const,
);

/** The label without the punctuation that ends it: "My take:" → "My take". */
export function labelText(text: string): string {
  return text.trim().replace(/^\(\s*|\s*[):.]+$/g, "").trim();
}

/** The colour of a short bold, italic or heading text that is only a label. */
export function labelTone(text: string): LabelTone | null {
  if (text.length > 48) return null;
  const label = labelText(text);
  return WHOLE.find(([, pattern]) => pattern.test(label))?.[0] ?? null;
}

/** Labels a reason starts with: such a line is about the question, not one option. */
export function isReason(tone: LabelTone | null | undefined): boolean {
  return tone === "research" || tone === "practice" || tone === "take";
}

/** A label written plainly at the start of a line: "My take: go with A". */
export function leadingLabel(
  text: string,
): { tone: LabelTone; label: string; rest: string } | null {
  for (const [tone, pattern] of LEADING) {
    const match = pattern.exec(text);
    if (match) return { tone, label: match[1]!, rest: text.slice(match[0].length) };
  }
  return null;
}

const RECOMMENDED_NOTE = /\s*(?:\(\s*(recommended)\s*\)|\s[—–-]+\s*(recommended)\b(?!\s+[a-z]))\s*(?=[.:,;]|$|\s)/i;

/** "Mix (recommended): …" and "Mix — recommended" → the text around the tag. */
export function recommendedNote(
  text: string,
): { before: string; label: string; after: string } | null {
  const match = RECOMMENDED_NOTE.exec(text);
  if (!match) return null;
  return {
    before: text.slice(0, match.index),
    label: match[1] ?? match[2]!,
    after: text.slice(match.index + match[0].length),
  };
}
