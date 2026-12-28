import { createContext, use, useCallback, useMemo, useSyncExternalStore } from "react";

import type { Turn } from "@/features/workspace/types";

import { answeredPicks, replyQuestions } from "./shared/replyChoices";

/**
 * Fork (Hari, L-577): the link between the latest reply, whose lettered options
 * can be tapped, and the message box of the same chat, as on the desktop. The
 * box's text is the only record of what is picked, so editing or clearing it
 * updates the reply too. Nothing is sent by a tap.
 */
export type ReplyPicks = {
  /** Picks the message starts with: "1A", "2B". */
  picks: readonly string[];
  toggle: (number: string, letter: string) => void;
};

const byChat = new Map<string, ReplyPicks>();
const listeners = new Set<() => void>();

function announce(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return (): void => {
    listeners.delete(listener);
  };
}

/** Called by the chat's message box; the returned function takes it back. */
export function publishReplyPicks(chat: string, picks: ReplyPicks): () => void {
  byChat.set(chat, picks);
  announce();
  return (): void => {
    if (byChat.get(chat) !== picks) return;
    byChat.delete(chat);
    announce();
  };
}

/** The chat's message box, while options can be tapped into it. */
export function useReplyPicks(chat: string | undefined): ReplyPicks | undefined {
  const read = useCallback(() => (chat ? byChat.get(chat) : undefined), [chat]);
  return useSyncExternalStore(subscribe, read, read);
}

/** The replies whose options can be tapped now: ids, one per line. */
export const LatestReplies = createContext("");

/** The reply the text on screen belongs to. */
export const ReplyId = createContext<string | undefined>(undefined);

/** Whether the reply around this is one whose options can be tapped. */
export function useIsLatestReply(): boolean {
  const id = use(ReplyId);
  const latest = use(LatestReplies);
  return !!id && latest.split("\n").includes(id);
}

const NO_PICKS: readonly string[] = [];

/** What a reply you already answered was answered with: "1A", "2B". */
export const ReplyAnswers = createContext<(id: string) => readonly string[]>(() => NO_PICKS);

/** Reads what each reply was answered with when it is drawn, once per reply. */
export function answerReader(turns: readonly Turn[]): (id: string) => readonly string[] {
  const known = new Map<string, readonly string[]>();
  return (id) => {
    const saved = known.get(id);
    if (saved) return saved;
    const items = turns.flatMap((turn) => turn.items);
    const at = items.findIndex((item) => item.type === "text" && item.id === id);
    const reply = items[at];
    const answer = items.slice(at + 1).find((item) => item.type === "user");
    const picks =
      reply?.type === "text" && answer?.type === "user"
        ? answeredPicks(replyQuestions(reply.text), answer.text)
        : NO_PICKS;
    known.set(id, picks);
    return picks;
  };
}

/** Kept while a reply is written; only another message of yours reads again. */
export function useReplyAnswers(turns: readonly Turn[]): (id: string) => readonly string[] {
  const messages = turns
    .flatMap((turn) => turn.items.flatMap((item) => (item.type === "user" ? [item.id] : [])))
    .join("\n");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => answerReader(turns), [messages]);
}

/** The finished replies after your last message; none while one is written. */
export function latestReplyIds(turns: readonly Turn[]): string {
  const ids: string[] = [];
  for (let at = turns.length - 1; at >= 0; at -= 1) {
    const items = turns[at]!.items;
    for (let index = items.length - 1; index >= 0; index -= 1) {
      const item = items[index]!;
      if (item.type === "user") return ids.join("\n");
      if (item.type !== "text") continue;
      if (item.streaming) return "";
      ids.push(item.id);
    }
  }
  return ids.join("\n");
}
