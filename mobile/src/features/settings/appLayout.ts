// Fork (Hari, L-412): how the phone is laid out. One stored value of three,
// so "Tabs and Sakhas only" can't both be on.
import Storage from "expo-sqlite/kv-store";
import { useSyncExternalStore } from "react";

export type AppLayout = "classic" | "tabs" | "sakhas";
export type TabBarStyle = "floating" | "fixed";

const LAYOUT_KEY = "layout.app";
/** Before the three-way choice, "Sakhas only" was a switch under this key. */
const LEGACY_SAKHA_ONLY_KEY = "layout.sakhaOnly";
const TAB_BAR_KEY = "layout.tabBar";
const RECENT_COUNT_KEY = "layout.recentCount";

/** Fork (Hari, L-427): how many sessions the Recent tab lists; 5 until chosen. */
export const RECENT_COUNTS = [3, 5, 7, 10] as const;
export type RecentCount = (typeof RECENT_COUNTS)[number];
const DEFAULT_RECENT_COUNT: RecentCount = 5;

export function resolveRecentCount(stored: string | null): RecentCount {
  const count = Number(stored);
  return RECENT_COUNTS.find((choice) => choice === count) ?? DEFAULT_RECENT_COUNT;
}

/**
 * What the stored values mean. `layout.app` wins when it is there (a value
 * that isn't one of the three reads as classic); without it, the old
 * "Sakhas only" switch carries over; with neither, classic.
 */
export function resolveLayout(app: string | null, legacySakhaOnly: string | null): AppLayout {
  if (app !== null) return app === "tabs" || app === "sakhas" ? app : "classic";
  return legacySakhaOnly === "true" ? "sakhas" : "classic";
}

export function resolveTabBarStyle(stored: string | null): TabBarStyle {
  return stored === "fixed" ? "fixed" : "floating";
}

function readStored(key: string): string | null {
  try {
    return Storage.getItemSync(key);
  } catch {
    return null;
  }
}

function createStore<T>(read: () => T, write: (next: T) => void) {
  let value: T | undefined;
  let loaded = false;
  const listeners = new Set<() => void>();
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    get: (): T => {
      if (!loaded) {
        value = read();
        loaded = true;
      }
      return value as T; // set on the line above
    },
    set: (next: T) => {
      value = next;
      loaded = true;
      write(next);
      listeners.forEach((listener) => listener());
    },
  };
}

const layoutStore = createStore<AppLayout>(
  () => resolveLayout(readStored(LAYOUT_KEY), readStored(LEGACY_SAKHA_ONLY_KEY)),
  (next) => void Storage.setItem(LAYOUT_KEY, next),
);

const tabBarStore = createStore<TabBarStyle>(
  () => resolveTabBarStyle(readStored(TAB_BAR_KEY)),
  (next) => void Storage.setItem(TAB_BAR_KEY, next),
);

const recentCountStore = createStore<RecentCount>(
  () => resolveRecentCount(readStored(RECENT_COUNT_KEY)),
  (next) => void Storage.setItem(RECENT_COUNT_KEY, String(next)),
);

export const readAppLayout = (): AppLayout => layoutStore.get();

export function useAppLayout() {
  const value = useSyncExternalStore(layoutStore.subscribe, layoutStore.get);
  return [value, layoutStore.set] as const;
}

/** Floating glass pill, or a bar across the bottom. Applies at once. */
export function useTabBarStyle() {
  const value = useSyncExternalStore(tabBarStore.subscribe, tabBarStore.get);
  return [value, tabBarStore.set] as const;
}

/** The Recent tab's length. Applies at once. */
export function useRecentCount() {
  const value = useSyncExternalStore(recentCountStore.subscribe, recentCountStore.get);
  return [value, recentCountStore.set] as const;
}

const RECENT_HIDDEN_KEY = "layout.recentHidden";

/**
 * Fork (Hari, L-479): the projects (folders) kept off the Recent tab, by id.
 * Anything that isn't a list of strings reads as none hidden.
 */
export function resolveRecentHidden(stored: string | null): string[] {
  if (!stored) return [];
  try {
    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((id): id is string => typeof id === "string" && id.length > 0))];
  } catch {
    // A damaged value hides nothing; the next change writes a clean one.
    return [];
  }
}

const recentHiddenStore = createStore<string[]>(
  () => resolveRecentHidden(readStored(RECENT_HIDDEN_KEY)),
  (next) => void Storage.setItem(RECENT_HIDDEN_KEY, JSON.stringify(next)),
);

/** Projects hidden from the Recent tab, and a toggle for one. Applies at once. */
export function useRecentHidden() {
  const value = useSyncExternalStore(recentHiddenStore.subscribe, recentHiddenStore.get);
  const setHidden = (projectId: string, hidden: boolean) => {
    const current = recentHiddenStore.get();
    const next = hidden
      ? [...new Set([...current, projectId])]
      : current.filter((id) => id !== projectId);
    if (next.length !== current.length) recentHiddenStore.set(next);
  };
  return [value, setHidden] as const;
}
