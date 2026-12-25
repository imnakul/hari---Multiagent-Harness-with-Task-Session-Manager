import { useSyncExternalStore } from "react";

import { showNotice } from "@/ui/notices";

import { learnAgent } from "./learnAgent";
import { getLearnState, saveLearn } from "./learnStore";
import {
  feedbackJob,
  isRunning,
  makeMoreJob,
  talkJob,
  type LearnJob,
  type LearnJobs,
} from "./shared/jobKeys";
import { TRACK_LABEL, type LearnQuestion, type LearnTrack } from "./shared/types";
import { learnComputer, onSyncedJobs, readJobs, syncLearn } from "./syncLearn";

/*
 * Fork (Hari, L-565): AI work for Learn. The computer does it, with the
 * accounts signed in there; the phone syncs what it needs, asks, and gets the
 * result with a later sync. Answers and messages are saved here first, so a
 * failed request loses nothing.
 */

/** What the computer says it is doing. */
let remote: LearnJobs = new Map();
/** Requests on their way there, and ones that never arrived. */
let local: LearnJobs = new Map();
let shown: LearnJobs = remote;
const listeners = new Set<() => void>();

function set(next: { remote?: LearnJobs; local?: LearnJobs }): void {
  remote = next.remote ?? remote;
  local = next.local ?? local;
  shown = new Map([...remote, ...local]);
  for (const listener of listeners) listener();
}

function setLocal(keys: readonly string[], job: LearnJob | null): void {
  const next = new Map(local);
  for (const key of keys) {
    if (job) next.set(key, job);
    else next.delete(key);
  }
  set({ local: next });
}

/** Subjects this phone asked new questions for, to say when they are here. */
const asked = new Set<LearnTrack>();

onSyncedJobs((jobs) => {
  const before = remote;
  set({ remote: jobs });
  for (const track of asked) {
    const key = makeMoreJob(track);
    if (!isRunning(before, key) || isRunning(jobs, key)) continue;
    asked.delete(track);
    if (!jobs.has(key)) showNotice("New questions are ready", `In ${TRACK_LABEL[track]}`);
  }
});

export function getLearnJobs(): LearnJobs {
  return shown;
}

export function useLearnJobs(): LearnJobs {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, getLearnJobs);
}

/** The computer's `learn.jobs` signal. */
export function takeJobsSignal(payload: unknown): void {
  const next = readJobs((payload as { jobs?: unknown } | null)?.jobs);
  const ended = [...remote].some(([key, job]) => job.state === "running" && !next.has(key));
  // Finished work leaves the screen together with its result, not before it.
  if (ended && learnComputer()) syncLearn().catch(() => set({ remote: next }));
  else set({ remote: next });
}

const NOT_CONNECTED = "Connect to your computer to get a reply. What you wrote is saved on this phone.";
const OUTDATED = "Update Hari on your computer to get a reply. What you wrote is saved on this phone.";
let outdated = false;

/** Whether a computer is connected whose Hari can't answer for Learn yet. */
export function setComputerOutdated(value: boolean): void {
  outdated = value;
}

const why = (reason: unknown): string => (reason instanceof Error ? reason.message : String(reason));

async function send(keys: readonly string[], params: object): Promise<void> {
  const target = learnComputer();
  if (!target) throw new Error(outdated ? OUTDATED : NOT_CONNECTED);
  // The computer reads the answer or message from its own copy.
  await syncLearn();
  const agent = learnAgent();
  await target.command("learn.job", {
    ...params,
    keys,
    ...(agent
      ? {
          agent: {
            provider: agent.provider,
            model: agent.model,
            settings: agent.settings,
            accountId: agent.accountId,
          },
        }
      : {}),
  });
}

async function start(keys: readonly string[], params: object): Promise<void> {
  if (!keys.length) return;
  setLocal(keys, { state: "running" });
  try {
    await send(keys, params);
    // Its answer lists the work now running there, which takes over from ours.
    await syncLearn().catch(() => undefined);
    setLocal(keys, null);
  } catch (reason) {
    setLocal(keys, { state: "failed", message: why(reason) });
  }
}

export function requestFeedback(attemptIds: readonly string[]): Promise<void> {
  const ids = attemptIds.filter((id) => !isRunning(shown, feedbackJob(id)));
  return start(ids.map(feedbackJob), { action: "feedback", ids });
}

/**
 * Saves the learner's message, if there is a new one, and asks for a reply.
 * Without text it asks again about the message already there. Throws only when
 * the message couldn't be saved.
 */
export function sendTalk(input: {
  question: LearnQuestion;
  text?: string;
  attemptId?: string;
  answerShown: boolean;
}): void {
  const { question, attemptId, answerShown } = input;
  const key = talkJob(question.id);
  if (isRunning(shown, key)) return;
  const text = input.text?.trim();
  if (text) {
    const now = Date.now();
    saveLearn({
      kind: "talk",
      value: {
        id: question.id,
        prompt: question.prompt,
        messages: [
          ...(getLearnState().tables.talk.get(question.id)?.messages ?? []),
          { role: "you", text, at: now },
        ],
        updatedAt: now,
      },
    });
  }
  void start([key], { action: "talk", questionId: question.id, attemptId, answerShown });
}

export function makeMore(track: LearnTrack): Promise<void> {
  const key = makeMoreJob(track);
  if (isRunning(shown, key)) return Promise.resolve();
  asked.add(track);
  return start([key], { action: "more", track });
}

/** Stops work, or clears its failure. The screen follows at once. */
export function stopLearnJob(key: string): void {
  for (const track of asked) if (makeMoreJob(track) === key) asked.delete(track);
  const nextRemote = new Map(remote);
  const known = nextRemote.delete(key);
  const wasSending = isRunning(local, key);
  const nextLocal = new Map(local);
  nextLocal.delete(key);
  set({ remote: nextRemote, local: nextLocal });
  if (!known && !wasSending) return;
  learnComputer()
    ?.command("learn.job", { action: "stop", keys: [key] })
    .catch((reason: unknown) => console.warn("Learn: could not stop the work", reason));
}

/** Tests only. */
export function resetLearnJobs(): void {
  asked.clear();
  outdated = false;
  set({ remote: new Map(), local: new Map() });
}
