import { answeredPicks, replyQuestions } from "./replyChoices";
import type { Block } from "./session";

/**
 * Fork (L-573): the link between the latest reply, whose lettered options can
 * be clicked, and the message box of the same chat. The box's text is the only
 * record of what is picked, so editing or clearing it updates the reply too.
 * Older replies show what you answered, read from the message after them.
 */
export type ReplyPicks = {
  /** The assistant blocks whose options can be clicked now. */
  blockIds: ReadonlySet<string>;
  /** Picks the message starts with: "1A", "2B". */
  picks: readonly string[];
  toggle: (number: string, letter: string) => void;
  /** What a reply you already answered was answered with: "1A", "2B". */
  answered: (blockId: string) => readonly string[];
};

const bySession = new Map<string, ReplyPicks>();
const listeners = new Set<() => void>();

function announce(): void {
  for (const listener of listeners) listener();
}

export function subscribeReplyPicks(listener: () => void): () => void {
  listeners.add(listener);
  return (): void => {
    listeners.delete(listener);
  };
}

export function readReplyPicks(sessionId: string | undefined): ReplyPicks | undefined {
  return sessionId ? bySession.get(sessionId) : undefined;
}

/** Called by the chat's message box; the returned function takes it back. */
export function publishReplyPicks(sessionId: string, picks: ReplyPicks): () => void {
  bySession.set(sessionId, picks);
  announce();
  return (): void => {
    if (bySession.get(sessionId) !== picks) return;
    bySession.delete(sessionId);
    announce();
  };
}

const yourMessage = (block: Block): boolean =>
  block.role === "user" && !block.draft && !block.internal;

/** Your last message: only a new one can answer more replies. */
export function lastMessageId(blocks: readonly Block[]): string {
  for (let i = blocks.length - 1; i >= 0; i--) {
    if (yourMessage(blocks[i])) return blocks[i].id;
  }
  return "";
}

/** Reads what each reply was answered with when it is drawn, once per reply. */
export function answerReader(
  blocks: () => readonly Block[],
): (blockId: string) => readonly string[] {
  const known = new Map<string, readonly string[]>();
  return (blockId) => {
    const saved = known.get(blockId);
    if (saved) return saved;
    const all = blocks();
    const at = all.findIndex((block) => block.id === blockId);
    const reply = all[at];
    const answer = reply && all.slice(at + 1).find(yourMessage);
    if (!reply || !answer) return [];
    const picks = answeredPicks(replyQuestions(reply.text), answer.text);
    known.set(blockId, picks);
    return picks;
  };
}

/** The finished replies after your last message; none while the agent works. */
export function latestReplyIds(blocks: readonly Block[]): string[] {
  const ids: string[] = [];
  for (let index = blocks.length - 1; index >= 0; index -= 1) {
    const block = blocks[index]!;
    if (yourMessage(block)) break;
    if (block.role !== "assistant") continue;
    if (block.streaming) return [];
    if (block.text.trim()) ids.push(block.id);
  }
  return ids;
}
