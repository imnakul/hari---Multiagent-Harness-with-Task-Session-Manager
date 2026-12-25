import type { LearnTrack } from "./types";

/** AI work for Learn, by what it is for. The phone reads the same names. */
export type LearnJob = { state: "running" } | { state: "failed"; message: string };
export type LearnJobs = ReadonlyMap<string, LearnJob>;

export const feedbackJob = (attemptId: string): string => `feedback:${attemptId}`;
export const talkJob = (questionId: string): string => `talk:${questionId}`;
export const makeMoreJob = (track: LearnTrack): string => `more:${track}`;

export function isRunning(all: LearnJobs, key: string): boolean {
  return all.get(key)?.state === "running";
}

export const MAKE_MORE_COUNT = 8;

/** Used until the person writes their own. */
export const DEFAULT_MAKE_MORE = `Make questions that a strong product and design engineer gets asked at work or in an interview.

- Start from a real situation, in plain words. Never ask for a dictionary definition.
- Each question tests one idea that is useful this month.
- Mix the levels: some easy wins, most a small stretch.
- The answer explains why, names the correct term, and shows how to say it.
- The checklist has 3 to 5 short points a full answer covers.
- Prefer the weak topics listed below.
- Don't use the names of real clients, companies or people.`;
