import Storage from "expo-sqlite/kv-store";
import { useSyncExternalStore } from "react";

import { questionBank } from "./shared/bank";
import { getLearnState } from "./learnStore";
import {
  LEARN_TOPICS,
  LEARN_TRACKS,
  type LearnMode,
  type LearnTopic,
  type LearnTrack,
} from "./shared/types";

/** Fork (Hari, L-565): where the learner is in Learn, kept over restarts. */
export type LearnView = {
  track: LearnTrack;
  mode: LearnMode;
  topics: Partial<Record<LearnTrack, LearnTopic | "all">>;
  /** The question last open, per subject and topic. */
  questions: Record<string, string>;
  /** Terminology also shows the cards marked as read. */
  includeRead: boolean;
  /** Goes up when a question is opened from another screen, so the page shows it. */
  opened: number;
  /** That question: its card shows even when it is marked as read. */
  openedId?: string;
};

const KEY = "hari.learn.view";
const listeners = new Set<() => void>();
let view: LearnView | null = null;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function read(): LearnView {
  let saved: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(Storage.getItemSync(KEY) ?? "null");
    if (isObject(parsed)) saved = parsed;
  } catch {
    // Starts at the first subject.
  }
  const topics: LearnView["topics"] = {};
  if (isObject(saved.topics)) {
    for (const track of LEARN_TRACKS) {
      topics[track] = LEARN_TOPICS.find((topic) => topic === (saved.topics as LearnView["topics"])[track]);
    }
  }
  return {
    track: LEARN_TRACKS.find((track) => track === saved.track) ?? "design",
    mode: saved.mode === "read" ? "read" : "interactive",
    topics,
    questions: isObject(saved.questions)
      ? Object.fromEntries(
          Object.entries(saved.questions).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
        )
      : {},
    includeRead: saved.includeRead === true,
    opened: 0,
  };
}

export function getLearnView(): LearnView {
  view ??= read();
  return view;
}

export function setLearnView(patch: Partial<LearnView>): void {
  view = { ...getLearnView(), ...patch };
  for (const listener of listeners) listener();
  const { track, mode, topics, questions, includeRead } = view;
  void Storage.setItem(KEY, JSON.stringify({ track, mode, topics, questions, includeRead })).catch((reason: unknown) =>
    console.warn("Learn: could not keep the place", reason),
  );
}

export function useLearnView(): LearnView {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, getLearnView);
}

export const placeKey = (track: LearnTrack, topic: LearnTopic | "all"): string => `${track}:${topic}`;

export function rememberQuestion(place: string, id: string): void {
  setLearnView({ questions: { ...getLearnView().questions, [place]: id } });
}

/** Shows a question in Interactive, or a term's card. False when it no longer exists. */
export function openQuestion(id: string): boolean {
  const bank = questionBank([...getLearnState().tables.question.values()]);
  const question = bank.find((candidate) => candidate.id === id);
  if (!question) return false;
  const { topics, questions, opened } = getLearnView();
  setLearnView({
    track: question.track,
    // Terminology has no modes: it opens at the term's card.
    ...(question.track === "terminology" ? {} : { mode: "interactive" }),
    topics: { ...topics, [question.track]: "all" },
    questions: { ...questions, [placeKey(question.track, "all")]: id },
    opened: opened + 1,
    openedId: id,
  });
  return true;
}
