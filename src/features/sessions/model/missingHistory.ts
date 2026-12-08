import type { Block } from "./session";

/**
 * Fork (L-484): the provider no longer has this chat's history file, so it
 * cannot be resumed. Claude Code deletes chats it has not opened in a while
 * (its cleanupPeriodDays setting, 30 days by default).
 */
export function isMissingHistoryError(text: string): boolean {
  return /^Session \S+ was not found in this local provider account\b/.test(
    text.replace(/^Error:\s*/, "").trim(),
  );
}

/** The last error in this turn says the provider lost the chat's history. */
export function turnLostHistory(turn: readonly Block[]): boolean {
  for (let index = turn.length - 1; index >= 0; index -= 1) {
    const block = turn[index];
    if (block.role !== "system" || block.notice !== "error") continue;
    return isMissingHistoryError(block.text);
  }
  return false;
}
