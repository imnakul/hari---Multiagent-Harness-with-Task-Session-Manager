import { useMemo, useSyncExternalStore, type ReactNode } from "react";
import { Download } from "../../../shared/ui/icons";
import {
  countMissing,
  fetchBothLabel,
  fetchMissing,
  fetchQueue,
  stopFetching,
} from "../model/resourceFetch";
import type { Resource } from "../model/resourceModel";
import { useResourceSettings } from "../model/resourceSettings";
import { useVideoProgress, videoQueue } from "../model/resourceVideo";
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
 * that has none yet, old, offline and failed ones too, and videos once saving
 * them is on (L-581); while it runs it shows "Fetching 3 of 12" with Stop.
 * Hidden when nothing is missing.
 */
export function FetchButton({ resources }: { resources: readonly Resource[] }): ReactNode {
  const pages = fetchQueue.use();
  const videos = videoQueue.use();
  const percent = useVideoProgress()?.percent;
  const online = useOnline();
  const { save } = useResourceSettings().videos;
  // `save` decides whether videos count.
  const missing = useMemo(() => countMissing(resources), [resources, save]);
  if (pages.total || videos.total) {
    return (
      <QueueProgress
        label={fetchBothLabel(pages, videos, percent, online)}
        stopLabel="Stop fetching"
        onStop={stopFetching}
      />
    );
  }
  if (!missing) return null;
  const what = missing === 1 ? "1 link that isn’t saved in full yet" : `${missing} links that aren’t saved in full yet`;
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
