import { useSyncExternalStore } from "react";

export type StoredChoice<T extends string> = {
  load: () => T;
  save: (value: T) => void;
  use: () => T;
};

/** One choice kept in localStorage and shared live by every window. */
export function storedChoice<T extends string>(
  key: string,
  changeEvent: string,
  values: readonly T[],
  fallback: T,
): StoredChoice<T> {
  const isValue = (value: unknown): value is T => values.includes(value as T);
  // Holds a choice only while storage failed to keep it, so the control still
  // changes for this window when localStorage is unavailable.
  let unsaved: T | null = null;

  function readStored(): T | null {
    try {
      const value = localStorage.getItem(key);
      return isValue(value) ? value : null;
    } catch {
      return null;
    }
  }

  function load(): T {
    return unsaved ?? readStored() ?? fallback;
  }

  function save(value: T): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* unavailable storage */
    }
    unsaved = readStored() === value ? null : value;
    if (typeof window === "undefined") return;
    window.dispatchEvent(new CustomEvent<T>(changeEvent, { detail: value }));
  }

  function subscribe(onStoreChange: () => void): () => void {
    if (typeof window === "undefined") return () => {};
    // Other windows write the same localStorage; `storage` reports their saves.
    const onStorage = (event: StorageEvent) => {
      if (event.key !== key && event.key !== null) return;
      unsaved = null;
      onStoreChange();
    };
    window.addEventListener(changeEvent, onStoreChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(changeEvent, onStoreChange);
      window.removeEventListener("storage", onStorage);
    };
  }

  function use(): T {
    return useSyncExternalStore(subscribe, load, load);
  }

  return { load, save, use };
}
