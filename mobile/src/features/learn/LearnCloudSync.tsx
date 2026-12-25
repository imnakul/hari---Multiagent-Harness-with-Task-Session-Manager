import { useEffect } from "react";
import { AppState } from "react-native";

import { CloudFault, getLearnCloud, loadLearnCloud, syncLearnCloud, useLearnCloud } from "./learnCloud";
import { onLearnWrite } from "./learnStore";

/** Answering a run of cards is one sync, not one each. */
const SETTLE_MS = 3_000;
const FRESH_MS = 60_000;
const RETRY_MS = 5 * 60_000;

/**
 * Fork (Hari, L-565): keeps Learn the same as the online copy while Hari is
 * open: at the start, on coming back to it, and shortly after a change. Needs
 * no computer.
 */
export function LearnCloudSync(): null {
  const { on } = useLearnCloud();

  useEffect(() => {
    void loadLearnCloud();
  }, []);

  useEffect(() => {
    if (!on) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = (wait: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        syncLearnCloud().catch((reason: unknown) => {
          console.warn("Learn sync:", reason);
          if (reason instanceof CloudFault && reason.kind === "later") later(RETRY_MS);
        });
      }, wait);
    };
    const refresh = () => {
      const { syncedAt, syncing } = getLearnCloud();
      if (!syncing && Date.now() - (syncedAt ?? 0) >= FRESH_MS) later(0);
    };
    refresh();
    const app = AppState.addEventListener("change", (next) => {
      if (next === "active") refresh();
    });
    const stop = onLearnWrite(() => later(SETTLE_MS));
    return () => {
      clearTimeout(timer);
      app.remove();
      stop();
    };
  }, [on]);

  return null;
}
