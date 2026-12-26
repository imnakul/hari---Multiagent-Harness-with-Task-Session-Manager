import type { LearnCard, LearnQuestion } from "./types";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/**
 * Time until a card returns. Each "Knew it" moves one step on; "Not yet" goes
 * back to the first, so missed cards come back sooner.
 */
export const REVIEW_STEPS: readonly number[] = [
  10 * MINUTE,
  DAY,
  3 * DAY,
  7 * DAY,
  16 * DAY,
  35 * DAY,
  90 * DAY,
];

/** A new order each time the app starts; the same one until then, so nothing moves while reading. */
const RUN_SEED = Math.random();

/** Random order that stays the same for the same seed, whatever else is in the list. */
export function shuffled(
  questions: readonly LearnQuestion[],
  seed: number = RUN_SEED,
): LearnQuestion[] {
  const place = (id: string): number => {
    let hash = 2166136261;
    for (const char of `${seed}:${id}`) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
    hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
    hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
    return (hash ^ (hash >>> 16)) >>> 0;
  };
  return questions
    .map((question) => ({ question, place: place(question.id) }))
    .sort((a, b) => a.place - b.place)
    .map((entry) => entry.question);
}

export function reviewCard(
  card: LearnCard | undefined,
  id: string,
  knew: boolean,
  now: number,
): LearnCard {
  const last = REVIEW_STEPS.length - 1;
  const box = knew ? Math.min((card?.box ?? 0) + 1, last) : 0;
  return {
    id,
    box,
    dueAt: now + REVIEW_STEPS[box],
    reviews: (card?.reviews ?? 0) + 1,
    lapses: (card?.lapses ?? 0) + (knew ? 0 : 1),
    reviewedAt: now,
    ...(card?.readAt === undefined ? {} : { readAt: card.readAt }),
  };
}

/** Cards to show now: due ones first (longest overdue), then new ones in random order. */
export function cardQueue(
  questions: readonly LearnQuestion[],
  cards: ReadonlyMap<string, LearnCard>,
  now: number,
  seed?: number,
): LearnQuestion[] {
  const due: { question: LearnQuestion; dueAt: number }[] = [];
  const fresh: LearnQuestion[] = [];
  for (const question of questions) {
    const card = cards.get(question.id);
    if (!card) fresh.push(question);
    else if (card.dueAt <= now) due.push({ question, dueAt: card.dueAt });
  }
  due.sort((a, b) => a.dueAt - b.dueAt);
  return [...due.map((entry) => entry.question), ...shuffled(fresh, seed)];
}

/** When the next card comes back, once nothing is due. */
export function nextDueAt(
  questions: readonly LearnQuestion[],
  cards: ReadonlyMap<string, LearnCard>,
): number | null {
  let next: number | null = null;
  for (const question of questions) {
    const dueAt = cards.get(question.id)?.dueAt;
    if (dueAt !== undefined && (next === null || dueAt < next)) next = dueAt;
  }
  return next;
}

/** "in 10 minutes", "tomorrow", "in 3 days". */
export function untilLabel(at: number, now: number): string {
  const wait = Math.max(0, at - now);
  const minutes = Math.ceil(wait / MINUTE);
  if (minutes <= 1) return "in a minute";
  if (minutes < 60) return `in ${minutes} minutes`;
  const hours = Math.round(minutes / 60);
  if (hours < 20) return hours === 1 ? "in an hour" : `in ${hours} hours`;
  const days = Math.max(1, Math.round(wait / DAY));
  return days === 1 ? "tomorrow" : `in ${days} days`;
}
