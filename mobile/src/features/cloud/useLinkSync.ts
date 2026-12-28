import { useEffect } from "react";

import { useConnection } from "@/features/connection/ConnectionProvider";
import { onLinkSignal, useLinkStream } from "@/features/link/linkStream";

import type { LinkSync } from "./linkSync";

/** Changes on the computer come in bursts: one sync each. */
const SETTLE_MS = 600;

/**
 * Syncs when the link comes up, when the computer says something changed, and
 * after a change here. `ready`: the computer is connected and knows this feature.
 */
export function useLinkSync<Reply>(
  link: LinkSync<Reply>,
  { ready, signal, onWrite }: { ready: boolean; signal: string; onWrite: (listener: () => void) => () => void },
): void {
  const { pairing, command } = useConnection();
  const fingerprint = pairing?.desktop.fingerprint ?? null;
  const live = useLinkStream().phase === "live";
  useEffect(() => {
    if (!fingerprint || !ready) return;
    link.setComputer({ fingerprint, command });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        link.sync().catch((reason: unknown) => console.warn(`${signal}: could not sync`, reason));
      }, SETTLE_MS);
    };
    later();
    const stops = [onLinkSignal(signal, later), onWrite(later)];
    return () => {
      clearTimeout(timer);
      for (const stop of stops) stop();
      link.setComputer(null);
    };
    // `live`: signals missed while the stream was down are caught up on.
  }, [fingerprint, ready, live, command, link, signal, onWrite]);
}
