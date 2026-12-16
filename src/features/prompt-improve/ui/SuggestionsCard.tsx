import type { ReactNode } from "react";
import { ChevronDown } from "../../../shared/ui/icons";
import { RevealHeight } from "../../../shared/ui/RevealHeight";
import { SharedHoverHighlight } from "../../sessions/ui/SharedHoverHighlight";

/** One row's look in a suggestions card (L-528, shared with L-544). */
export const SUGGESTION_ROW =
  "flex h-8 w-full min-w-0 items-center gap-2 rounded-md px-2 text-left text-[13px] transition-[background-color] duration-150";

/** Every icon in a suggestions card: one size and colour. */
export const SUGGESTION_ICON = "size-3.5 shrink-0 text-content/45";

/**
 * The glass card above the composer that holds suggestions: typing
 * suggestions (L-528) and suggested replies (L-544). Same gliding hover as
 * the `!` saved-prompt menu. With `onToggle`, the title line folds the
 * rows away so the chat behind stays readable (L-549).
 */
export function SuggestionsCard({
  title,
  hint,
  role,
  label,
  collapsed = false,
  collapsedHint,
  onToggle,
  children,
}: {
  title: string;
  hint: string;
  /** `listbox` when every row is an option; `group` for mixed controls. */
  role: "listbox" | "group";
  label: string;
  /** Only the title line shows. */
  collapsed?: boolean;
  /** Replaces `hint` while collapsed. */
  collapsedHint?: string;
  /** Makes the title line a fold button. */
  onToggle?: () => void;
  children: ReactNode;
}): ReactNode {
  const heading = (
    <>
      <span className="min-w-0 flex-1 truncate">
        {title}
        <span className="ml-1.5 normal-case tracking-normal text-content/30">
          {collapsed && collapsedHint ? collapsedHint : hint}
        </span>
      </span>
      {onToggle ? (
        <ChevronDown
          aria-hidden
          className={`${SUGGESTION_ICON} transition-transform duration-200 ease-out motion-reduce:transition-none ${
            collapsed ? "rotate-180" : ""
          }`}
          strokeWidth={1.7}
        />
      ) : null}
    </>
  );
  const body = (
    <div role={role} aria-label={label} className="px-1 pb-1">
      {children}
    </div>
  );
  return (
    <div
      data-autocomplete-list
      className="popover-open pointer-events-auto relative overflow-hidden rounded-lg border border-content/10 bg-content/5 backdrop-blur-xl [--popover-lift:4px] [transform-origin:0%_100%]"
    >
      <SharedHoverHighlight />
      {onToggle ? (
        <button
          type="button"
          tabIndex={-1}
          aria-expanded={!collapsed}
          aria-label={collapsed ? `Show ${label.toLowerCase()}` : `Fold ${label.toLowerCase()}`}
          onMouseDown={(event) => event.preventDefault()}
          onClick={onToggle}
          className={`flex w-full min-w-0 items-center gap-2 px-3 text-left text-[10px] font-medium uppercase tracking-wide text-content/40 transition-[color] duration-150 hover:text-content/60 ${
            collapsed ? "py-2" : "pb-0.5 pt-2"
          }`}
        >
          {heading}
        </button>
      ) : (
        <p className="flex px-3 pb-0.5 pt-2 text-[10px] font-medium uppercase tracking-wide text-content/40">
          {heading}
        </p>
      )}
      {onToggle ? <RevealHeight open={!collapsed}>{body}</RevealHeight> : body}
    </div>
  );
}
