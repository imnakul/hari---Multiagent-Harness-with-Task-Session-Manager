import { WEEKLY_EXERCISE_ID } from "./bank";
import { shuffled } from "./schedule";
import type { LearnAttempt, LearnQuestion, LearnTopic, LearnTrack } from "./types";

const WEEK = 7 * 24 * 60 * 60_000;

export type TopicScore = { topic: LearnTopic; average: number; count: number };
export type TrackScore = { track: LearnTrack; average: number | null; answered: number };

function average(scores: readonly number[]): number {
  return scores.reduce((sum, score) => sum + score, 0) / scores.length;
}

/** Newest answer per question, by when it was written. */
export function latestAttempts(attempts: readonly LearnAttempt[]): Map<string, LearnAttempt> {
  const latest = new Map<string, LearnAttempt>();
  for (const attempt of attempts) {
    const known = latest.get(attempt.questionId);
    if (!known || attempt.createdAt > known.createdAt) latest.set(attempt.questionId, attempt);
  }
  return latest;
}

/** Newest marked answer per question, so an improved answer replaces the old score. */
function latestScored(attempts: readonly LearnAttempt[]): LearnAttempt[] {
  return [...latestAttempts(attempts.filter((attempt) => attempt.feedback)).values()];
}

/** Topics from weakest to strongest. */
export function topicScores(attempts: readonly LearnAttempt[]): TopicScore[] {
  const byTopic = new Map<LearnTopic, number[]>();
  for (const attempt of latestScored(attempts)) {
    const scores = byTopic.get(attempt.topic) ?? [];
    scores.push(attempt.feedback!.score);
    byTopic.set(attempt.topic, scores);
  }
  return [...byTopic]
    .map(([topic, scores]) => ({ topic, average: average(scores), count: scores.length }))
    .sort((a, b) => a.average - b.average || b.count - a.count);
}

/** Topics worth practising: the average is under 2 of 3. */
export function weakTopics(attempts: readonly LearnAttempt[]): TopicScore[] {
  return topicScores(attempts).filter((entry) => entry.average < 2);
}

export function trackScore(attempts: readonly LearnAttempt[], track: LearnTrack): TrackScore {
  const own = attempts.filter((attempt) => attempt.track === track);
  const scores = latestScored(own).map((attempt) => attempt.feedback!.score);
  return {
    track,
    average: scores.length ? average(scores) : null,
    answered: latestAttempts(own).size,
  };
}

export function waitingAttempts(attempts: readonly LearnAttempt[]): LearnAttempt[] {
  return attempts
    .filter((attempt) => !attempt.feedback)
    .sort((a, b) => a.createdAt - b.createdAt);
}

export function weeklyExerciseDue(attempts: readonly LearnAttempt[], now: number): boolean {
  return !attempts.some(
    (attempt) => attempt.questionId === WEEKLY_EXERCISE_ID && now - attempt.createdAt < WEEK,
  );
}

/**
 * Order for Interactive: the weekly exercise when it is due, then unanswered
 * questions in random order, then answered ones from the lowest score. An
 * answered question you come back to goes first, so Next is a new one.
 */
export function practiceOrder(
  questions: readonly LearnQuestion[],
  attempts: readonly LearnAttempt[],
  now: number,
  openId?: string,
  seed?: number,
): LearnQuestion[] {
  const latest = latestAttempts(attempts);
  const weeklyDue = weeklyExerciseDue(attempts, now);
  const rank = (question: LearnQuestion): [number, number] => {
    if (question.id === WEEKLY_EXERCISE_ID) return weeklyDue ? [0, 0] : [4, 0];
    const attempt = latest.get(question.id);
    if (!attempt) return [1, 0];
    if (question.id === openId) return [0, 1];
    if (attempt.feedback) return [2, attempt.feedback.score];
    return [3, 0];
  };
  return shuffled(questions, seed)
    .map((question, index) => ({ question, index, rank: rank(question) }))
    .sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.index - b.index)
    .map((entry) => entry.question);
}
