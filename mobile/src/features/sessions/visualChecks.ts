import Storage from "expo-sqlite/kv-store";

/**
 * Fork (Hari, L-577): which items of a reply's checklist were ticked by hand,
 * kept on this phone so the ticks survive a restart. Keyed by the list's own
 * text, as on the desktop. Local only: nothing here is sent to the agent.
 */

const CHECKS_KEY = "hari.visualChecks";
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

let held: Map<string, number[]> | null = null;

function all(): Map<string, number[]> {
  if (held) return held;
  held = new Map();
  try {
    const parsed: unknown = JSON.parse(Storage.getItemSync(CHECKS_KEY) ?? "[]");
    if (Array.isArray(parsed))
      for (const entry of parsed) {
        if (!Array.isArray(entry) || typeof entry[0] !== "string" || !Array.isArray(entry[1])) continue;
        held.set(entry[0], entry[1].filter((index) => Number.isInteger(index) && index >= 0));
      }
  } catch {
    // A damaged store reads as nothing ticked; the next tick writes a clean one.
  }
  return held;
}

/** The items of one checklist changed by hand. */
export function readChecks(key: string): readonly number[] {
  return all().get(key) ?? [];
}

/** Saves one checklist's changes; an empty list forgets it. Newest lists are kept. */
export function writeChecks(key: string, changed: readonly number[]): void {
  const lists = all();
  lists.delete(key);
  if (changed.length) lists.set(key, [...changed]);
  for (const old of lists.keys()) {
    if (lists.size <= MAX_LISTS) break;
    lists.delete(old);
  }
  void Storage.setItem(CHECKS_KEY, JSON.stringify([...lists])).catch(() => {
    // Storage full: the ticks still show until the app restarts.
  });
}

/** For tests: reads the phone's storage again. */
export function forgetHeldChecks(): void {
  held = null;
}
