import type { Block } from "./session";

/**
 * Fork (L-573): the link between the latest reply, whose lettered options can
 * be clicked, and the message box of the same chat. The box's text is the only
 * record of what is picked, so editing or clearing it updates the reply too.
 */
export type ReplyPicks = {
  /** The assistant blocks whose options can be clicked now. */
  blockIds: ReadonlySet<string>;
  /** Picks the message starts with: "1A", "2B". */
  picks: readonly string[];
  toggle: (number: string, letter: string) => void;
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

/** The finished replies after your last message; none while the agent works. */
export function latestReplyIds(blocks: readonly Block[]): string[] {
  const ids: string[] = [];
  for (let index = blocks.length - 1; index >= 0; index -= 1) {
    const block = blocks[index]!;
    if (block.role === "user" && !block.draft && !block.internal) break;
    if (block.role !== "assistant") continue;
    if (block.streaming) return [];
    if (block.text.trim()) ids.push(block.id);
  }
  return ids;
}
