/**
 * Fork (L-478): which items of a visual Checklist the user ticked, kept on this
 * computer so the ticks survive reloads. Keyed by the checklist's own text, so
 * the same list redrawn (streaming, scrolling back) finds its ticks again.
 * Local only: nothing here is sent to the agent.
 */

const CHECKS_KEY = "monocode.visualChecks";
/** Oldest lists are let go past this many, so the store can't grow forever. */
const MAX_LISTS = 300;

/** A short, stable key for a checklist (FNV-1a over its title and items). */
export function checklistKey(title: string | undefined, items: readonly string[]): string {
  let hash = 0x811c9dc5;
  for (const char of [title ?? "", ...items].join("\u0000")) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${hash.toString(36)}.${items.length}`;
}

function readAll(): Record<string, number[]> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(CHECKS_KEY) ?? "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const result: Record<string, number[]> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (!Array.isArray(value)) continue;
      result[key] = value.filter((index): index is number => Number.isInteger(index) && index >= 0);
    }
    return result;
  } catch {
    // A damaged store reads as nothing ticked; the next tick writes a clean one.
    return {};
  }
}

/** The ticked item indexes of one checklist. */
export function readChecks(key: string): number[] {
  return readAll()[key] ?? [];
}

/** Saves one checklist's ticks; an empty list forgets it. Newest lists are kept. */
export function writeChecks(key: string, ticked: readonly number[]): void {
  const all = readAll();
  delete all[key];
  if (ticked.length) all[key] = [...new Set(ticked)].sort((a, b) => a - b);
  const keys = Object.keys(all);
  for (const old of keys.slice(0, Math.max(0, keys.length - MAX_LISTS))) delete all[old];
  try {
    localStorage.setItem(CHECKS_KEY, JSON.stringify(all));
  } catch {
    // Storage full or blocked: the ticks still show until the chat reloads.
  }
}
