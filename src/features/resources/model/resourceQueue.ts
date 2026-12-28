import { useSyncExternalStore } from "react";

/**
 * A queue of library items that a background runner works through one at a
 * time (fork). AI analysis (L-534) and fetching pages (L-580) each have one.
 * It is in memory, in the window that runs it; results live in `item.json`.
 */

export type ItemQueueState = {
  /** Ids waiting, in order. */
  queue: readonly string[];
  /** The item being worked on now. */
  currentId: string | null;
  /** Finished in this batch (done or failed). */
  finished: number;
  /** Items in this batch: finished + current + queued. */
  total: number;
  failed: number;
};

export type ItemOutcome = "done" | "failed" | "stopped";

const EMPTY: ItemQueueState = {
  queue: [],
  currentId: null,
  finished: 0,
  total: 0,
  failed: 0,
};

export type ItemQueue = {
  get(): ItemQueueState;
  subscribe(listener: () => void): () => void;
  /** The live state, for a component. */
  use(): ItemQueueState;
  statusOf(id: string, current?: ItemQueueState): "running" | "queued" | null;
  /**
   * Adds items; ones already in it are skipped. `first` puts them ahead of
   * what waits. Returns how many were added.
   */
  enqueue(ids: readonly string[], first?: boolean): number;
  /** The runner takes the next item; null when empty or one is in progress. */
  takeNext(): string | null;
  /** The runner is done with `id`. */
  finish(id: string, outcome: ItemOutcome): void;
  /** The item in progress waits again, as the next one. */
  putBack(): void;
  /** Empties the queue and asks the runner to stop the item in progress. */
  stop(): void;
  onStop(listener: () => void): () => void;
  /** Removes one waiting item (it was deleted). */
  drop(id: string): void;
  /** Test seam: back to empty. */
  reset(): void;
};

export function createItemQueue(): ItemQueue {
  let state = EMPTY;
  const listeners = new Set<() => void>();
  const stopListeners = new Set<() => void>();

  const emit = (next: ItemQueueState): void => {
    state = next;
    for (const listener of listeners) listener();
  };
  const get = (): ItemQueueState => state;
  const subscribe = (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  return {
    get,
    subscribe,
    use: () => useSyncExternalStore(subscribe, get),
    statusOf(id, current = state) {
      if (current.currentId === id) return "running";
      return current.queue.includes(id) ? "queued" : null;
    },
    enqueue(ids, first = false) {
      const known = new Set([...state.queue, state.currentId]);
      const fresh = [...new Set(ids)].filter((id) => !known.has(id));
      if (!fresh.length) return 0;
      const idle = state.currentId === null && state.queue.length === 0;
      emit({
        ...(idle ? EMPTY : state),
        queue: first ? [...fresh, ...state.queue] : [...state.queue, ...fresh],
        total: (idle ? 0 : state.total) + fresh.length,
      });
      return fresh.length;
    },
    takeNext() {
      if (state.currentId) return null;
      const [next, ...rest] = state.queue;
      if (!next) return null;
      emit({ ...state, queue: rest, currentId: next });
      return next;
    },
    finish(id, outcome) {
      if (state.currentId !== id) return;
      const next: ItemQueueState = {
        ...state,
        currentId: null,
        finished: state.finished + (outcome === "stopped" ? 0 : 1),
        failed: state.failed + (outcome === "failed" ? 1 : 0),
      };
      // The batch ends when nothing is left; the counter starts over next time.
      emit(next.queue.length === 0 ? EMPTY : next);
    },
    putBack() {
      if (!state.currentId) return;
      emit({ ...state, queue: [state.currentId, ...state.queue], currentId: null });
    },
    stop() {
      emit({
        ...state,
        queue: [],
        total: state.currentId ? state.finished + 1 : 0,
        ...(state.currentId ? {} : { finished: 0, failed: 0 }),
      });
      for (const listener of stopListeners) listener();
    },
    onStop(listener) {
      stopListeners.add(listener);
      return () => stopListeners.delete(listener);
    },
    drop(id) {
      if (!state.queue.includes(id)) return;
      const next = {
        ...state,
        queue: state.queue.filter((queued) => queued !== id),
        total: Math.max(0, state.total - 1),
      };
      emit(next.currentId === null && next.queue.length === 0 ? EMPTY : next);
    },
    reset: () => emit(EMPTY),
  };
}

/** "3 of 29" (1-based position of the item in progress); empty when idle. */
export function queuePosition({ total, finished }: ItemQueueState): string {
  return total ? `${Math.min(total, finished + 1)} of ${total}` : "";
}
