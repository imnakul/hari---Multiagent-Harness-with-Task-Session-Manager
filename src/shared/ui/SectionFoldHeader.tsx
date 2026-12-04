import type { JSX, ReactNode } from "react";
import { ChevronDown } from "./icons";

/**
 * Fork (L-472): a sidebar section heading (Pinned, Groups, Projects, Chats)
 * that folds its section. Folded, it shows how many items are hidden.
 * `actions` sit at the end of the line, such as a + button.
 */
export function SectionFoldHeader({
  label,
  count,
  folded,
  onToggle,
  actions,
}: {
  label: string;
  count: number;
  folded: boolean;
  onToggle: () => void;
  actions?: ReactNode;
}): JSX.Element {
  return (
    <div className="flex items-center gap-1 px-3 pb-1.5 pt-1">
      <button
        type="button"
        aria-expanded={!folded}
        aria-label={folded ? `${label}, ${count} hidden` : label}
        onClick={onToggle}
        className="group/fold flex min-w-0 flex-1 items-center gap-1 rounded-md px-1 text-left text-xs leading-5 text-content/50 hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
      >
        <span className="truncate">{label}</span>
        {folded ? (
          <span
            aria-hidden
            className="shrink-0 rounded-full bg-content/8 px-1.5 text-[10px] leading-4 tabular-nums text-content/60"
          >
            {count}
          </span>
        ) : null}
        <ChevronDown
          aria-hidden
          className={`size-3 shrink-0 transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none ${
            folded
              ? "-rotate-90 opacity-100"
              : "opacity-0 group-hover/fold:opacity-100 group-focus-visible/fold:opacity-100"
          }`}
          strokeWidth={1.75}
        />
      </button>
      {actions}
    </div>
  );
}
