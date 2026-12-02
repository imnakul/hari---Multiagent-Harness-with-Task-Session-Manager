/**
 * Fork (L-438): where the user was in the Session overview's Tasks and Notes
 * tabs, per chat, for the life of the app. Closing and reopening the panel, or
 * switching tabs, puts the scroll position and the open item back.
 */
export type PlaceTab = "tasks" | "notes";

export type PanelPlace = {
  scrollTop: number;
  /** The task or note open in the editor half; null when it is closed. */
  openId: string | null;
};

const places = new Map<string, PanelPlace>();
const EMPTY: PanelPlace = { scrollTop: 0, openId: null };

function key(sessionId: string, tab: PlaceTab): string {
  return `${sessionId}:${tab}`;
}

export function panelPlace(sessionId: string, tab: PlaceTab): PanelPlace {
  return places.get(key(sessionId, tab)) ?? EMPTY;
}

export function rememberPanelPlace(
  sessionId: string,
  tab: PlaceTab,
  change: Partial<PanelPlace>,
): void {
  places.set(key(sessionId, tab), { ...panelPlace(sessionId, tab), ...change });
}

/** Drops a chat's places, for a deleted or closed chat. */
export function forgetPanelPlaces(sessionId: string): void {
  places.delete(key(sessionId, "tasks"));
  places.delete(key(sessionId, "notes"));
}
