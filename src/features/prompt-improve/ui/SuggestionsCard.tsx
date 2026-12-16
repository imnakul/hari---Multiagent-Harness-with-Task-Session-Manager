import type { ReactNode } from "react";
import { SharedHoverHighlight } from "../../sessions/ui/SharedHoverHighlight";

/** One row's look in a suggestions card (L-528, shared with L-544). */
export const SUGGESTION_ROW =
  "flex h-8 w-full min-w-0 items-center gap-2 rounded-md px-2 text-left text-[13px] transition-[background-color] duration-150";

/** Every icon in a suggestions card: one size and colour. */
export const SUGGESTION_ICON = "size-3.5 shrink-0 text-content/45";

/**
 * The glass card above the composer that holds suggestions: typing
 * suggestions (L-528) and suggested replies (L-544). Same gliding hover as
 * the `!` saved-prompt menu.
 */
export function SuggestionsCard({
  title,
  hint,
  role,
  label,
  children,
}: {
  title: string;
  hint: string;
  /** `listbox` when every row is an option; `group` for mixed controls. */
  role: "listbox" | "group";
  label: string;
  children: ReactNode;
}): ReactNode {
  return (
    <div
      data-autocomplete-list
      className="popover-open pointer-events-auto relative overflow-hidden rounded-lg border border-content/10 bg-content/5 backdrop-blur-xl [--popover-lift:4px] [transform-origin:0%_100%]"
    >
      <SharedHoverHighlight />
      <p className="px-3 pb-0.5 pt-2 text-[10px] font-medium uppercase tracking-wide text-content/40">
        {title}
        <span className="ml-1.5 normal-case tracking-normal text-content/30">
          {hint}
        </span>
      </p>
      <div role={role} aria-label={label} className="px-1 pb-1">
        {children}
      </div>
    </div>
  );
}
