import { useEffect } from "react";

import { useCloudSync, spaceState } from "@/features/cloud/cloudSync";
import { useLinkSync } from "@/features/cloud/useLinkSync";
import { useConnection } from "@/features/connection/ConnectionProvider";

import { resourceLink, retryPreviews, tidyResourceFiles } from "./resourceFiles";
import { onResourceWrite, useResources } from "./resourceStore";

/** Out of the way of the app's start. */
const TIDY_AFTER_MS = 15_000;

/**
 * Fork (Hari, L-579): keeps Resources the same on the phone and the connected
 * computer, for a phone without online sync. Mounted after LinkStreamSync.
 */
export function ResourcesSync(): null {
  const { connected, catalog } = useConnection();
  const ready = connected && catalog.resources === true;
  useLinkSync(resourceLink, { ready, signal: "resources.changed", onWrite: onResourceWrite });

  const cloud = useCloudSync();
  const { syncedAt } = spaceState(cloud, "resources");
  useEffect(retryPreviews, [ready, cloud.on, syncedAt]);

  const { length } = useResources().items;
  useEffect(() => {
    const timer = setTimeout(tidyResourceFiles, TIDY_AFTER_MS);
    return () => clearTimeout(timer);
  }, [length]);
  return null;
}
