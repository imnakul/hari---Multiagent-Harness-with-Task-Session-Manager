import type { SyncRecord } from "@/features/cloud/cloudCrypto";
import { applyReply, changesAfter, readCursor } from "./learnDb";
import { showSynced } from "./learnStore";
import type { LearnJob, LearnJobs } from "./shared/jobKeys";

/*
 * Fork (Hari, L-565): trades Learn's changes with the connected computer over
 * the phone link. Safe to stop anywhere: the cursors move only once an answer
 * is saved here.
 */

export type LearnCommand = <T>(method: string, params?: object) => Promise<T>;
export type LearnComputer = { fingerprint: string; command: LearnCommand };

type Reply = { records: SyncRecord[]; rev: number; more: boolean; jobs?: unknown };

let computer: LearnComputer | null = null;
let onJobs: ((jobs: LearnJobs) => void) | null = null;
let running: Promise<void> | null = null;
let again: Promise<void> | null = null;

export function setLearnComputer(next: LearnComputer | null): void {
  computer = next;
}

export function learnComputer(): LearnComputer | null {
  return computer;
}

/** Who hears about the AI work each sync reports. */
export function onSyncedJobs(listener: (jobs: LearnJobs) => void): void {
  onJobs = listener;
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

async function run(): Promise<void> {
  for (;;) {
    const target = computer;
    if (!target) return;
    const cursor = readCursor(target.fingerprint);
    const { records, last } = changesAfter(cursor.pushed);
    const reply = await target.command<Reply>("learn.sync", { since: cursor.pulled, records });
    const { taken, pending } = applyReply(target.fingerprint, last, reply);
    showSynced(taken);
    if (reply.more || pending) continue;
    // After the records, so work that just ended never shows without its result.
    if (computer?.fingerprint === target.fingerprint) onJobs?.(readJobs(reply.jobs));
    return;
  }
}

/**
 * Syncs with the connected computer. One at a time: a call during a sync waits
 * for the one after it, which includes everything saved until now.
 */
export function syncLearn(): Promise<void> {
  if (!running) {
    running = run().finally(() => {
      running = null;
    });
    return running;
  }
  again ??= running
    .catch(() => undefined)
    .then(() => {
      again = null;
      return syncLearn();
    });
  return again;
}
