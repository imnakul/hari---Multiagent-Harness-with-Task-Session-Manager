import type { ReactNode } from "react";
import { Loader, X } from "../../../shared/ui/icons";

/** A toolbar control while its background job runs: "Fetching 3 of 29" with Stop. */
export function QueueProgress({
  label,
  stopLabel,
  onStop,
}: {
  label: string;
  stopLabel: string;
  onStop: () => void;
}): ReactNode {
  return (
    <span className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-content/10 bg-content/5 pl-2.5 pr-1 text-[12px] text-content/75">
      <Loader aria-hidden className="size-3.5 text-accent motion-safe:animate-spin" />
      <span role="status" aria-live="polite" className="tabular-nums">
        {label}
      </span>
      <button
        type="button"
        aria-label={stopLabel}
        title="Stop"
        onClick={onStop}
        className="grid size-6 place-items-center rounded-md text-content/50 outline-none transition-[background-color,transform] duration-150 hover:bg-content/10 hover:text-content focus-visible:ring-1 focus-visible:ring-accent active:scale-96"
      >
        <X aria-hidden className="size-3.5" />
      </button>
    </span>
  );
}
