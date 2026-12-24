import { useLayoutEffect, useRef, type ReactElement } from "react";

/** Less room than this (px) shows no grey text at all: only the list above. */
export const GHOST_MIN_ROOM = 72;

/**
 * The grey completion after the typed text (fork, L-528). It is taken out of
 * the text flow, so it can never wrap: a completion that joined the last word
 * used to pull that word to the next line while the real caret stayed behind.
 * It is cut with "…" at the box's edge, and `onCut` says so, so the list can
 * show the whole suggestion.
 */
export function ComposerGhost({
  draft,
  ghost,
  onCut,
}: {
  /** The typed text: when it changes, the ghost starts somewhere else. */
  draft: string;
  ghost: string;
  onCut: (cut: boolean) => void;
}): ReactElement {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    const box = el?.parentElement;
    if (!el || !box) return;
    const measure = (): void => {
      el.style.maxWidth = "none";
      const padding = parseFloat(getComputedStyle(box).paddingRight) || 0;
      const room = Math.max(
        0,
        Math.floor(
          box.getBoundingClientRect().right - padding - el.getBoundingClientRect().left,
        ),
      );
      const fits = el.offsetWidth <= room;
      el.style.maxWidth = `${room}px`;
      el.style.visibility = !fits && room < GHOST_MIN_ROOM ? "hidden" : "";
      onCut(!fits);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [draft, ghost, onCut]);

  useLayoutEffect(() => () => onCut(false), [onCut]);

  // No left/top: it sits where the typed text ends, on the same line.
  return (
    <span
      ref={ref}
      data-composer-ghost
      className="absolute inline-flex w-max items-baseline whitespace-pre indent-0 text-content/35"
    >
      <span className="min-w-0 overflow-hidden text-ellipsis whitespace-pre">{ghost}</span>
      <span className="ml-1.5 shrink-0 rounded border border-content/15 px-1 text-[10px] leading-4 text-content/40">
        Tab ⇥
      </span>
    </span>
  );
}
