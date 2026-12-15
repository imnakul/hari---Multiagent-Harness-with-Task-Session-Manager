import { useEffect, useState, type RefObject } from "react";
import { centreShift } from "../model/centreShift";

/**
 * Fork (L-518): the chat column's shift (px) to centre it on the window.
 * Re-measures when the pane or the window resizes; 0 while disabled.
 */
export function useCentreShift(
  ref: RefObject<HTMLElement | null>,
  enabled: boolean,
): number {
  const [shift, setShift] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!enabled || !element) {
      setShift(0);
      return;
    }
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = element.getBoundingClientRect();
        setShift(
          centreShift({
            paneLeft: box.left,
            paneWidth: box.width,
            windowWidth: window.innerWidth,
          }),
        );
      });
    };
    measure();
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(element);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [ref, enabled]);
  return shift;
}
