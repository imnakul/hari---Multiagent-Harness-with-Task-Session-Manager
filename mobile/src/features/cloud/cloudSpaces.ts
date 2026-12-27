import { applyReply, changesAfter, readCursor } from "@/features/learn/learnDb";
import { onLearnWrite, showSynced } from "@/features/learn/learnStore";

import type { SyncRecord } from "./cloudCrypto";

/**
 * Fork (Hari, L-578): a feature that syncs through the phone's one online
 * connection. It keeps its own records and its own place in each online copy
 * (`cursor`); locking, sending and retrying are the connection's.
 */
export type CloudSpace = {
  /** The same id as its `Space` in the computer's `src-tauri/src/cloud_sync`. */
  id: string;
  label: string;
  /** How far each side has read the other's. */
  readCursor: (cursor: string) => { pulled: number | null; pushed: number };
  /** Changes made here after `pushed`, oldest first, and the last one among them. */
  changesAfter: (pushed: number) => { records: SyncRecord[]; last: number };
  /** Takes the online copy's answer in and moves the cursor on, together. */
  applyReply: (
    cursor: string,
    sent: number,
    reply: { records: readonly SyncRecord[]; rev: number },
  ) => { taken: SyncRecord[]; pending: boolean };
  /** Puts what arrived on screen. */
  showSynced: (records: readonly SyncRecord[]) => void;
  /** Hears each change made here. */
  onWrite: (listener: () => void) => () => void;
};

/** To plug another feature in, add it here; the connection and its screen do the rest. */
export const CLOUD_SPACES: readonly CloudSpace[] = [
  { id: "learn", label: "Learn", readCursor, changesAfter, applyReply, showSynced, onWrite: onLearnWrite },
];
