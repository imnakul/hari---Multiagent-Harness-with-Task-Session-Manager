import { useEffect, useRef, useState, type JSX } from "react";
import { projectName } from "../../../shared/lib/paths";
import { Modal } from "../../../shared/ui/Modal";
import { Popover } from "../../../shared/ui/Popover";
import {
  DateTimePicker,
  parseLocalDateTime,
  toLocalDateTime,
} from "../../../shared/ui/DateTimePicker";
import { ChevronDown } from "../../../shared/ui/icons";
import { mobileProjectId } from "../../mobile/model/mobileWorkspace";
import { loadRecents } from "../../projects/model/recents";
import { SearchableProjectPicker } from "../../projects/ui/SearchableProjectPicker";
import {
  selectedProviderAccountId,
  supportsAccountProfiles,
} from "../../providers/model/providerAccounts";
import {
  listSessionsByProject,
  type SessionSummary,
} from "../../sessions/data/sessionStore";
import {
  HARNESSES,
  newDefaultSession,
  type HarnessId,
} from "../../sessions/model/session";
import { ModelPicker } from "../../sessions/ui/ModelPicker";
import {
  saveScheduledPrompt,
  scheduleProjectPath,
  type ScheduledPrompt,
} from "../model/scheduledPrompts";

type Draft = {
  id: string;
  cwd: string;
  sessionId?: string;
  sessionTitle?: string;
  harness: HarnessId;
  model: string;
  modelSettings: Record<string, string>;
  providerAccountId?: string;
  when: string;
  text: string;
};

type SaveState = { kind: "idle" } | { kind: "saving" } | { kind: "error"; message: string };

const FIELD_LABEL = "text-[11px] font-medium text-content/55";
const CHIP =
  "inline-flex h-7 max-w-full items-center gap-1 rounded-md border border-content/10 bg-content/[0.04] px-2 text-[12px] text-content/80 transition-colors duration-100 hover:bg-content/10 hover:text-content active:scale-[0.98]";

/** Next whole quarter hour at least 10 minutes away. */
function defaultWhen(): string {
  const at = new Date(Date.now() + 10 * 60_000);
  at.setMinutes(Math.ceil(at.getMinutes() / 15) * 15, 0, 0);
  return toLocalDateTime(at);
}

function modelFor(cwd: string): Pick<Draft, "harness" | "model" | "modelSettings"> {
  const session = newDefaultSession(cwd || "~");
  return { harness: session.harness, model: session.model, modelSettings: session.modelSettings ?? {} };
}

function draftFrom(schedule: ScheduledPrompt | null, cwd: string): Draft {
  if (!schedule) {
    return { id: crypto.randomUUID(), cwd, ...modelFor(cwd), when: defaultWhen(), text: "" };
  }
  const path = scheduleProjectPath(schedule.projectId);
  const harness = HARNESSES.find((id) => id === schedule.harness);
  return {
    id: schedule.id,
    cwd: path,
    sessionId: schedule.sessionId,
    sessionTitle: schedule.sessionTitle,
    ...(harness && schedule.model
      ? { harness, model: schedule.model, modelSettings: schedule.modelSettings ?? {} }
      : modelFor(path)),
    providerAccountId: schedule.providerAccountId,
    when: toLocalDateTime(new Date(schedule.runAt)),
    text: schedule.text,
  };
}

/**
 * Fork (L-494): add or edit a scheduled prompt. A new chat picks its model and
 * account here; an existing session keeps its own.
 */
export function ScheduledPromptForm({
  schedule,
  initialCwd,
  onClose,
}: {
  schedule: ScheduledPrompt | null;
  initialCwd: string;
  onClose: () => void;
}): JSX.Element {
  const [draft, setDraft] = useState(() => draftFrom(schedule, initialCwd));
  const [save, setSave] = useState<SaveState>({ kind: "idle" });
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [targetOpen, setTargetOpen] = useState(false);
  const targetButton = useRef<HTMLButtonElement>(null);
  const update = (patch: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...patch }));
    if (save.kind === "error") setSave({ kind: "idle" });
  };

  useEffect(() => {
    let current = true;
    setSessions([]);
    if (!draft.cwd) return;
    listSessionsByProject(draft.cwd)
      .then((rows) => {
        if (!current) return;
        setSessions(
          rows
            .filter((row) => !row.archived && !row.draft && !row.sidechat && !row.automationId)
            .sort((a, b) => b.updatedAt - a.updatedAt)
            .slice(0, 40),
        );
      })
      .catch((error: unknown) => console.warn("Scheduled prompt: could not list sessions", error));
    return () => {
      current = false;
    };
  }, [draft.cwd]);

  const account = supportsAccountProfiles(draft.harness)
    ? (draft.providerAccountId ?? selectedProviderAccountId(draft.harness, draft.cwd))
    : undefined;

  const submit = async () => {
    if (save.kind === "saving") return;
    const text = draft.text.trim();
    const date = parseLocalDateTime(draft.when);
    if (!draft.cwd) return setSave({ kind: "error", message: "Choose a project." });
    if (!text) return setSave({ kind: "error", message: "Write the prompt to send." });
    if (!date) return setSave({ kind: "error", message: "Choose a valid date and time." });
    if (date.getTime() <= Date.now())
      return setSave({ kind: "error", message: "Choose a date and time in the future." });
    setSave({ kind: "saving" });
    try {
      await saveScheduledPrompt({
        id: draft.id,
        runAt: date.getTime(),
        projectId: mobileProjectId(draft.cwd),
        projectName: projectName(draft.cwd),
        text,
        ...(draft.sessionId
          ? { sessionId: draft.sessionId, sessionTitle: draft.sessionTitle }
          : {
              harness: draft.harness,
              model: draft.model,
              modelSettings: draft.modelSettings,
              ...(account ? { providerAccountId: account } : {}),
            }),
      });
      onClose();
    } catch (error) {
      setSave({ kind: "error", message: error instanceof Error ? error.message : String(error) });
    }
  };

  return (
    <Modal title={schedule ? "Edit scheduled prompt" : "Schedule a prompt"} size="md" onClose={onClose}>
      {/* The Modal pads only its header; the body lines up with it (px-4). */}
      <form
        noValidate
        className="flex flex-col gap-4 px-4 pb-4 pt-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className={FIELD_LABEL}>Project</span>
            <SearchableProjectPicker
              cwd={draft.cwd || "~"}
              recents={loadRecents()}
              appearance="filled"
              onSelectProject={(path) =>
                update({ cwd: path, sessionId: undefined, sessionTitle: undefined, providerAccountId: undefined })
              }
            />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className={FIELD_LABEL}>Send in</span>
            <button
              ref={targetButton}
              type="button"
              aria-haspopup="listbox"
              aria-expanded={targetOpen}
              disabled={!draft.cwd}
              onClick={() => setTargetOpen((open) => !open)}
              className={`${CHIP} disabled:opacity-50`}
            >
              <span className="truncate">{draft.sessionId ? (draft.sessionTitle ?? "Session") : "New chat"}</span>
              <ChevronDown className="size-3 shrink-0" strokeWidth={1.75} />
            </button>
            {targetOpen ? (
              <Popover
                anchor={targetButton}
                side="bottom"
                align="start"
                gap={4}
                width={300}
                maxHeight={320}
                role="listbox"
                aria-label="Send in"
                onDismiss={() => setTargetOpen(false)}
                className="overflow-y-auto p-1"
              >
                {[{ id: undefined, title: "New chat" }, ...sessions.map((row) => ({ id: row.id, title: row.title }))].map(
                  (option) => (
                    <button
                      key={option.id ?? "new"}
                      type="button"
                      role="option"
                      aria-selected={option.id === draft.sessionId}
                      onClick={() => {
                        update({ sessionId: option.id, sessionTitle: option.id ? option.title : undefined });
                        setTargetOpen(false);
                      }}
                      className="block w-full truncate rounded-md px-2.5 py-1.5 text-left text-[12.5px] text-content/85 transition-colors duration-100 hover:bg-content/[0.06] aria-selected:bg-content/10 aria-selected:text-content"
                    >
                      {option.title}
                    </button>
                  ),
                )}
              </Popover>
            ) : null}
          </div>
          {draft.sessionId ? null : (
            <div className="flex min-w-0 flex-col gap-1.5">
              <span className={FIELD_LABEL}>Model</span>
              <ModelPicker
                harness={draft.harness}
                model={draft.model}
                values={draft.modelSettings}
                project={draft.cwd}
                side="bottom"
                providerAccount={
                  account
                    ? {
                        accountId: account,
                        opensNewChat: false,
                        onSelect: (providerAccountId) => update({ providerAccountId }),
                      }
                    : undefined
                }
                onChange={(harness, model) =>
                  update({ harness, model, providerAccountId: undefined })
                }
                onSettingsChange={(modelSettings) => update({ modelSettings })}
              />
            </div>
          )}
        </div>
        <label className="flex flex-col gap-1.5">
          <span className={FIELD_LABEL}>Prompt</span>
          <textarea
            value={draft.text}
            rows={5}
            maxLength={100_000}
            placeholder="What should run at the set time?"
            onChange={(event) => update({ text: event.target.value })}
            className="min-h-24 resize-y rounded-md border border-content/10 bg-content/[0.03] px-3 py-2 text-[13px] text-content backdrop-blur-sm placeholder:text-content/35 focus:border-content/25 focus:outline-none"
          />
        </label>
        <div className="flex flex-col gap-1.5">
          <span className={FIELD_LABEL}>When</span>
          <DateTimePicker
            value={draft.when}
            onChange={(when) => update({ when })}
            minDate={toLocalDateTime(new Date()).slice(0, 10)}
          />
        </div>
        <p className="text-[11.5px] text-content/45">
          Runs once. If the computer is asleep, Hari on your phone wakes it at the set time.
        </p>
        {save.kind === "error" ? (
          <p role="alert" className="text-xs text-red-400">
            {save.message}
          </p>
        ) : null}
        <div className="flex items-center justify-end gap-2 border-t border-stroke pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-3 py-1.5 text-[12.5px] text-content/60 transition-colors duration-100 hover:bg-content/5 hover:text-content"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={save.kind === "saving"}
            className="rounded-md bg-accent px-3 py-1.5 text-[12.5px] font-medium text-white transition-[transform,opacity] duration-100 hover:opacity-90 active:scale-[0.97] disabled:opacity-50"
          >
            {save.kind === "saving" ? "Saving…" : schedule ? "Save" : "Schedule"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
