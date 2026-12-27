import { linkSync, type LinkCommand, type LinkComputer } from "@/features/cloud/linkSync";
import type { TradeReply } from "@/features/cloud/trade";

import { applyReply, changesAfter, readCursor } from "./learnDb";
import { showSynced } from "./learnStore";
import type { LearnJob, LearnJobs } from "./shared/jobKeys";

/*
 * Fork (Hari, L-565): trades Learn's changes with the connected computer over
 * the phone link, and hears about the AI work it has under way.
 */

export type LearnCommand = LinkCommand;
export type LearnComputer = LinkComputer;

export const learnLink = linkSync<TradeReply & { jobs?: unknown }>(
  { readCursor, changesAfter, applyReply, showSynced },
  "learn.sync",
);
export const { setComputer: setLearnComputer, computer: learnComputer, sync: syncLearn } = learnLink;

/** Who hears about the AI work each sync reports. */
export function onSyncedJobs(listener: (jobs: LearnJobs) => void): void {
  // After the records, so work that just ended never shows without its result.
  learnLink.onDone(({ jobs }) => listener(readJobs(jobs)));
}

/** The computer's list of AI work, with anything unreadable left out. */
export function readJobs(value: unknown): LearnJobs {
  if (typeof value !== "object" || value === null) return new Map();
  return new Map(
    Object.entries(value).flatMap(([key, job]): [string, LearnJob][] => {
      const { state, message } = (job ?? {}) as { state?: unknown; message?: unknown };
      if (state === "running") return [[key, { state }]];
      return state === "failed" ? [[key, { state, message: String(message ?? "Something went wrong.") }]] : [];
    }),
  );
}
