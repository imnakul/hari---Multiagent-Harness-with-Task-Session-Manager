import { useEffect } from "react";

import { useLinkSync } from "@/features/cloud/useLinkSync";
import { useConnection } from "@/features/connection/ConnectionProvider";
import { onLinkSignal } from "@/features/link/linkStream";

import { setComputerOutdated, takeJobsSignal } from "./learnJobs";
import { onLearnWrite } from "./learnStore";
import { learnLink } from "./syncLearn";

/**
 * Fork (Hari, L-565): keeps Learn the same on the phone and the computer. Both
 * hold everything; they trade changes when the link comes up, when the
 * computer says something changed, and after a change here. Mounted after
 * LinkStreamSync.
 */
export function LearnSync(): null {
  const { connected, catalog } = useConnection();
  const ready = connected && catalog.learn === true;
  const outdated = connected && !catalog.learn;
  useEffect(() => setComputerOutdated(outdated), [outdated]);
  useEffect(() => (ready ? onLinkSignal("learn.jobs", takeJobsSignal) : undefined), [ready]);
  useLinkSync(learnLink, { ready, signal: "learn.changed", onWrite: onLearnWrite });
  return null;
}
