import { useEffect, useRef, useState } from "react";
import type { Block } from "../model/session";
import { endedMood, TURN_MOOD_SETTLE_MS, type TurnMood } from "../model/turnMood";

/**
 * Fork (L-443): `working` while busy; when a turn ends, `done` or `error` for
 * a moment, then `idle`. Only runs while `enabled`, so the experiments cost
 * nothing when off.
 */
export function useTurnMood(busy: boolean, blocks: readonly Block[], enabled: boolean): TurnMood {
  const [ended, setEnded] = useState<TurnMood | null>(null);
  const wasBusy = useRef(busy);
  const blocksRef = useRef(blocks);
  blocksRef.current = blocks;

  useEffect(() => {
    const before = wasBusy.current;
    wasBusy.current = busy;
    if (!enabled) {
      setEnded(null);
      return;
    }
    if (busy) {
      setEnded(null);
      return;
    }
    if (!before) return;
    setEnded(endedMood(blocksRef.current));
    const timer = window.setTimeout(() => setEnded(null), TURN_MOOD_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [busy, enabled]);

  if (!enabled) return "idle";
  if (busy) return "working";
  return ended ?? "idle";
}
