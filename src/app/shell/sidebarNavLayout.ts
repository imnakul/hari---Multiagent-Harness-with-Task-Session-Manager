import { useSyncExternalStore } from "react";

/**
 * Fork (L-470, L-471, L-472): how the sidebar lays out. The top items (Inbox,
 * Notes, Activity, …) show as a list or an icon grid and can fold into one
 * row that opens on hover; the Chats section (chats without a project) can be
 * hidden; and each section (Pinned, Groups, Projects, Chats) can be folded.
 * Kept in localStorage; anything unreadable is the default.
 */
export type SidebarNavLayout = {
  grid: boolean;
  collapsed: boolean;
  /** The Chats section. On by default. */
  chats: boolean;
  /** Ids of folded sections, e.g. "projects". */
  folded: ReadonlySet<SidebarSectionId>;
};

export type SidebarSectionId = "pinned" | "groups" | "projects" | "chats";
const SECTION_IDS: readonly SidebarSectionId[] = [
  "pinned",
  "groups",
  "projects",
  "chats",
];

const FLAG_KEYS = {
  grid: "monocode.sidebarNav.grid.v1",
  collapsed: "monocode.sidebarNav.collapsed.v1",
  chats: "monocode.sidebarChats.shown.v1",
} as const;
type Flag = keyof typeof FLAG_KEYS;
const FLAGS: readonly Flag[] = ["grid", "collapsed", "chats"];
const FOLDED_KEY = "monocode.sidebarSections.folded.v1";

const CHANGE_EVENT = "monocode:sidebar-nav-layout-change";
const DEFAULT: SidebarNavLayout = {
  grid: false,
  collapsed: false,
  chats: true,
  folded: new Set(),
};

let cache: { raw: string; value: SidebarNavLayout } | null = null;

function isSectionId(value: unknown): value is SidebarSectionId {
  return SECTION_IDS.some((id) => id === value);
}

function parseFolded(raw: string | null): Set<SidebarSectionId> {
  if (!raw) return new Set();
  try {
    const parsed: unknown = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed.filter(isSectionId) : []);
  } catch {
    return new Set();
  }
}

export function loadSidebarNavLayout(): SidebarNavLayout {
  try {
    const flags = FLAGS.map((flag) => localStorage.getItem(FLAG_KEYS[flag]));
    const folded = localStorage.getItem(FOLDED_KEY);
    const raw = JSON.stringify([flags, folded]);
    // A stable object for `useSyncExternalStore` while nothing changed.
    if (cache?.raw === raw) return cache.value;
    const value: SidebarNavLayout = { ...DEFAULT, folded: parseFolded(folded) };
    FLAGS.forEach((flag, index) => {
      const item = flags[index];
      if (item === "1" || item === "0") value[flag] = item === "1";
    });
    cache = { raw, value };
    return value;
  } catch {
    return DEFAULT;
  }
}

export function saveSidebarNavLayout(
  change: Partial<Omit<SidebarNavLayout, "folded">>,
): void {
  try {
    for (const flag of FLAGS) {
      const next = change[flag];
      if (next != null) localStorage.setItem(FLAG_KEYS[flag], next ? "1" : "0");
    }
  } catch {
    // Storage is unavailable: the choice simply doesn't stick.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Folds a sidebar section, or unfolds it if it is folded. */
export function toggleSidebarSection(id: SidebarSectionId): void {
  const folded = new Set(loadSidebarNavLayout().folded);
  if (folded.has(id)) folded.delete(id);
  else folded.add(id);
  try {
    localStorage.setItem(FOLDED_KEY, JSON.stringify([...folded]));
  } catch {
    // Storage is unavailable: the choice simply doesn't stick.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

const STORED_KEYS: ReadonlySet<string> = new Set([
  ...Object.values(FLAG_KEYS),
  FOLDED_KEY,
]);

function subscribe(listener: () => void): () => void {
  const onStorage = (event: StorageEvent): void => {
    if (event.key && STORED_KEYS.has(event.key)) listener();
  };
  window.addEventListener(CHANGE_EVENT, listener);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useSidebarNavLayout(): SidebarNavLayout {
  return useSyncExternalStore(subscribe, loadSidebarNavLayout, () => DEFAULT);
}
