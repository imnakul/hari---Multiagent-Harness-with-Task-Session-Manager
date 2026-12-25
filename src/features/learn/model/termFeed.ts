import { inFeed, termCard } from "./cards";
import { canAsk } from "./cards/pictures";
import { shuffled } from "./schedule";
import type { LearnCard, LearnQuestion } from "./types";

/** One stop in the Terminology feed (fork, L-570). */
export type FeedItem =
  | { kind: "term"; key: string; question: LearnQuestion }
  /** "Which one is right?", about a term from just before. */
  | { kind: "which"; key: string; question: LearnQuestion; rightFirst: boolean }
  /** From here on, cards seen before. */
  | { kind: "again"; key: string };

const ASK_EVERY = 10;

/**
 * Cards never seen first, in random order, then seen ones, longest ago first.
 * `first` goes to the top: where the learner was, or a term they opened.
 */
export function termFeed(
  questions: readonly LearnQuestion[],
  seen: ReadonlyMap<string, LearnCard>,
  options: { first?: string; seed?: number; still?: boolean } = {},
): FeedItem[] {
  const opened = questions.find((question) => question.id === options.first);
  const rest = questions.filter((question) => question !== opened && inFeed(question));
  const fresh = shuffled(
    rest.filter((question) => !seen.has(question.id)),
    options.seed,
  );
  const older = rest
    .filter((question) => seen.has(question.id))
    .sort((a, b) => (seen.get(a.id)?.reviewedAt ?? 0) - (seen.get(b.id)?.reviewedAt ?? 0));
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
  if (opened) add(opened);
  fresh.forEach(add);
  if (older.length) items.push({ kind: "again", key: "again" });
  older.forEach(add);
  return items;
}

/** Puts terms made since the feed was built right after the card being read. */
export function withNewTerms(feed: FeedItem[], questions: readonly LearnQuestion[], after: string | undefined): FeedItem[] {
  const known = new Set(feed.flatMap((item) => (item.kind === "term" ? [item.question.id] : [])));
  const fresh = questions.filter((question) => question.origin === "generated" && !known.has(question.id));
  if (!fresh.length) return feed;
  const at = feed.findIndex((item) => item.key === after) + 1;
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
  };
}
