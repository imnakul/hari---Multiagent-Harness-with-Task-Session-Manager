import type { ReactNode } from "react";
import { CornerDownRight, Pencil, Trash2 } from "../../../shared/ui/icons";
import { ZenItemBar } from "../../zen/ui/ZenItemBar";

const ACTION =
  "grid size-6 shrink-0 place-items-center rounded-md text-content/55 transition-colors duration-100 hover:bg-content/10 hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent";

/**
 * Fork (L-438): one row of the Session overview's Tasks and Notes tabs. The
 * actions slide in from the right (transform and opacity only) on hover or
 * keyboard focus, and the row's text fades out under them. Reduced motion
 * shows them without the slide. The hover fill is the list's gliding
 * highlight (L-457): the list renders `SharedHoverHighlight` and each row is a
 * `data-shared-hover-item`; an open row keeps its own fill.
 */
export function OverviewItemRow({
  leading,
  title,
  meta,
  selected,
  onOpen,
  onJumpToReply,
  onEdit,
  onDelete,
  noun,
  justCompleted = false,
}: {
  /** Status icon or similar, before the title. */
  leading?: ReactNode;
  title: string;
  meta?: string;
  selected: boolean;
  onOpen: () => void;
  /** Only when the item has a reply to go to. */
  onJumpToReply?: () => void;
  onEdit: () => void;
  onDelete: () => void;
  /** "task" or "note", for labels. */
  noun: string;
  /** Fork (L-443): the row glows once, for a task that just turned Completed. */
  justCompleted?: boolean;
}): ReactNode {
  return (
    <li
      data-just-completed={justCompleted ? "" : undefined}
      data-shared-hover-item
      data-shared-hover-preserve={selected ? "" : undefined}
      className={`group relative overflow-hidden rounded-lg ${
        selected ? "bg-selection" : ""
      }`}
    >
      <div className="flex items-start gap-1.5 px-1.5 py-1">
        {/* As tall as the title's first line (18px plus the button's 2px padding
            each side), so the icon centres on it. */}
        {leading ? <span className="flex h-[22px] shrink-0 items-center">{leading}</span> : null}
        <button
          type="button"
          onClick={onOpen}
          aria-pressed={selected}
          title={`Open this ${noun}`}
          className="min-w-0 flex-1 rounded-md py-0.5 text-left text-[12px] leading-[18px] outline-none [overflow-wrap:anywhere] focus-visible:ring-1 focus-visible:ring-accent group-focus-within:[mask-image:linear-gradient(to_right,black_calc(100%-5.5rem),transparent_calc(100%-3rem))] group-hover:[mask-image:linear-gradient(to_right,black_calc(100%-5.5rem),transparent_calc(100%-3rem))]"
        >
          <span className="block truncate text-content/85">{title || "Untitled"}</span>
          {meta ? (
            <span className="block truncate text-[11px] leading-4 text-content/40">{meta}</span>
          ) : null}
        </button>
      </div>
      <span className="pointer-events-none absolute inset-y-0 right-1 flex translate-x-3 items-center gap-0.5 opacity-0 transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] group-focus-within:pointer-events-auto group-focus-within:translate-x-0 group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:translate-x-0 group-hover:opacity-100 motion-reduce:transition-none motion-reduce:translate-x-0">
        {onJumpToReply ? (
          <button
            type="button"
            aria-label="Jump to reply"
            title="Jump to reply"
            onClick={onJumpToReply}
            className={ACTION}
          >
            <CornerDownRight className="size-3.5" strokeWidth={1.75} />
          </button>
        ) : null}
        <button type="button" aria-label={`Edit ${noun}`} title="Edit" onClick={onEdit} className={ACTION}>
          <Pencil className="size-3.5" strokeWidth={1.75} />
        </button>
        <button type="button" aria-label={`Delete ${noun}`} title="Delete" onClick={onDelete} className={ACTION}>
          <Trash2 className="size-3.5" strokeWidth={1.75} />
        </button>
      </span>
    </li>
  );
}

/** A group's heading in the Tasks and Notes tabs; `divided` draws the line above the second group. */
export function OverviewGroupLabel({
  children,
  count,
  divided = false,
}: {
  children: ReactNode;
  count: number;
  divided?: boolean;
}): ReactNode {
  return (
    <div
      className={`flex items-center gap-1.5 px-2 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-content/45 ${
        divided ? "mt-2 border-t border-content/10" : ""
      }`}
    >
      <span>{children}</span>
      <span className="tabular-nums text-content/30">{count}</span>
    </div>
  );
}

/**
 * Fork (L-446): the bar over a task or note opened in the tab's bottom half.
 * A faint fill marks where the list ends and the open item begins; Collapse
 * folds the half back down (ZenSplit slides it away, the reverse of opening).
 */
export function OpenItemBar({
  icon,
  title,
  noun,
  onCollapse,
}: {
  icon: ReactNode;
  title: string;
  /** "task" or "note". */
  noun: string;
  onCollapse: () => void;
}): ReactNode {
  return (
    <div className="border-t border-content/10 bg-content/[0.05]">
      <ZenItemBar
        collapse
        onClose={onCollapse}
        label={
          <>
            {icon}
            <span className="shrink-0 capitalize">{noun}</span>
            <span className="min-w-0 truncate text-content/80">{title}</span>
          </>
        }
      />
    </div>
  );
}
