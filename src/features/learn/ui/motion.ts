import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia?.(QUERY);
  query?.addEventListener("change", onChange);
  return () => query?.removeEventListener("change", onChange);
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia?.(QUERY).matches ?? false);
}

/** Whether an element is in view in Learn's page; `rootMargin` changes what counts as the view. */
export function useOnScreen(ref: RefObject<Element | null>, rootMargin = "0px"): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => setOn(entries[entries.length - 1].isIntersecting), {
      root: element.closest("[data-learn-scroll]"),
      rootMargin,
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, rootMargin]);
  return on;
}

const STEP_MS = 2_600;

/** Plays through the steps once while on screen. Picking one stops the playing. */
export function useSteps(count: number, playing: boolean): { step: number; pick: (step: number) => void } {
  const [step, setStep] = useState(0);
  const picked = useRef(false);
  useEffect(() => {
    if (!playing || picked.current || step >= count - 1) return;
    const timer = window.setTimeout(() => setStep(step + 1), STEP_MS);
    return () => window.clearTimeout(timer);
  }, [count, playing, step]);
  return {
    step,
    pick: (next) => {
      picked.current = true;
      setStep(next);
    },
  };
}
