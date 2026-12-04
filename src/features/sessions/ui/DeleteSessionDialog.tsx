import { useState, type JSX } from "react";
import { openPathWithDefaultApp } from "../../../platform/tauri/fs";
import { prettyCwd } from "../../../shared/lib/paths";
import { FolderOpen } from "../../../shared/ui/icons";
import { Modal } from "../../../shared/ui/Modal";

export type SessionDeleteChoice = {
  confirmed: boolean;
  deleteWorktree: boolean;
};

export function DeleteSessionDialog({
  title,
  unusedWorktree,
  onClose,
}: {
  title: string;
  unusedWorktree: string;
  onClose: (choice: SessionDeleteChoice) => void;
}) {
  const [deleteWorktree, setDeleteWorktree] = useState(false);
  return (
    <Modal
      title="Delete session?"
      size="sm"
      onClose={() => onClose({ confirmed: false, deleteWorktree: false })}
    >
      <div className="flex flex-col gap-4 p-4 text-[12px]">
        <p>“{title}” will be permanently deleted.</p>
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            checked={deleteWorktree}
            onChange={(e) => setDeleteWorktree(e.target.checked)}
            className="mt-0.5 accent-accent"
          />
          <span>
            Also delete the unused worktree
            <span className="mt-1 block break-all text-[11px] text-content/45">
              {prettyCwd(unusedWorktree)}
            </span>
            <span className="mt-1 block text-[11px] text-content/45">
              The branch is kept. If files have uncommitted changes, the
              worktree stays.
            </span>
          </span>
        </label>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => onClose({ confirmed: false, deleteWorktree: false })}
            className="rounded-md px-3 py-1.5 hover:bg-content/8 active:scale-[0.97]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onClose({ confirmed: true, deleteWorktree })}
            className="rounded-md bg-red-500/20 px-3 py-1.5 font-medium text-red-400 hover:bg-red-500/30 active:scale-[0.97]"
          >
            Delete session
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** Rust stops counting here (`SCRATCH_FILE_COUNT_CAP`). */
const FILE_COUNT_CAP = 10_000;

export const describeFileCount = (count: number): string =>
  count >= FILE_COUNT_CAP
    ? `${FILE_COUNT_CAP.toLocaleString()} or more files`
    : `${count.toLocaleString()} ${count === 1 ? "file" : "files"}`;

/**
 * Fork (L-469): deleting a no-project chat deletes its private folder. When
 * that folder holds files, this asks first and offers to open the folder.
 */
export function DeleteChatFilesDialog({
  title,
  fileCount,
  folder,
  onClose,
}: {
  title: string;
  fileCount: number;
  folder: string;
  onClose: (confirmed: boolean) => void;
}): JSX.Element {
  const [openFailed, setOpenFailed] = useState(false);
  const files = describeFileCount(fileCount);
  return (
    <Modal title="Delete chat and its files?" size="sm" onClose={() => onClose(false)}>
      <div className="flex flex-col gap-4 p-4 text-[12px]">
        <p>
          “{title}” has {files} in its folder. Deleting the chat deletes {fileCount === 1 ? "it" : "them"} too.
          Are you sure?
        </p>
        {openFailed ? <p className="text-[11px] text-red-400">Couldn't open the folder.</p> : null}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setOpenFailed(false);
              openPathWithDefaultApp(folder).catch(() => setOpenFailed(true));
            }}
            className="mr-auto inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 hover:bg-content/8 active:scale-[0.97]"
          >
            <FolderOpen className="size-3.5" aria-hidden />
            Open folder
          </button>
          <button
            type="button"
            onClick={() => onClose(false)}
            className="rounded-md px-3 py-1.5 hover:bg-content/8 active:scale-[0.97]"
          >
            No
          </button>
          <button
            type="button"
            onClick={() => onClose(true)}
            className="rounded-md bg-red-500/20 px-3 py-1.5 font-medium text-red-400 hover:bg-red-500/30 active:scale-[0.97]"
          >
            Yes, delete
          </button>
        </div>
      </div>
    </Modal>
  );
}
