// Fork (Hari, L-412): the Tabs layout's directional move between tabs.
//
// The tab navigator's own animation is off on purpose. With one on, its
// screens' activity state becomes an animated value, and its freeze check
// (`activityState === STATE_INACTIVE` in expo-router's vendored
// BottomTabView) is never true, so `freezeOnBlur` does nothing and every tab
// re-renders on every workspace update. Instead the tab coming in slides in
// here, on the UI thread, and the one left freezes at once.
import type { TabName } from "./tabsMemory";

/** The tabs left to right, as the bar shows them. Fork (Hari, L-422): Sakhas
 *  left the bar for More, and opens from there. */
export const TAB_ORDER: readonly TabName[] = ["share", "computer", "sessions", "running", "more"];

/** Where a tab sits along the bar. Sakhas, opened from More, sits just past
 *  it, so it comes in from the right and a swipe right goes back to More. */
export function tabSlot(tab: TabName): number {
  return tab === "sakhas" ? TAB_ORDER.indexOf("more") + 0.5 : TAB_ORDER.indexOf(tab);
}

/**
 * The tab a swipe opens from `tab`: `step` 1 is the next one (the finger
 * moving left), -1 the one before. From Sakhas, back is More and there is no
 * next. Undefined past either end.
 */
export function neighbourTab(tab: TabName, step: 1 | -1): TabName | undefined {
  if (tab === "sakhas") return step === -1 ? "more" : undefined;
  return TAB_ORDER[TAB_ORDER.indexOf(tab) + step];
}

/** How far a swipe goes before it changes tabs, and how fast a flick must be. */
export const TAB_SWIPE_DISTANCE = 60;
export const TAB_SWIPE_VELOCITY = 500;
/** Sideways movement, in pt, before a swipe is told from a tap or a scroll. */
export const TAB_SWIPE_SLOP = 12;

/**
 * What a finished swipe does: 1 for the next tab (moved left), -1 for the
 * one before (moved right), 0 for nothing. A long enough drag, or a flick
 * past the slop, counts.
 */
export function tabSwipeStep(translationX: number, velocityX: number): 1 | -1 | 0 {
  "worklet";
  const far = Math.abs(translationX) > TAB_SWIPE_DISTANCE;
  const flick = Math.abs(translationX) > TAB_SWIPE_SLOP && Math.abs(velocityX) > TAB_SWIPE_VELOCITY;
  if (!far && !flick) return 0;
  // A flick back against the drag cancels it.
  if (flick && Math.sign(velocityX) !== Math.sign(translationX)) return 0;
  return translationX < 0 ? 1 : -1;
}

/** How far a tab travels as it comes in, in pt. */
export const TAB_SHIFT = 48;

/** How long a tab takes to come in, in ms: short, so a tap feels answered at once. */
export const TAB_ENTRANCE_MS = 240;

/**
 * Which side a tab comes in from, opening it after `previous`: 1 from the
 * right (it lies to the right on the bar), -1 from the left, 0 for no move
 * (the same tab, or none before it).
 */
export function entranceSide(tab: TabName, previous: TabName | undefined): 1 | -1 | 0 {
  if (!previous || previous === tab) return 0;
  return tabSlot(tab) > tabSlot(previous) ? 1 : -1;
}
