import { applyReply, changesAfter, readCursor } from "@/features/learn/learnDb";
import { onLearnWrite, showSynced } from "@/features/learn/learnStore";
import { onResourceWrite, resourceSource } from "@/features/resources/resourceStore";

import type { SyncSource } from "./trade";

/**
 * Fork (Hari, L-578): a feature that syncs through the phone's one online
 * connection. It keeps its own records and its own place in each online copy;
 * locking, sending and retrying are the connection's.
 */
export type CloudSpace = SyncSource & {
  /** The same id as its `Space` in the computer's `src-tauri/src/cloud_sync`. */
  id: string;
  label: string;
  /**
   * Turned on by the computer: this phone sends nothing of it until something
   * is online, as it may hold records it only got over the phone link.
   */
  waitsForOthers?: boolean;
  /** Hears each change made here. */
  onWrite: (listener: () => void) => () => void;
};

/** To plug another feature in, add it here; the connection and its screen do the rest. */
export const CLOUD_SPACES: readonly CloudSpace[] = [
  { id: "learn", label: "Learn", readCursor, changesAfter, applyReply, showSynced, onWrite: onLearnWrite },
  { id: "resources", label: "Resources", ...resourceSource, waitsForOthers: true, onWrite: onResourceWrite },
];
