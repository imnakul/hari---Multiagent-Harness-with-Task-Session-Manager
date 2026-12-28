import type { SyncRecord } from "./cloudCrypto";
import type { SyncCursor } from "./recordDb";

/** What a feature's records can do, whoever they are traded with. */
export type SyncSource = {
  /** How far each side has read the other's. */
  readCursor: (place: string) => SyncCursor;
  /** Changes made here after `pushed`, oldest first, and the last one among them. */
  changesAfter: (pushed: number) => { records: SyncRecord[]; last: number };
  /** Takes an answer in and moves the cursor on, together. */
  applyReply: (
    place: string,
    sent: number,
    reply: { records: readonly SyncRecord[]; rev: number },
  ) => { taken: SyncRecord[]; pending: boolean };
  /** Puts what arrived on screen. */
  showSynced: (records: readonly SyncRecord[]) => void;
  /**
   * Reads everything before sending, so an edit made on two devices is joined
   * here before this one's goes over the other.
   */
  readsFirst?: boolean;
};

export type TradeReply = { records: readonly SyncRecord[]; rev: number; more: boolean };

/**
 * Fork (Hari, L-579): trades one feature's changes with `place` until neither
 * side has more: the paired computer over the phone link, or the online copy.
 * Safe to stop anywhere, as the cursor moves only once an answer is saved.
 * `ask` answers null when it was turned off meanwhile. With `waitsForOthers`,
 * nothing is sent to a place that never had anything of this feature.
 */
export async function tradeRecords(
  space: SyncSource,
  place: string,
  ask: (since: number | null, records: SyncRecord[]) => Promise<TradeReply | null>,
  waitsForOthers = false,
): Promise<void> {
  let reading = space.readsFirst === true;
  for (;;) {
    const { pulled, pushed } = space.readCursor(place);
    const { records, last } = reading ? { records: [], last: pushed } : space.changesAfter(pushed);
    const reply = await ask(pulled, records);
    if (!reply) return;
    if (waitsForOthers && pulled === null && !records.length && !reply.records.length && !reply.more) return;
    const { taken, pending } = space.applyReply(place, last, reply);
    space.showSynced(taken);
    if (reply.more) continue;
    if (!pending) return;
    reading = false;
  }
}

/**
 * Runs `work` one at a time: a call during a run waits for the one after it,
 * which includes everything saved until now.
 */
export function oneAtATime(work: () => Promise<void>): () => Promise<void> {
  let running: Promise<void> | null = null;
  let again: Promise<void> | null = null;
  const start = (): Promise<void> => {
    if (!running) {
      running = work().finally(() => {
        running = null;
      });
      return running;
    }
    again ??= running
      .catch(() => undefined)
      .then(() => {
        again = null;
        return start();
      });
    return again;
  };
  return start;
}
