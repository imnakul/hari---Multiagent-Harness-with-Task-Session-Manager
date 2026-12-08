import { useCallback, useLayoutEffect, useRef } from "react";
import { reorderMotion } from "../lib/motion";

/**
 * Fork (L-481): animates a list's rows to their new places when its order
 * changes (FLIP): each row is measured before and after, then slid from where
 * it was with a transform. `orderKey` changes with the order; tag each row with
 * `ref={item(id)}`. Reduced motion (or a zero reorder duration) just moves.
 */
export function useFlipOrder(orderKey: string) {
  const nodes = useRef(new Map<string, HTMLElement>());
  const last = useRef(new Map<string, DOMRect>());

  const item = useCallback(
    (id: string) => (node: HTMLElement | null) => {
      if (node) nodes.current.set(id, node);
      else nodes.current.delete(id);
    },
    [],
  );

  useLayoutEffect(() => {
    const before = last.current;
    const after = new Map<string, DOMRect>();
    for (const [id, node] of nodes.current)
      after.set(id, node.getBoundingClientRect());
    last.current = after;
    if (!before.size) return;
    const { duration, easing } = reorderMotion();
    let reduced = false;
    try {
      reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch {
      // Keep the motion where matchMedia is missing (tests).
    }
    if (reduced || duration <= 0) return;
    for (const [id, node] of nodes.current) {
      const from = before.get(id);
      const to = after.get(id);
      if (!from || !to) continue;
      const dy = from.top - to.top;
      if (Math.abs(dy) < 1) continue;
      node.animate?.(
        [
          { transform: `translateY(${dy}px)` },
          { transform: "translateY(0)" },
        ],
        // A little longer than a drag's settle: a shuffle you can follow.
        { duration: Math.max(duration, 320), easing },
      );
    }
  }, [orderKey]);

  return item;
}
