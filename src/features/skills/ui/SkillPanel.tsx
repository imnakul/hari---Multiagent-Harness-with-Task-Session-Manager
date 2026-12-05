import { useEffect, useRef, useState, type ReactNode } from "react";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import {
  Copy,
  ExternalLink,
  FolderOpen,
  Trash2,
  X,
} from "../../../shared/ui/icons";
import { copyText } from "../../../platform/tauri/clipboard";
import {
  openPathWithDefaultApp,
  readTextFile,
} from "../../../platform/tauri/fs";
import { SettingsToggle } from "../../settings/ui/SettingsToggle";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { SkillDocumentPreview } from "./SkillDocumentPreview";
import { skillFolderOf } from "../model/skills";

export type PanelSkill = {
  name: string;
  description: string;
  path: string;
  /** Every place this skill lives (one per provider copy). */
  paths: string[];
  providers: string[];
  /** Plugin and synced skills cannot be moved, deleted or synced. */
  locked: "plugin" | "synced" | null;
  /** In the old "hide in MonoCode" list: it cannot move, so it stays hidden. */
  hidden: boolean;
  /** Moved to ~/.monocode/disabled-skills. */
  off: boolean;
};

/** Preview of one skill (shown in a modal): text, paths, on/off, folder and delete. */
export function SkillPanel({
  skill,
  busy,
  closeRef,
  onToggle,
  onDelete,
  onClose,
  onError,
}: {
  skill: PanelSkill;
  busy: boolean;
  closeRef: React.RefObject<HTMLButtonElement | null>;
  onToggle: (on: boolean) => void;
  /** Deletes the folders holding these SKILL.md copies. */
  onDelete: (paths: string[]) => void;
  onClose: () => void;
  onError: (message: string) => void;
}): ReactNode {
  // Tagged with the path it was read from, so a newly selected skill never
  // shows the previous skill's text, not even for one frame.
  const [read, setRead] = useState<{
    path: string;
    text: string | null;
    error: string | null;
  } | null>(null);
  const current = read?.path === skill.path ? read : null;
  const text = current?.text ?? null;
  const readError = current?.error ?? null;
  // The SKILL.md copies waiting for a delete confirm.
  const [confirmingDelete, setConfirmingDelete] = useState<string[] | null>(
    null,
  );
  const lastPath = useRef(skill.path);

  useEffect(() => {
    let cancelled = false;
    if (lastPath.current !== skill.path) {
      lastPath.current = skill.path;
      setConfirmingDelete(null);
    }
    void readTextFile(skill.path)
      .then((next) => {
        if (!cancelled) setRead({ path: skill.path, text: next, error: null });
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setRead({
            path: skill.path,
            text: null,
            error: `Could not read SKILL.md. ${err instanceof Error ? err.message : String(err)}`,
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [skill.path]);

  const reveal = (): void => {
    void revealItemInDir(skill.path).catch((err: unknown) =>
      onError(
        `Could not open the folder: ${err instanceof Error ? err.message : String(err)}`,
      ),
    );
  };
  const copy = (): void => {
    void copyText(skill.path).catch(() =>
      onError("Could not copy the path to the clipboard."),
    );
  };
  const openFile = (path: string): void => {
    void openPathWithDefaultApp(path).catch((err: unknown) =>
      onError(
        `Could not open the file: ${err instanceof Error ? err.message : String(err)}`,
      ),
    );
  };
  // Only copies whose folder is safe to remove can be deleted.
  const deletable = skill.locked
    ? []
    : skill.paths.filter((path) => skillFolderOf(path) !== null);
  const iconButton =
    "grid size-6 shrink-0 place-items-center rounded-md text-content/45 hover:bg-content/10 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";


  return (
    <aside
      aria-label="Skill preview"
      className="flex h-full min-h-0 w-full min-w-0 flex-col"
    >
      <header className="flex shrink-0 items-start gap-2 px-4 pt-4 pb-2">
        <h2 className="min-w-0 flex-1 break-words text-[16px] font-semibold text-content">
          {skill.name}
        </h2>
        <div className="flex shrink-0 items-center gap-2">
          {skill.locked || skill.hidden ? (
            <span className="text-[11px] text-content/45">
              {skill.locked === "plugin"
                ? "Plugin skill: managed by its plugin"
                : skill.locked === "synced"
                  ? "Synced skill: managed by claude.ai"
                  : "Hidden in MonoCode"}
            </span>
          ) : (
            <SettingsToggle
              label={`${skill.name} on`}
              on={!skill.off}
              disabled={busy}
              onChange={onToggle}
            />
          )}
          <button
            type="button"
            aria-label={`Copy path of ${skill.name}`}
            title="Copy path"
            onClick={copy}
            className={iconButton}
          >
            <Copy className="size-3.5" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            aria-label={`Reveal ${skill.name} in file explorer`}
            title="Open folder"
            onClick={reveal}
            className={iconButton}
          >
            <FolderOpen className="size-3.5" strokeWidth={1.75} />
          </button>
          {deletable.length === 0 ? null : (
            <button
              type="button"
              aria-label={`Delete ${skill.name}`}
              title={
                deletable.length > 1 ? "Delete every copy" : "Delete skill"
              }
              onClick={() => setConfirmingDelete(deletable)}
              className={iconButton}
            >
              <Trash2 className="size-3.5" strokeWidth={1.75} />
            </button>
          )}
        </div>
        <button
          ref={closeRef}
          type="button"
          aria-label="Close skill preview"
          title="Close preview (Escape)"
          onClick={onClose}
          className={iconButton}
        >
          <X className="size-3.5" strokeWidth={1.75} />
        </button>
      </header>
      <div className="shrink-0 space-y-3 border-b border-stroke px-4 pt-1 pb-3">
        {skill.description ? (
          <p className="select-text break-words text-[12px] text-content/65">
            {skill.description}
          </p>
        ) : null}
        <ul className="space-y-0.5">
          {skill.paths.map((path) => (
            <li key={path} className="flex items-center gap-1">
              <span className="min-w-0 flex-1 select-text break-all text-[11px] text-content/50">
                {path}
              </span>
              <button
                type="button"
                aria-label={`Open ${path}`}
                title="Open skill file"
                onClick={() => openFile(path)}
                className={iconButton}
              >
                <ExternalLink className="size-3.5" strokeWidth={1.75} />
              </button>
              {deletable.includes(path) ? (
                <button
                  type="button"
                  aria-label={`Delete ${path}`}
                  title="Delete this copy (its whole folder)"
                  onClick={() => setConfirmingDelete([path])}
                  className={iconButton}
                >
                  <Trash2 className="size-3.5" strokeWidth={1.75} />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
        {confirmingDelete ? (
          <div
            role="alertdialog"
            aria-label={`Delete ${skill.name}`}
            className="flex flex-wrap items-center gap-2 rounded-md border border-red-400/30 px-3 py-2 text-[12px] text-content/80"
          >
            <span className="min-w-0 flex-1 break-all">
              {confirmingDelete.length === 1
                ? `Delete the folder ${skillFolderOf(confirmingDelete[0])} and everything in it?`
                : `Delete all ${confirmingDelete.length} copies, with their folders: ${confirmingDelete.map((path) => skillFolderOf(path)).join(", ")}?`}{" "}
              This cannot be undone.
            </span>
            <SecondaryButton onClick={() => setConfirmingDelete(null)}>
              Cancel
            </SecondaryButton>
            <SecondaryButton
              danger
              onClick={() => {
                const paths = confirmingDelete;
                setConfirmingDelete(null);
                onDelete(paths);
              }}
            >
              {confirmingDelete.length === 1 ? "Delete folder" : "Delete all"}
            </SecondaryButton>
          </div>
        ) : null}
      </div>
      <div
        key={skill.path}
        className="min-h-0 min-w-0 flex-1 select-text overflow-y-auto"
      >
        {readError ? (
          <p role="alert" className="break-words px-4 py-5 text-[12px] text-red-400">
            {readError}
          </p>
        ) : text === null ? (
          <p role="status" className="px-4 py-5 text-[12px] text-content/50">
            Loading skill…
          </p>
        ) : (
          <SkillDocumentPreview text={text} />
        )}
      </div>
    </aside>
  );
}
