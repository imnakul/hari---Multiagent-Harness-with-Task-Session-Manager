import type { LearnAttempt, LearnTalk } from "./types";

export type LearnHistoryEntry = {
  questionId: string;
  prompt: string;
  /** Newest first. */
  attempts: LearnAttempt[];
  talk?: LearnTalk;
  at: number;
};

/** One entry per question, the most recently practised first. */
export function historyEntries(
  attempts: Iterable<LearnAttempt>,
  talks: ReadonlyMap<string, LearnTalk>,
): LearnHistoryEntry[] {
  const entries = new Map<string, LearnHistoryEntry>();
  for (const attempt of attempts) {
    const entry = entries.get(attempt.questionId);
    if (entry) entry.attempts.push(attempt);
    else {
      entries.set(attempt.questionId, {
        questionId: attempt.questionId,
        prompt: attempt.prompt,
        attempts: [attempt],
        at: 0,
      });
    }
  }
  for (const talk of talks.values()) {
    const entry = entries.get(talk.id);
    if (entry) entry.talk = talk;
    else entries.set(talk.id, { questionId: talk.id, prompt: talk.prompt, attempts: [], talk, at: 0 });
  }
  for (const entry of entries.values()) {
    entry.attempts.sort((a, b) => b.createdAt - a.createdAt);
    entry.at = Math.max(entry.attempts[0]?.createdAt ?? 0, entry.talk?.updatedAt ?? 0);
  }
  return [...entries.values()].sort((a, b) => b.at - a.at);
}
