import { useSyncExternalStore } from "react";

/**
 * The AI analysis queue (fork, L-534), in memory in the window that runs it.
 * Items wait here; the runner (`src/app/hooks/useResourceAnalysis.ts`) takes
 * one at a time into a hidden session. Results live in each item's
 * `item.json` (`ResourceItem.analysis`); only queued and running are here.
 */

export type AnalysisQueueState = {
  /** Ids waiting, in order. */
  queue: readonly string[];
  /** The item being analysed now. */
  currentId: string | null;
  /** Finished in this batch (done or failed). */
  finished: number;
  /** Items in this batch: finished + current + queued. */
  total: number;
  failed: number;
};

const EMPTY: AnalysisQueueState = {
  queue: [],
  currentId: null,
  finished: 0,
  total: 0,
  failed: 0,
};

let state = EMPTY;
const listeners = new Set<() => void>();
const stopListeners = new Set<() => void>();

/** The run in progress: its hidden session and who it is stamped as. */
export type AnalysisRun = {
  itemId: string;
  sessionId: string;
  provider: string;
  model?: string;
  startedAt: number;
};

let run: AnalysisRun | null = null;

function emit(next: AnalysisQueueState): void {
  state = next;
  for (const listener of listeners) listener();
}

export function getAnalysisQueue(): AnalysisQueueState {
  return state;
}

export function subscribeAnalysisQueue(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAnalysisQueue(): AnalysisQueueState {
  return useSyncExternalStore(subscribeAnalysisQueue, getAnalysisQueue);
}

export function analysisStatusOf(
  id: string,
  current: AnalysisQueueState = state,
): "running" | "queued" | null {
  if (current.currentId === id) return "running";
  return current.queue.includes(id) ? "queued" : null;
}

/** Adds items to the end of the queue; ones already in it are skipped. */
export function enqueueAnalysis(ids: readonly string[]): number {
  const known = new Set([...state.queue, state.currentId]);
  const fresh = [...new Set(ids)].filter((id) => !known.has(id));
  if (!fresh.length) return 0;
  const idle = state.currentId === null && state.queue.length === 0;
  emit({
    ...(idle ? EMPTY : state),
    queue: [...state.queue, ...fresh],
    total: (idle ? 0 : state.total) + fresh.length,
  });
  return fresh.length;
}

/** The runner takes the next item; null when the queue is empty. */
export function takeNextAnalysis(): string | null {
  if (state.currentId) return null;
  const [next, ...rest] = state.queue;
  if (!next) return null;
  emit({ ...state, queue: rest, currentId: next });
  return next;
}

/** The runner is done with `id` (finished, failed or stopped). */
export function finishAnalysis(id: string, outcome: "done" | "failed" | "stopped"): void {
  if (state.currentId !== id) return;
  const stopped = outcome === "stopped";
  const next: AnalysisQueueState = {
    ...state,
    currentId: null,
    finished: state.finished + (stopped ? 0 : 1),
    failed: state.failed + (outcome === "failed" ? 1 : 0),
  };
  // The batch ends when nothing is left; the counter starts over next time.
  emit(next.queue.length === 0 ? EMPTY : next);
}

/** Empties the queue and asks the runner to stop the item in progress. */
export function stopAnalysis(): void {
  emit({ ...state, queue: [], total: state.finished + (state.currentId ? 1 : 0) });
  for (const listener of stopListeners) listener();
}

export function onAnalysisStop(listener: () => void): () => void {
  stopListeners.add(listener);
  return () => stopListeners.delete(listener);
}

/** Removes one waiting item (it was deleted). */
export function dropFromAnalysis(id: string): void {
  if (!state.queue.includes(id)) return;
  emit({
    ...state,
    queue: state.queue.filter((queued) => queued !== id),
    total: Math.max(0, state.total - 1),
  });
}

export function setAnalysisRun(next: AnalysisRun | null): void {
  run = next;
}

export function currentAnalysisRun(): AnalysisRun | null {
  return run;
}

/** The item a hidden analysis session may touch, or null for other chats. */
export function analysisItemOf(sessionId: string): string | null {
  return run && run.sessionId === sessionId ? run.itemId : null;
}

/** "Analysing 3 of 29" (1-based position of the item in progress). */
export function analysisProgressLabel(current: AnalysisQueueState): string {
  if (!current.total) return "";
  const position = Math.min(current.total, current.finished + 1);
  return `Analysing ${position} of ${current.total}`;
}

/** Test seam: back to empty. */
export function resetAnalysisQueue(): void {
  run = null;
  emit(EMPTY);
}
