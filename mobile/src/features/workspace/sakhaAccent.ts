import Storage from "expo-sqlite/kv-store";
import { useSyncExternalStore } from "react";

import { ACCENTS } from "@/ui/theme";

/** An accent picked for one Sakha's chat, or "theme" for the app's own. */
export type SakhaAccent = keyof typeof ACCENTS | "theme";

// Kept on this phone, per desktop and Sakha, as reactions are.
const KEY = "hari.sakhaAccents";
let accents: Readonly<Record<string, SakhaAccent>> = load();
const listeners = new Set<() => void>();

function load() {
  try {
    return JSON.parse(Storage.getItemSync(KEY) ?? "{}") as Record<string, SakhaAccent>;
  } catch {
    return {};
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Draws this Sakha's chat in `accent`, or back in the app's own for "theme". */
export function setSakhaAccent(sakhaId: string, accent: SakhaAccent) {
  const { [sakhaId]: _, ...rest } = accents;
  accents = accent === "theme" ? rest : { ...rest, [sakhaId]: accent };
  void Storage.setItem(KEY, JSON.stringify(accents));
  listeners.forEach((listener) => listener());
}

/** The accent picked for this Sakha's chat. */
export function useSakhaAccent(sakhaId: string | undefined): SakhaAccent {
  return useSyncExternalStore(subscribe, () => (sakhaId ? accents[sakhaId] : undefined) ?? "theme");
}
