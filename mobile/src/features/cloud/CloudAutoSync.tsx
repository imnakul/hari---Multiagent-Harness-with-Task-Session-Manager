import { useEffect } from "react";
import { AppState } from "react-native";

import { CLOUD_SPACES, type CloudSpace } from "./cloudSpaces";
import { CloudFault, getCloudSync, loadCloudSync, spaceState, syncCloudSpace, useCloudSync } from "./cloudSync";

/** Answering a run of cards is one sync, not one each. */
const SETTLE_MS = 3_000;
const FRESH_MS = 60_000;
const RETRY_MS = 5 * 60_000;

function SpaceSync({ space }: { space: CloudSpace }): null {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = (wait: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        syncCloudSpace(space).catch((reason: unknown) => {
          console.warn(`Online sync (${space.id}):`, reason);
          if (reason instanceof CloudFault && reason.kind === "later") later(RETRY_MS);
        });
      }, wait);
    };
    const refresh = () => {
      const { syncedAt, syncing } = spaceState(getCloudSync(), space.id);
      if (!syncing && Date.now() - (syncedAt ?? 0) >= FRESH_MS) later(0);
    };
    refresh();
    const app = AppState.addEventListener("change", (next) => {
      if (next === "active") refresh();
    });
    const stop = space.onWrite(() => later(SETTLE_MS));
    return () => {
      clearTimeout(timer);
      app.remove();
      stop();
    };
  }, [space]);

  return null;
}

/**
 * Fork (Hari, L-565, L-578): keeps each plugged-in feature the same as the
 * online copy while Hari is open: at the start, on coming back to it, and
 * shortly after a change. Needs no computer.
 */
export function CloudAutoSync() {
  const { on } = useCloudSync();
  useEffect(() => {
    void loadCloudSync();
  }, []);
  return on ? CLOUD_SPACES.map((space) => <SpaceSync key={space.id} space={space} />) : null;
}
