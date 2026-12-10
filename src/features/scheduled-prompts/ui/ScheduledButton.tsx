import { useRef, useState, type JSX } from "react";
import { Popover } from "../../../shared/ui/Popover";
import { Clock, Pencil, Plus, Trash2 } from "../../../shared/ui/icons";
import { loadRecents } from "../../projects/model/recents";
import { useScheduledPrompts } from "../hooks/useScheduledPrompts";
import {
  STATUS_LABEL,
  deleteScheduledPrompt,
  formatRunAt,
  orderSchedules,
  promptPreview,
  type ScheduledPrompt,
} from "../model/scheduledPrompts";
import { ScheduledPromptForm } from "./ScheduledPromptForm";

const BUTTON =
  "flex w-10 items-center justify-center text-content/60 transition-colors hover:bg-content/10 hover:text-content";
const ROW_ACTION =
  "grid size-6 place-items-center rounded-md text-content/50 transition-colors duration-100 hover:bg-content/10 hover:text-content active:scale-[0.95] disabled:pointer-events-none disabled:opacity-40";

type Editing = { kind: "closed" } | { kind: "open"; schedule: ScheduledPrompt | null };

function ScheduleRow({
  schedule,
  onEdit,
}: {
  schedule: ScheduledPrompt;
  onEdit: () => void;
}): JSX.Element {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const waiting = schedule.status === "waiting";
  const failed = schedule.status === "failed";
  const remove = () => {
    if (deleting) return;
    setDeleting(true);
    setError(null);
    deleteScheduledPrompt(schedule.id).catch((reason: unknown) => {
      setDeleting(false);
      setError(reason instanceof Error ? reason.message : String(reason));
    });
  };
  return (
    <li className="group flex items-start gap-2 rounded-lg px-2.5 py-2 transition-colors duration-100 hover:bg-content/[0.06]">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-[11px]">
          <span className="font-medium text-content/75">{formatRunAt(schedule.runAt)}</span>
          {waiting ? null : (
            <span className={failed ? "text-red-400" : "text-content/45"}>
              · {STATUS_LABEL[schedule.status]}
            </span>
          )}
        </div>
        <p className="mt-0.5 truncate text-[12.5px] text-content">
          {promptPreview(schedule.text) || "(empty prompt)"}
        </p>
        <p className="mt-0.5 truncate text-[11px] text-content/45">
          {schedule.projectName} · {schedule.sessionTitle ?? "New chat"}
        </p>
        {failed && schedule.error ? (
          <p className="mt-1 text-[11.5px] text-red-400/90">{schedule.error}</p>
        ) : null}
        {error ? (
          <p role="alert" className="mt-1 text-[11.5px] text-red-400">
            {error}
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity duration-100 group-focus-within:opacity-100 group-hover:opacity-100">
        {waiting ? (
          <button
            type="button"
            title="Edit"
            aria-label={`Edit scheduled prompt for ${formatRunAt(schedule.runAt)}`}
            onClick={onEdit}
            className={ROW_ACTION}
          >
            <Pencil className="size-3.5" strokeWidth={1.75} />
          </button>
        ) : null}
        <button
          type="button"
          title={waiting ? "Delete" : "Remove"}
          aria-label={`Delete scheduled prompt for ${formatRunAt(schedule.runAt)}`}
          disabled={deleting || schedule.status === "running"}
          onClick={remove}
          className={ROW_ACTION}
        >
          <Trash2 className="size-3.5" strokeWidth={1.75} />
        </button>
      </div>
    </li>
  );
}

/**
 * Fork (L-494): title-bar button beside the phone icon. Lists the prompts
 * waiting to run (and recent results), with + to add and Edit / Delete.
 */
export function ScheduledButton(): JSX.Element {
  const { state, reload } = useScheduledPrompts();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Editing>({ kind: "closed" });
  const trigger = useRef<HTMLButtonElement>(null);
  const schedules = state.kind === "ready" ? orderSchedules(state.schedules) : [];
  const waiting = schedules.filter((item) => item.status === "waiting").length;

  const edit = (schedule: ScheduledPrompt | null) => {
    setOpen(false);
    setEditing({ kind: "open", schedule });
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        title="Scheduled prompts"
        aria-label={waiting > 0 ? `Scheduled prompts, ${waiting} waiting` : "Scheduled prompts"}
        aria-expanded={open}
        aria-haspopup="dialog"
        data-tauri-drag-region="false"
        onClick={() => setOpen((value) => !value)}
        className={`relative ${BUTTON}`}
      >
        <Clock className="size-3.5" strokeWidth={1.75} />
        {waiting > 0 ? (
          <span className="absolute right-[13px] top-[calc(50%-8px)] size-1.5 rounded-full bg-accent" />
        ) : null}
      </button>
      {open ? (
        <Popover
          anchor={trigger}
          side="bottom"
          align="end"
          gap={4}
          width={340}
          maxHeight={480}
          role="dialog"
          aria-label="Scheduled prompts"
          onDismiss={() => setOpen(false)}
          className="flex flex-col overflow-hidden"
        >
          <div className="flex h-9 shrink-0 items-center gap-2 border-b border-stroke pl-3 pr-1.5">
            <span className="text-[12.5px] font-medium text-content">Scheduled</span>
            <button
              type="button"
              title="Schedule a prompt"
              aria-label="Schedule a prompt"
              onClick={() => edit(null)}
              className="ml-auto grid size-6 place-items-center rounded-md text-content/55 transition-colors duration-100 hover:bg-content/10 hover:text-content active:scale-[0.95]"
            >
              <Plus className="size-3.5" strokeWidth={1.75} />
            </button>
          </div>
          {state.kind === "loading" ? (
            <p className="px-3 py-6 text-center text-[12px] text-content/45">Loading…</p>
          ) : state.kind === "error" ? (
            <div className="flex flex-col items-center gap-2 px-3 py-6 text-center">
              <p className="text-[12px] text-content/55">Couldn't load scheduled prompts.</p>
              <button
                type="button"
                onClick={reload}
                className="rounded-md border border-content/10 px-2 py-1 text-[11.5px] text-content/75 transition-colors duration-100 hover:bg-content/10 hover:text-content"
              >
                Try again
              </button>
            </div>
          ) : schedules.length === 0 ? (
            <div className="px-3 py-6 text-center">
              <p className="text-[12px] text-content/55">Nothing scheduled</p>
              <p className="mt-1 text-[11.5px] text-content/40">
                Send a prompt later, even while the computer sleeps.
              </p>
            </div>
          ) : (
            <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-1">
              {schedules.map((schedule) => (
                <ScheduleRow key={schedule.id} schedule={schedule} onEdit={() => edit(schedule)} />
              ))}
            </ul>
          )}
        </Popover>
      ) : null}
      {editing.kind === "open" ? (
        <ScheduledPromptForm
          schedule={editing.schedule}
          initialCwd={loadRecents()[0]?.path ?? ""}
          onClose={() => setEditing({ kind: "closed" })}
        />
      ) : null}
    </>
  );
}
