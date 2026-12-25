import { useSyncExternalStore } from "react";
import {
  askLearnAgent,
  type LearnOutcome,
} from "../../../integrations/harness/core/learnHelper";
import { questionBank } from "./bank";
import {
  feedbackJob,
  isRunning,
  MAKE_MORE_COUNT,
  makeMoreJob,
  talkJob,
  type LearnJob,
  type LearnJobs,
} from "./jobKeys";
import { getLearnState, saveLearn } from "./learnStore";
import { agentLabel, learnAccountId, type LearnAgent } from "./prefs";
import {
  buildFeedbackPrompt,
  buildMakeMorePrompt,
  buildTalkPrompt,
  type LearnContext,
} from "./prompts";
import { learnFolder } from "./records";
import { parseFeedbackReply, parseQuestionsReply, parseTalkReply } from "./replies";
import { weakTopics } from "./stats";
import {
  MAKE_MORE_SETTING,
  PROFILE_SETTING,
  TOPIC_LABEL,
  type LearnAttempt,
  type LearnMessage,
  type LearnQuestion,
  type LearnTrack,
} from "./types";

/*
 * AI work for Learn. It lives outside React, so leaving the page doesn't stop
 * a reply that is on its way.
 */

/** Answers marked in one request; more would blur the marking. */
const BATCH = 5;

let jobs: LearnJobs = new Map();
const listeners = new Set<() => void>();
const controllers = new Map<string, AbortController>();
/** Feedback requests go one at a time, to be gentle on usage limits. */
let feedbackQueue: Promise<void> = Promise.resolve();

function setJobs(keys: readonly string[], job: LearnJob | null): void {
  const next = new Map(jobs);
  for (const key of keys) {
    if (job) next.set(key, job);
    else next.delete(key);
  }
  jobs = next;
  for (const listener of listeners) listener();
}

export function subscribeLearnJobs(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getLearnJobs(): LearnJobs {
  return jobs;
}

export function useLearnJobs(): LearnJobs {
  return useSyncExternalStore(subscribeLearnJobs, getLearnJobs, getLearnJobs);
}

/** Stops at once, together with the answers sent in the same request. */
export function stopLearnJob(key: string): void {
  const controller = controllers.get(key);
  if (!controller) return;
  controller.abort();
  const keys = [...controllers].filter(([, own]) => own === controller).map(([own]) => own);
  for (const own of keys) controllers.delete(own);
  setJobs(keys, null);
}

/** Leaves a newer job under the same key alone. */
function release(keys: readonly string[], controller: AbortController): void {
  for (const key of keys) if (controllers.get(key) === controller) controllers.delete(key);
}

export function dismissLearnJob(key: string): void {
  if (!isRunning(jobs, key)) setJobs([key], null);
}

function learnContext(): LearnContext {
  const { tables } = getLearnState();
  return {
    profile: tables.setting.get(PROFILE_SETTING)?.text ?? "",
    examples: [...tables.example.values()],
  };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function ask<T>(
  agent: LearnAgent,
  prompt: string,
  parse: (raw: string) => T | null,
  describeExpected: string,
  signal: AbortSignal,
): Promise<LearnOutcome<T>> {
  try {
    return await askLearnAgent({
      target: { provider: agent.provider, model: agent.model, accountId: learnAccountId(agent) },
      cwd: await learnFolder(),
      prompt,
      modelSettings: agent.settings,
      parse,
      describeExpected,
      signal,
    });
  } catch (error) {
    return { ok: false, cancelled: false, message: messageOf(error) };
  }
}

async function markBatch(ids: readonly string[], agent: LearnAgent, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return;
  const { tables } = getLearnState();
  const bank = new Map(
    questionBank([...tables.question.values()]).map((question) => [question.id, question]),
  );
  const items = ids.flatMap((id) => {
    const attempt = tables.attempt.get(id);
    return attempt && !attempt.feedback
      ? [{ attempt, question: bank.get(attempt.questionId) }]
      : [];
  });
  const keys = ids.map(feedbackJob);
  if (!items.length) {
    setJobs(keys, null);
    return;
  }
  const outcome = await ask(
    agent,
    buildFeedbackPrompt({ items, context: learnContext() }),
    (raw) => parseFeedbackReply(raw, items.map(({ attempt }) => attempt.id)),
    'JSON in the shape {"results":[…]}',
    signal,
  );
  if (!outcome.ok) {
    if (!signal.aborted) setJobs(keys, { state: "failed", message: outcome.message });
    return;
  }
  const by = agentLabel(agent);
  const at = Date.now();
  const marked = outcome.value.flatMap(({ id, ...feedback }) => {
    // Read again: the answer may have been deleted while it was being marked.
    const attempt = getLearnState().tables.attempt.get(id);
    return attempt ? [{ ...attempt, feedback: { ...feedback, by, at } }] : [];
  });
  const done = new Set(marked.map((attempt) => attempt.id));
  try {
    if (marked.length) {
      await saveLearn(...marked.map((value) => ({ kind: "attempt" as const, value })));
    }
    setJobs(keys, null);
    const missed = items.map(({ attempt }) => attempt.id).filter((id) => !done.has(id));
    const waiting = missed.filter((id) => getLearnState().tables.attempt.has(id));
    if (waiting.length) {
      setJobs(waiting.map(feedbackJob), {
        state: "failed",
        message: "The reply skipped this answer. Try again.",
      });
    }
  } catch (error) {
    setJobs(keys, { state: "failed", message: `Couldn't save the feedback. ${messageOf(error)}` });
  }
}

/** Marks answers, a few in each request. Stopping one stops its group. */
export function requestFeedback(attemptIds: readonly string[], agent: LearnAgent): Promise<void> {
  const ids = attemptIds.filter((id) => !isRunning(jobs, feedbackJob(id)));
  if (!ids.length) return feedbackQueue;
  setJobs(ids.map(feedbackJob), { state: "running" });
  for (let start = 0; start < ids.length; start += BATCH) {
    const group = ids.slice(start, start + BATCH);
    const controller = new AbortController();
    for (const id of group) controllers.set(feedbackJob(id), controller);
    feedbackQueue = feedbackQueue
      .then(() => markBatch(group, agent, controller.signal))
      .catch((error: unknown) =>
        setJobs(group.map(feedbackJob), { state: "failed", message: messageOf(error) }),
      )
      .finally(() => release(group.map(feedbackJob), controller));
  }
  return feedbackQueue;
}

/** Runs one job under `key`, unless it is already running. */
async function runJob<T>(
  key: string,
  request: (signal: AbortSignal) => Promise<LearnOutcome<T>>,
  finish: (value: T) => Promise<void>,
): Promise<void> {
  if (isRunning(jobs, key)) return;
  const controller = new AbortController();
  controllers.set(key, controller);
  setJobs([key], { state: "running" });
  try {
    const outcome = await request(controller.signal);
    if (outcome.ok) {
      await finish(outcome.value);
      setJobs([key], null);
    } else if (!controller.signal.aborted) {
      setJobs([key], { state: "failed", message: outcome.message });
    }
  } catch (error) {
    setJobs([key], { state: "failed", message: messageOf(error) });
  } finally {
    release([key], controller);
  }
}

async function addMessages(question: LearnQuestion, ...added: LearnMessage[]): Promise<void> {
  const talk = getLearnState().tables.talk.get(question.id);
  await saveLearn({
    kind: "talk",
    value: {
      id: question.id,
      prompt: question.prompt,
      messages: [...(talk?.messages ?? []), ...added],
      updatedAt: Date.now(),
    },
  });
}

/**
 * Sends the learner's message and adds the reply under the question. Pass no
 * text to try again after a failure; the last message is already there.
 */
export function sendTalk(input: {
  question: LearnQuestion;
  text?: string;
  attempt?: LearnAttempt;
  answerShown: boolean;
  agent: LearnAgent;
}): Promise<void> {
  const { question, agent } = input;
  return runJob(
    talkJob(question.id),
    async (signal) => {
      const text = input.text?.trim();
      if (text) await addMessages(question, { role: "you", text, at: Date.now() });
      return ask(
        agent,
        buildTalkPrompt({
          question,
          attempt: input.attempt,
          answerShown: input.answerShown,
          messages: getLearnState().tables.talk.get(question.id)?.messages ?? [],
          context: learnContext(),
        }),
        parseTalkReply,
        "a short answer in plain text",
        signal,
      );
    },
    (reply) => addMessages(question, { role: "teacher", text: reply, at: Date.now() }),
  );
}

export function makeMore(track: LearnTrack, agent: LearnAgent): Promise<void> {
  const existing = (): string[] =>
    questionBank([...getLearnState().tables.question.values()])
      .filter((question) => question.track === track)
      .map((question) => question.prompt);
  return runJob(
    makeMoreJob(track),
    (signal) => {
      const { tables } = getLearnState();
      return ask(
        agent,
        buildMakeMorePrompt({
          track,
          count: MAKE_MORE_COUNT,
          instructions: tables.setting.get(MAKE_MORE_SETTING)?.text ?? "",
          weak: weakTopics([...tables.attempt.values()]).map((entry) => TOPIC_LABEL[entry.topic]),
          existing: existing(),
          context: learnContext(),
        }),
        (raw) =>
          parseQuestionsReply(raw, {
            track,
            existing: existing(),
            now: Date.now(),
            newId: () => crypto.randomUUID(),
          }),
        'JSON in the shape {"questions":[…]} with new questions',
        signal,
      );
    },
    (questions) =>
      saveLearn(...questions.map((value) => ({ kind: "question" as const, value }))),
  );
}
