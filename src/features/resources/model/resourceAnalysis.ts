import {
  createItemQueue,
  queuePosition,
  type ItemQueueState,
} from "./resourceQueue";

/**
 * The AI analysis queue (fork, L-534), in memory in the window that runs it.
 * Items wait here; the runner (`src/app/hooks/useResourceAnalysis.ts`) takes
 * one at a time into a hidden session. Results live in each item's
 * `item.json` (`ResourceItem.analysis`); only queued and running are here.
 */

export type AnalysisQueueState = ItemQueueState;

const queue = createItemQueue();

/** The run in progress: its hidden session and who it is stamped as. */
export type AnalysisRun = {
  itemId: string;
  sessionId: string;
  provider: string;
  model?: string;
  startedAt: number;
};

let run: AnalysisRun | null = null;

export const getAnalysisQueue = queue.get;
export const subscribeAnalysisQueue = queue.subscribe;
export const useAnalysisQueue = queue.use;
export const analysisStatusOf = queue.statusOf;
/** Adds items to the end of the queue; ones already in it are skipped. */
export const enqueueAnalysis = (ids: readonly string[]): number =>
  queue.enqueue(ids);
export const takeNextAnalysis = queue.takeNext;
export const finishAnalysis = queue.finish;
export const stopAnalysis = queue.stop;
export const onAnalysisStop = queue.onStop;
export const dropFromAnalysis = queue.drop;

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
  const position = queuePosition(current);
  return position ? `Analysing ${position}` : "";
}

/** Test seam: back to empty. */
export function resetAnalysisQueue(): void {
  run = null;
  queue.reset();
}
