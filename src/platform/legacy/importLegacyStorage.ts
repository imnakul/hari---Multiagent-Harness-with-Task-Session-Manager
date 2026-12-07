/**
 * Fork (Hari, L-480): renames the localStorage keys and values that a build
 * released under the app's former name wrote. The Rust side copies the
 * WebView profile before the first window opens; this runs once in the
 * first window that loads, before any other module reads storage, so every
 * entry point imports it first.
 */
import { renameLegacyName, renameLegacyValue } from "./legacyNames";

/** Set once the storage has been checked; later loads skip the scan. */
export const LEGACY_STORAGE_MARKER = "hari:legacy-storage-imported";

/** The subset of `Storage` the import needs (a test passes a fake). */
export type LegacyStorage = Pick<
  Storage,
  "getItem" | "setItem" | "removeItem" | "key" | "length"
>;

/**
 * Moves every entry with a former name to its new key and renames the names
 * and ids inside its value. An entry already under the new key is kept.
 * Returns how many entries changed.
 */
export function importLegacyStorage(storage: LegacyStorage): number {
  if (storage.getItem(LEGACY_STORAGE_MARKER) !== null) return 0;
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key !== null) keys.push(key);
  }
  let changed = 0;
  for (const key of keys) {
    const value = storage.getItem(key);
    if (value === null) continue;
    const nextKey = renameLegacyName(key);
    const nextValue = renameLegacyValue(value);
    if (nextKey !== key) {
      if (storage.getItem(nextKey) === null) storage.setItem(nextKey, nextValue);
      storage.removeItem(key);
      changed += 1;
    } else if (nextValue !== value) {
      storage.setItem(key, nextValue);
      changed += 1;
    }
  }
  storage.setItem(LEGACY_STORAGE_MARKER, String(Date.now()));
  return changed;
}

function runOnce(): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    const changed = importLegacyStorage(window.localStorage);
    if (changed > 0) console.info(`[legacy-import] renamed ${changed} stored entries`);
  } catch (error) {
    // Storage may be unavailable (private mode, quota); the app still starts.
    console.warn("[legacy-import] storage import skipped", error);
  }
}

runOnce();
