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

/**
 * How a prompt's turn went, for the coloured prompt ticks (L-443, criteria
 * L-448): failed, changed files, ran commands, or made a plan. A turn that
 * only read, searched or answered has no mark.
 */
export type TurnMark = "error" | "edit" | "run" | "plan";

/** What one turn did, for its tick colour and the hover card's line. */
export type TurnSummary = {
  mark: TurnMark | null;
  failed: boolean;
  /** Distinct files changed (or edit calls, when a call names no file). */
  filesChanged: number;
  commands: number;
  plan: boolean;
};

const CHANGE_KINDS = new Set(["edit", "delete", "move"]);
/** Higher wins when a turn did several things. */
const MARK_RANK: Record<TurnMark, number> = { error: 4, edit: 3, plan: 2, run: 1 };

function markOf(summary: Omit<TurnSummary, "mark">): TurnMark | null {
  const found: TurnMark[] = [];
  if (summary.failed) found.push("error");
  if (summary.filesChanged > 0) found.push("edit");
  if (summary.plan) found.push("plan");
  if (summary.commands > 0) found.push("run");
  return found.sort((x, y) => MARK_RANK[y] - MARK_RANK[x])[0] ?? null;
}

/** One summary per prompt; a turn runs from its prompt to the next prompt. */
export function turnSummaries(blocks: readonly Block[]): Map<string, TurnSummary> {
  const prompts = new Set(promptBlocks([...blocks]).map((block) => block.id));
  const working = new Map<
    string,
    { failed: boolean; files: Set<string>; unnamedEdits: number; commands: number; plan: boolean }
  >();
  let current: ReturnType<typeof working.get> = undefined;
  for (const block of blocks) {
    if (prompts.has(block.id)) {
      current = { failed: false, files: new Set(), unnamedEdits: 0, commands: 0, plan: false };
      working.set(block.id, current);
      continue;
    }
    if (!current) continue;
    if (block.notice === "error") current.failed = true;
    if (block.plan) current.plan = true;
    const kind = block.role === "tool" ? block.tool?.kind : undefined;
    if (kind && CHANGE_KINDS.has(kind)) {
      const paths = [...(block.tool?.paths ?? []), block.tool?.preview?.path].filter(
        (path): path is string => !!path,
      );
      if (paths.length === 0) current.unnamedEdits += 1;
      for (const path of paths) current.files.add(path);
    } else if (kind === "execute") current.commands += 1;
  }
  const summaries = new Map<string, TurnSummary>();
  for (const [id, turn] of working) {
    const summary = {
      failed: turn.failed,
      filesChanged: turn.files.size + turn.unnamedEdits,
      commands: turn.commands,
      plan: turn.plan,
    };
    summaries.set(id, { ...summary, mark: markOf(summary) });
  }
  return summaries;
}

/** Only the prompts whose turn earned a colour. */
export function turnMarks(blocks: readonly Block[]): Map<string, TurnMark> {
  const marks = new Map<string, TurnMark>();
  for (const [id, summary] of turnSummaries(blocks)) if (summary.mark) marks.set(id, summary.mark);
  return marks;
}

const plural = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`;

/** The hover card's line, e.g. "Changed 3 files · Ran 2 commands"; null for a plain answer. */
export function turnSummaryText(summary: TurnSummary): string | null {
  const parts: string[] = [];
  if (summary.failed) parts.push("Ended with an error");
  if (summary.filesChanged > 0) parts.push(`Changed ${plural(summary.filesChanged, "file", "files")}`);
  if (summary.plan) parts.push("Made a plan");
  if (summary.commands > 0) parts.push(`Ran ${plural(summary.commands, "command", "commands")}`);
  return parts.length ? parts.join(" · ") : null;
}
