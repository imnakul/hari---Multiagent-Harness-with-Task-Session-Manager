/** Width of the chat column (Tailwind `max-w-4xl`). */
export const CHAT_COLUMN_WIDTH = 896;

/**
 * Fork (L-518): how far to move the chat column so it centres on the whole
 * window instead of its pane. 0 when the column would no longer fit inside
 * the pane (it then centres in the pane as before).
 */
export function centreShift({
  paneLeft,
  paneWidth,
  windowWidth,
  columnWidth = CHAT_COLUMN_WIDTH,
}: {
  paneLeft: number;
  paneWidth: number;
  windowWidth: number;
  columnWidth?: number;
}): number {
  if (paneWidth <= 0 || windowWidth <= 0) return 0;
  const want = windowWidth / 2 - (paneLeft + paneWidth / 2);
  const room = (paneWidth - Math.min(columnWidth, paneWidth)) / 2;
  return Math.abs(want) <= room ? Math.round(want) : 0;
}
