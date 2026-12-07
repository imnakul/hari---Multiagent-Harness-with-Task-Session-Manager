import Storage from "expo-sqlite/kv-store";
import { useEffect, useMemo, useSyncExternalStore } from "react";

import type { Sakha } from "./types";

// What the user last saw of each sakha, per desktop: its activity then, so a
// reply that came after reads as new. Kept on the phone, as the desktop sends
// no count of its own.
type Seen = Readonly<Record<string, string>>;

const storageKey = (desktop: string) => `hari.sakhaSeen.${desktop}`;
let loadedFor: string | undefined;
let seen: Seen = {};
const listeners = new Set<() => void>();

function load(desktop: string | undefined) {
  if (!desktop || desktop === loadedFor) return;
  loadedFor = desktop;
  try {
    seen = JSON.parse(Storage.getItemSync(storageKey(desktop)) ?? "{}") as Seen;
  } catch {
    seen = {};
  }
}

function save(next: Seen) {
  seen = next;
  if (loadedFor) void Storage.setItem(storageKey(loadedFor), JSON.stringify(next));
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** A sakha's last reply, as far as the phone can tell; null when it can't,
 *  as when the desktop sends no message for a conversation it hasn't open. */
function activity(sakha: Sakha) {
  return sakha.lastMessage || sakha.lastActiveAt
    ? `${sakha.lastActiveAt}\n${sakha.lastMessage}`
    : null;
}

/** Marks the sakha's latest as seen, as its chat shows it. */
export function markSakhaSeen(desktop: string | undefined, sakha: Sakha) {
  load(desktop);
  const now = activity(sakha);
  if (now !== null && seen[sakha.id] !== now) save({ ...seen, [sakha.id]: now });
}

/** Marks the sakha's latest as not seen, so it reads as new until opened again. */
export function markSakhaUnread(desktop: string | undefined, sakha: Sakha) {
  load(desktop);
  if (seen[sakha.id] !== "") save({ ...seen, [sakha.id]: "" });
}

/**
 * The sakhas with a reply the user hasn't seen. One seen for the first time
 * counts as seen, so a new phone doesn't open to every sakha marked; one still
 * working has nothing finished to show yet.
 */
export function useUnreadSakhas(desktop: string | undefined, sakhas: Sakha[]): Set<string> {
  load(desktop);
  const current = useSyncExternalStore(subscribe, () => seen);
  useEffect(() => {
    const fresh = sakhas.filter((sakha) => !(sakha.id in seen) && activity(sakha) !== null);
    if (fresh.length)
      save({ ...seen, ...Object.fromEntries(fresh.map((sakha) => [sakha.id, activity(sakha)!])) });
  }, [sakhas]);
  return useMemo(
    () =>
      new Set(
        sakhas
          .filter((sakha) => {
            if (sakha.status === "working") return false;
            if (sakha.unread > 0) return true;
            const now = activity(sakha);
            return now !== null && sakha.id in current && current[sakha.id] !== now;
          })
          .map((sakha) => sakha.id),
      ),
    [sakhas, current],
  );
}
