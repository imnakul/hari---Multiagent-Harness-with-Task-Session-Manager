import { useEffect } from "react";

import { useConnection } from "@/features/connection/ConnectionProvider";
import { onLinkSignal, useLinkStream } from "@/features/link/linkStream";

import { setComputerOutdated, takeJobsSignal } from "./learnJobs";
import { onLearnWrite } from "./learnStore";
import { setLearnComputer, syncLearn } from "./syncLearn";

/** A run of cards or a long history on the computer comes in bursts: one sync each. */
const SETTLE_MS = 600;

/**
 * Fork (Hari, L-565): keeps Learn the same on the phone and the computer. Both
 * hold everything; they trade changes when the link comes up, when the
 * computer says something changed, and after a change here. Mounted after
 * LinkStreamSync.
 */
export function LearnSync(): null {
  const { pairing, connected, catalog, command } = useConnection();
  const fingerprint = pairing?.desktop.fingerprint ?? null;
  const live = useLinkStream().phase === "live";
  const ready = connected && catalog.learn === true;

  const outdated = connected && !catalog.learn;

  useEffect(() => setComputerOutdated(outdated), [outdated]);

  useEffect(() => {
    if (!fingerprint || !ready) return;
    setLearnComputer({ fingerprint, command });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        syncLearn().catch((reason: unknown) => console.warn("Learn: could not sync", reason));
      }, SETTLE_MS);
    };
    later();
    const stops = [
      onLinkSignal("learn.changed", later),
      onLinkSignal("learn.jobs", takeJobsSignal),
      onLearnWrite(later),
    ];
    return () => {
      clearTimeout(timer);
      for (const stop of stops) stop();
      setLearnComputer(null);
    };
    // `live`: signals missed while the stream was down are caught up on.
  }, [fingerprint, ready, live, command]);

  return null;
}
