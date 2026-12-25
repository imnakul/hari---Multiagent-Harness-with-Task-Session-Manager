/** How far apart a card taller than the page can come to rest, so it reads like free scrolling. */
const READ_STEP = 24;

/**
 * Fork (Hari, L-570): where the Terminology feed comes to rest: at each card's
 * top, and all the way down a card that is taller than the page.
 * `before` is the height of what sits above the first card.
 */
export function feedStops(before: number, heights: readonly number[], page: number): number[] {
  const stops = [0];
  let top = before;
  for (const height of heights) {
    if (top > 0) stops.push(Math.round(top));
    const end = Math.round(top + height - page);
    for (let at = top + READ_STEP; at < end; at += READ_STEP) stops.push(Math.round(at));
    if (end > top) stops.push(end);
    top += height;
  }
  return stops.filter((stop, index) => stop !== stops[index - 1]);
}
