// The new-Sakha sheet is a route of its own, presented over the list or the
// drawer, so the Sakha it made comes back to them through here to be opened.
const listeners = new Set<(sakhaId: string) => void>();

/** Hands the Sakha just made to whichever screen opens it. */
export function sakhaCreated(sakhaId: string) {
  listeners.forEach((listener) => listener(sakhaId));
}

/** Calls `listener` with each Sakha made; returns the unsubscribe. */
export function onSakhaCreated(listener: (sakhaId: string) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
