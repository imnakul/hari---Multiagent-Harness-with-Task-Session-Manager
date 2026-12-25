import {
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import type { IconComponent } from "./icons";

export type SegmentedOption<T extends string> = {
  id: T;
  label: string;
  icon?: IconComponent;
  /** Fork (L-337): show only the icon (the label becomes its name and hover text). */
  iconOnly?: boolean;
  /** Fork (L-372): a small colour dot before the label (a repository's colour). */
  dot?: string;
  /** Fork (L-381): a muted count after the label (e.g. tasks in a list). */
  count?: number;
  /** Fork (L-538): an amber label for a set apart from the rest (Inactive). */
  tone?: "warn";
};

/**
 * Small tab-style switch (List | Table | Board, Task | Session). Arrow keys
 * move between options; only the selected option is in the tab order.
 *
 * Fork (L-306): the selected background is one shape that glides to the
 * option you pick (transform), instead of jumping between buttons. It lands
 * without gliding the first time and whenever the switch is resized.
 *
 * Fork (L-565): when no option is selected, the first one takes the tab stop,
 * so two switches can share one choice.
 */
export function SegmentedSwitch<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = "sm",
  onOptionDrop,
}: {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  /** Fork (L-337): `md` matches a 13 px panel title, for tabs that stand in for one. */
  size?: "sm" | "md";
  /**
   * Fork (L-526): makes each option a drop target, so something can be
   * dragged onto a tab (a skill onto its type). The option lights up while
   * the pointer is over it.
   */
  onOptionDrop?: (id: T, event: DragEvent<HTMLButtonElement>) => void;
}): ReactNode {
  const refs = useRef(new Map<T, HTMLButtonElement>());
  const box = useRef<HTMLDivElement>(null);
  const placed = useRef(false);
  const [mark, setMark] = useState<{ x: number; width: number; glide: boolean } | null>(null);
  const [over, setOver] = useState<T | null>(null);

  useLayoutEffect(() => {
    const container = box.current;
    const measure = (glide: boolean) => {
      const button = refs.current.get(value);
      if (!button) {
        placed.current = false;
        setMark(null);
        return;
      }
      setMark((current) =>
        current && current.x === button.offsetLeft && current.width === button.offsetWidth
          ? current
          : { x: button.offsetLeft, width: button.offsetWidth, glide },
      );
      placed.current = true;
    };
    measure(placed.current);
    if (!container || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measure(false));
    observer.observe(container);
    return () => observer.disconnect();
  }, [value, options]);

  const tabStop = options.some((option) => option.id === value) ? value : options[0]?.id;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const delta =
      event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!delta) return;
    event.preventDefault();
    const index = options.findIndex((option) => option.id === tabStop);
    const next = options[(index + delta + options.length) % options.length];
    if (!next) return;
    onChange(next.id);
    refs.current.get(next.id)?.focus();
  };
  return (
    <div
      ref={box}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className="relative flex shrink-0 rounded-md border border-content/10 bg-content/10 p-0.5"
    >
      {mark ? (
        <span
          aria-hidden
          style={{ width: mark.width, transform: `translateX(${mark.x}px)` }}
          className={`pointer-events-none absolute inset-y-0.5 left-0 rounded bg-selection-strong ${
            mark.glide
              ? "transition-[transform,width] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none"
              : ""
          }`}
        />
      ) : null}
      {options.map(({ id, label, icon: Icon, iconOnly, dot, count, tone }) => {
        const selected = value === id;
        return (
          <button
            key={id}
            ref={(element) => {
              if (element) refs.current.set(id, element);
              else refs.current.delete(id);
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={tabStop === id ? 0 : -1}
            onClick={() => onChange(id)}
            onDragOver={
              onOptionDrop
                ? (event) => {
                    event.preventDefault();
                    setOver(id);
                  }
                : undefined
            }
            onDragLeave={onOptionDrop ? () => setOver((current) => (current === id ? null : current)) : undefined}
            onDrop={
              onOptionDrop
                ? (event) => {
                    event.preventDefault();
                    setOver(null);
                    onOptionDrop(id, event);
                  }
                : undefined
            }
            aria-label={Icon && iconOnly ? label : undefined}
            title={Icon && iconOnly ? label : undefined}
            className={`relative inline-flex items-center gap-1 rounded px-2 font-sans transition-colors duration-100 ${
              size === "md" ? "h-7 text-[13px]" : "h-6 text-[11px]"
            } ${
              selected
                ? `${tone === "warn" ? "text-amber-400" : "text-content"} ${mark ? "" : "bg-selection-strong"}`
                : tone === "warn"
                  ? "text-amber-400/70 hover:text-amber-400"
                  : "text-content/45 hover:text-content/80"
            } ${over === id ? "ring-2 ring-accent ring-inset" : ""}`}
          >
            {Icon ? (
              <Icon aria-hidden className={size === "md" ? "size-3.5" : "size-3"} strokeWidth={1.75} />
            ) : null}
            {dot ? (
              <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: dot }} />
            ) : null}
            {Icon && iconOnly ? null : label}
            {count !== undefined && !(Icon && iconOnly) ? (
              <span className={`tabular-nums ${selected ? "text-content/55" : "text-content/35"}`}>{count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
