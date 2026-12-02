import { useRef, useState, type ReactNode } from "react";
import { Check, ListBullet, ListFilter } from "../../../shared/ui/icons";
import { Popover } from "../../../shared/ui/Popover";
import {
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  type TaskStatus,
} from "../../tasks/tasks";
import { TaskStatusIcon } from "../../tasks/ui/TaskStatusIcon";
import type { SessionTasksView } from "../model/sessionTasksView";

const BUTTON =
  "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-md px-1.5 text-[11px] transition-colors duration-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent";
const IDLE = "text-content/55 hover:bg-content/10 hover:text-content";
const ON = "bg-selection text-content";
const ROW =
  "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] text-content/80 transition-colors duration-100 hover:text-content focus-visible:outline-none";

/**
 * Fork (L-456): the Tasks tab's view controls. Status is a checklist where
 * every status starts ticked; unticking one hides its tasks. "By status"
 * splits each group (This chat, Project) into one section per status.
 */
export function SessionTasksViewControls({
  view,
  counts,
  onToggleStatus,
  onShowAll,
  onToggleGrouping,
}: {
  view: SessionTasksView;
  /** Tasks per status in the tab (before the Status filter). */
  counts: Readonly<Record<TaskStatus, number>>;
  onToggleStatus: (status: TaskStatus) => void;
  onShowAll: () => void;
  onToggleGrouping: () => void;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const filtered = view.hidden.length > 0;
  const shown = TASK_STATUSES.length - view.hidden.length;
  return (
    <div className="flex shrink-0 items-center gap-1 px-1.5 pb-1">
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Choose which statuses to show"
        onClick={() => setOpen((value) => !value)}
        className={`${BUTTON} ${open || filtered ? ON : IDLE}`}
      >
        <ListFilter aria-hidden className="size-3.5" strokeWidth={1.75} />
        Status
        {filtered ? (
          <span className="tabular-nums opacity-70">
            {shown}/{TASK_STATUSES.length}
          </span>
        ) : null}
      </button>
      <button
        type="button"
        aria-pressed={view.groupByStatus}
        title={view.groupByStatus ? "Show one list" : "Group tasks by status"}
        onClick={onToggleGrouping}
        className={`${BUTTON} ${view.groupByStatus ? ON : IDLE}`}
      >
        <ListBullet aria-hidden className="size-3.5" strokeWidth={1.75} />
        By status
      </button>
      {open ? (
        <Popover
          anchor={button}
          side="bottom"
          align="start"
          width={200}
          onDismiss={(reason) => {
            setOpen(false);
            if (reason === "escape") button.current?.focus();
          }}
          role="menu"
          aria-label="Statuses to show"
          className="flex flex-col p-1"
        >
          {TASK_STATUSES.map((status) => {
            const checked = !view.hidden.includes(status);
            const last = checked && shown === 1;
            return (
              <button
                key={status}
                type="button"
                role="menuitemcheckbox"
                aria-checked={checked}
                aria-disabled={last || undefined}
                title={last ? "At least one status stays shown" : undefined}
                onClick={() => {
                  if (!last) onToggleStatus(status);
                }}
                className={ROW}
              >
                <span className="grid size-3.5 shrink-0 place-items-center">
                  {checked ? (
                    <Check
                      aria-hidden
                      className="size-3.5 text-accent"
                      strokeWidth={2}
                    />
                  ) : null}
                </span>
                <TaskStatusIcon status={status} />
                <span className="min-w-0 flex-1 truncate">
                  {TASK_STATUS_LABELS[status]}
                </span>
                <span className="shrink-0 text-[11px] tabular-nums text-content/40">
                  {counts[status]}
                </span>
              </button>
            );
          })}
          {filtered ? (
            <>
              <div aria-hidden className="mx-2 my-1 h-px bg-stroke" />
              <button
                type="button"
                role="menuitem"
                onClick={onShowAll}
                className={ROW}
              >
                <span className="size-3.5 shrink-0" />
                Show all
              </button>
            </>
          ) : null}
        </Popover>
      ) : null}
    </div>
  );
}
