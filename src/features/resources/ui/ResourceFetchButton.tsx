import { useMemo, useSyncExternalStore, type ReactNode } from "react";
import { Download } from "../../../shared/ui/icons";
import {
  fetchMissing,
  fetchProgressLabel,
  fetchQueue,
  stopFetching,
} from "../model/resourceFetch";
import { needsFetch, type Resource } from "../model/resourceModel";
import { QueueProgress } from "./QueueProgress";
import { TOOL } from "./ResourceAnalyseControls";

function subscribeOnline(listener: () => void): () => void {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}

/** Whether this computer has a network connection. */
export function useOnline(): boolean {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine);
}

/**
 * The toolbar's Fetch control (L-580): "Fetch 12" gets the page of every link
 * that has none yet, old, offline and failed ones too; while it runs it shows
 * "Fetching 3 of 12" with Stop. Hidden when nothing is missing.
 */
export function FetchButton({ resources }: { resources: readonly Resource[] }): ReactNode {
  const queue = fetchQueue.use();
  const online = useOnline();
  const missing = useMemo(() => resources.filter(needsFetch).length, [resources]);
  if (queue.total) {
    return (
      <QueueProgress
        label={fetchProgressLabel(queue, online)}
        stopLabel="Stop fetching"
        onStop={stopFetching}
      />
    );
  }
  if (!missing) return null;
  const what = missing === 1 ? "1 link whose page isn’t saved yet" : `${missing} links whose pages aren’t saved yet`;
  return (
    <button
      type="button"
      disabled={!online}
      onClick={() => fetchMissing(resources)}
      aria-label={`Fetch ${what}`}
      title={online ? `Fetch ${what}` : "You’re offline"}
      className={TOOL}
    >
      <Download aria-hidden className="size-3.5" strokeWidth={1.7} />
      <span className="hidden md:inline">Fetch</span>
      <span className="tabular-nums text-content/45">{missing}</span>
    </button>
  );
}
