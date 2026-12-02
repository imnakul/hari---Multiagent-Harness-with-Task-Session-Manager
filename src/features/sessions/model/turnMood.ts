import type { Block } from "./session";
import { promptBlocks } from "./promptOutline";

/**
 * Fork (L-443): what a chat is doing, for the look experiments (mood glow,
 * finish ripple). `done` and `error` are brief: the pane shows them for a
 * moment after a turn ends, then goes back to `idle`.
 */
export type TurnMood = "idle" | "working" | "done" | "error";

/** How long `done` or `error` shows after a turn ends. */
export const TURN_MOOD_SETTLE_MS = 2400;

/** True when the last turn (from its prompt on) holds an error row. */
export function lastTurnFailed(blocks: readonly Block[]): boolean {
  for (let index = blocks.length - 1; index >= 0; index -= 1) {
    const block = blocks[index];
    if (block.notice === "error") return true;
    if (block.role === "user" && !block.internal) return false;
  }
  return false;
}

/** The mood a turn that just ended leaves behind. */
export function endedMood(blocks: readonly Block[]): TurnMood {
  return lastTurnFailed(blocks) ? "error" : "done";
}

/** How a prompt's turn went, for the coloured prompt ticks. */
export type TurnMark = "error" | "edit";

/**
 * One mark per prompt whose turn failed or edited files. A turn runs from its
 * prompt to the next prompt. An error wins over an edit.
 */
export function turnMarks(blocks: readonly Block[]): Map<string, TurnMark> {
  const prompts = new Set(promptBlocks([...blocks]).map((block) => block.id));
  const marks = new Map<string, TurnMark>();
  let current: string | null = null;
  for (const block of blocks) {
    if (prompts.has(block.id)) {
      current = block.id;
      continue;
    }
    if (!current) continue;
    if (block.notice === "error") marks.set(current, "error");
    else if (block.role === "tool" && block.tool?.kind === "edit" && marks.get(current) !== "error")
      marks.set(current, "edit");
  }
  return marks;
}
