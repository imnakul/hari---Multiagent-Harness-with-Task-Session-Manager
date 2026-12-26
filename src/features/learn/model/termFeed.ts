import { inFeed, termCard } from "./cards";
import { canAsk } from "./cards/pictures";
import { shuffled } from "./schedule";
import type { LearnCard, LearnQuestion } from "./types";

/** One card in Terminology (fork, L-570, L-571). */
export type FeedItem =
  | { kind: "term"; key: string; question: LearnQuestion }
  /** "Which one is right?", about a term from just before. */
  | { kind: "which"; key: string; question: LearnQuestion; rightFirst: boolean }
  /** After the last card. The only one when nothing is left to show. */
  | { kind: "end"; key: "end" };

const ASK_EVERY = 10;

/**
 * Cards never seen first, in random order, then seen ones, longest ago first,
 * then the ones marked as read, if asked for. `first` goes to the top: where
 * the learner was, or with `opened` a term they chose, read or not.
 */
export function termFeed(
  questions: readonly LearnQuestion[],
  seen: ReadonlyMap<string, LearnCard>,
  options: { first?: string; opened?: boolean; includeRead?: boolean; seed?: number; still?: boolean } = {},
): FeedItem[] {
  const isRead = (question: LearnQuestion): boolean => seen.get(question.id)?.readAt !== undefined;
  const byAge = (a: LearnQuestion, b: LearnQuestion): number =>
    (seen.get(a.id)?.reviewedAt ?? 0) - (seen.get(b.id)?.reviewedAt ?? 0);
  const first = questions.find(
    (question) => question.id === options.first && (options.opened || options.includeRead || !isRead(question)),
  );
  const rest = questions.filter((question) => question !== first && inFeed(question));
  const items: FeedItem[] = [];
  let recent: LearnQuestion[] = [];
  let count = 0;
  const add = (question: LearnQuestion): void => {
    items.push({ kind: "term", key: question.id, question });
    recent.push(question);
    count += 1;
    if (count % ASK_EVERY !== 0) return;
    // The earliest one that can be asked: by now it takes a moment to recall.
    const asked = recent.find((candidate) => canAsk(termCard(candidate).picture, options.still));
    if (asked) {
      items.push({ kind: "which", key: `which-${asked.id}`, question: asked, rightFirst: asked.id.length % 2 === 0 });
    }
    recent = [];
  };
  if (first) add(first);
  shuffled(
    rest.filter((question) => !seen.has(question.id)),
    options.seed,
  ).forEach(add);
  rest.filter((question) => seen.has(question.id) && !isRead(question)).sort(byAge).forEach(add);
  if (options.includeRead) rest.filter(isRead).sort(byAge).forEach(add);
  items.push({ kind: "end", key: "end" });
  return items;
}

/** How many of the picture cards are marked as read. */
export function readCount(
  questions: readonly LearnQuestion[],
  seen: ReadonlyMap<string, LearnCard>,
): { read: number; total: number } {
  const cards = questions.filter(inFeed);
  return { read: cards.filter((question) => seen.get(question.id)?.readAt !== undefined).length, total: cards.length };
}

/** Puts terms made since the feed was built right after the card being read. */
export function withNewTerms(feed: FeedItem[], questions: readonly LearnQuestion[], after: string | undefined): FeedItem[] {
  const known = new Set(feed.flatMap((item) => (item.kind === "term" ? [item.question.id] : [])));
  const fresh = questions.filter((question) => question.origin === "generated" && !known.has(question.id));
  if (!fresh.length) return feed;
  // Never after the end card.
  const at = Math.min(feed.findIndex((item) => item.key === after) + 1, feed.length - 1);
  const added = fresh.map((question): FeedItem => ({ kind: "term", key: question.id, question }));
  return [...feed.slice(0, at), ...added, ...feed.slice(at)];
}

/** Notes that a card was looked at. Its flashcard schedule, if it has one, stays as it is. */
export function seenCard(card: LearnCard | undefined, id: string, now: number): LearnCard {
  return {
    id,
    box: card?.box ?? 0,
    dueAt: card?.dueAt ?? now,
    reviews: (card?.reviews ?? 0) + 1,
    lapses: card?.lapses ?? 0,
    reviewedAt: now,
    ...(card?.readAt === undefined ? {} : { readAt: card.readAt }),
  };
}

/** Marks a card as read, or takes the mark away. */
export function markCard(card: LearnCard | undefined, id: string, now: number, read: boolean): LearnCard {
  const { readAt: _before, ...rest } = card ?? seenCard(undefined, id, now);
  return read ? { ...rest, readAt: now } : rest;
}
