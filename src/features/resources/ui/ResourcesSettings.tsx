import { open } from "@tauri-apps/plugin-dialog";
import { useEffect, useState, type ReactNode } from "react";
import { revealPath } from "../../../platform/tauri/fs";
import { Toggle } from "../../../shared/ui/Toggle";
import {
  CloudUpload,
  FolderOpen,
  LoaderCircle,
  Plus,
  X,
} from "../../../shared/ui/icons";
import { Row } from "../../settings/ui/SettingsView";
import {
  cleanPushTimes,
  DEFAULT_CAPTURE_SHORTCUT,
  MAX_PUSH_TIMES,
  updateResourceSettings,
  useResourceSettings,
  useSyncRecord,
} from "../model/resourceSettings";
import {
  PublicRepoError,
  pushNow,
  setRemote,
  useGitStatus,
} from "../model/resourceSync";
import { applyCaptureShortcut } from "./useResourceCapture";
import { getResourceState, useResources } from "../model/resourceStore";

const BUTTON =
  "flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-content/15 px-2.5 text-[12px] text-content/80 outline-none transition-[background-color,transform] duration-150 hover:bg-content/10 hover:text-content focus-visible:ring-1 focus-visible:ring-accent active:scale-96 disabled:opacity-40";
const INPUT =
  "h-7 rounded-md border border-content/10 bg-content/5 px-2 text-[12px] text-content outline-none placeholder:text-content/35 focus:border-content/25";
const DAY_TIME = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

function Card({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description: string;
  children: ReactNode;
}): ReactNode {
  return (
    <section data-setting-id={id} className="pt-8 first:pt-0">
      <div className="pb-2.5">
        <h2 className="text-[13px] font-semibold text-content">{title}</h2>
        <p className="mt-1 text-[12px] leading-relaxed text-content/45">
          {description}
        </p>
      </div>
      <div className="overflow-hidden rounded-xl border border-content/10 bg-content/3">
        {children}
      </div>
    </section>
  );
}

/**
 * Settings → Resources (fork, L-500 to L-502): the folder, the GitHub
 * backup with its push times, and the clipboard shortcut.
 */
export function ResourcesSettings(): ReactNode {
  const settings = useResourceSettings();
  const record = useSyncRecord();
  const library = useResources(true);
  const { status, refresh } = useGitStatus(true);
  const [remote, setRemoteText] = useState("");
  const [busy, setBusy] = useState<"remote" | "push" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [publicRemote, setPublicRemote] = useState(false);
  const [shortcut, setShortcut] = useState(settings.captureShortcut);
  const [shortcutError, setShortcutError] = useState<string | null>(null);

  useEffect(() => setRemoteText(status?.remote ?? ""), [status?.remote]);

  const chooseFolder = async (): Promise<void> => {
    const picked = await open({
      directory: true,
      multiple: false,
      title: "Resources folder",
    }).catch(() => null);
    if (typeof picked === "string" && picked)
      updateResourceSettings({ root: picked });
  };

  const saveRemote = async (): Promise<void> => {
    setBusy("remote");
    setMessage(null);
    try {
      await setRemote(remote);
      setMessage(remote.trim() ? "Repository saved." : "Repository removed.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
      refresh();
    }
  };

  const sync = async (allowPublic = false): Promise<void> => {
    setBusy("push");
    setMessage(null);
    setPublicRemote(false);
    try {
      await pushNow(allowPublic);
      setMessage("Pushed.");
    } catch (error) {
      if (error instanceof PublicRepoError) setPublicRemote(true);
      else setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
      refresh();
    }
  };

  const setTime = (index: number, value: string): void => {
    const next = [...settings.pushTimes];
    next[index] = value;
    updateResourceSettings({ pushTimes: cleanPushTimes(next) });
  };

  return (
    <div className="flex flex-col">
      <Card
        id="resources-folder"
        title="Library folder"
        description="One folder per item, with item.json, notes.md and its files. Readable anywhere; files over 25 MB stay on this computer."
      >
        <Row
          label="Folder"
          description={getResourceState().root ?? library.root ?? "Loading…"}
        >
          <button
            type="button"
            className={BUTTON}
            onClick={() => void chooseFolder()}
          >
            Choose…
          </button>
          {settings.root ? (
            <button
              type="button"
              className={BUTTON}
              onClick={() => updateResourceSettings({ root: "" })}
            >
              Use default
            </button>
          ) : null}
          {library.root ? (
            <button
              type="button"
              aria-label="Show the folder"
              className={BUTTON}
              onClick={() => void revealPath(library.root!)}
            >
              <FolderOpen aria-hidden className="size-3.5" />
            </button>
          ) : null}
        </Row>
      </Card>

      <Card
        id="resources-sync"
        title="Backup to GitHub"
        description="Every change is committed; pushes run at the times below and with Sync now. Use an empty private repository. Hari uses this computer's git sign-in and stores no token."
      >
        {status && !status.installed ? (
          <Row
            label="Git"
            description="Git is not installed, so Resources stay on this computer. Install Git, then come back."
          />
        ) : null}
        <Row
          id="resources-repo"
          label="Repository"
          description="https://github.com/you/resources.git"
        >
          <input
            aria-label="Repository address"
            value={remote}
            onChange={(event) => setRemoteText(event.target.value)}
            placeholder="https://github.com/…"
            className={`${INPUT} w-60`}
          />
          <button
            type="button"
            disabled={busy !== null || remote.trim() === (status?.remote ?? "")}
            className={BUTTON}
            onClick={() => void saveRemote()}
          >
            {busy === "remote" ? (
              <LoaderCircle
                aria-hidden
                className="size-3.5 motion-safe:animate-spin"
              />
            ) : null}
            Save
          </button>
        </Row>
        <Row
          label="Commit every change"
          description="A moment after each save, so history is never lost."
        >
          <Toggle
            label="Commit every change"
            on={settings.autoCommit}
            onChange={(autoCommit) => updateResourceSettings({ autoCommit })}
          />
        </Row>
        <Row
          id="resources-push-times"
          label="Push times"
          description={`Up to ${MAX_PUSH_TIMES} a day. A time missed while the computer was off pushes at the next start.`}
        >
          {settings.pushTimes.map((time, index) => (
            <span
              key={`${time}-${index}`}
              className="flex items-center gap-0.5"
            >
              <input
                type="time"
                aria-label={`Push time ${index + 1}`}
                value={time}
                onChange={(event) => setTime(index, event.target.value)}
                className={`${INPUT} w-[92px] tabular-nums`}
              />
              <button
                type="button"
                aria-label={`Remove ${time}`}
                className="grid size-6 place-items-center rounded-md text-content/45 hover:bg-content/10 hover:text-content"
                onClick={() =>
                  updateResourceSettings({
                    pushTimes: settings.pushTimes.filter((_, i) => i !== index),
                  })
                }
              >
                <X aria-hidden className="size-3" />
              </button>
            </span>
          ))}
          {settings.pushTimes.length < MAX_PUSH_TIMES ? (
            <button
              type="button"
              aria-label="Add a push time"
              className={BUTTON}
              onClick={() =>
                updateResourceSettings({
                  pushTimes: cleanPushTimes([...settings.pushTimes, "12:00"]),
                })
              }
            >
              <Plus aria-hidden className="size-3.5" />
            </button>
          ) : null}
        </Row>
        <Row
          label="Sync now"
          description={
            record.lastPushAt
              ? `Last pushed ${DAY_TIME.format(record.lastPushAt)}${status ? ` · ${status.changed} changed, ${status.ahead} commits waiting` : ""}`
              : "Never pushed yet."
          }
        >
          <button
            type="button"
            disabled={busy !== null || !status?.remote}
            className={BUTTON}
            onClick={() => void sync()}
          >
            {busy === "push" ? (
              <LoaderCircle
                aria-hidden
                className="size-3.5 motion-safe:animate-spin"
              />
            ) : (
              <CloudUpload aria-hidden className="size-3.5" />
            )}
            Sync now
          </button>
        </Row>
        {publicRemote ? (
          <Row
            label="This repository is public"
            description="Anyone could read your Resources, notes and comments."
          >
            <button
              type="button"
              className={BUTTON}
              onClick={() => void sync(true)}
            >
              Push anyway
            </button>
          </Row>
        ) : null}
        {message || record.lastError ? (
          <p role="status" className="px-4 pb-3 text-[12px] text-content/60">
            {message ?? record.lastError}
          </p>
        ) : null}
      </Card>

      <Card
        id="resources-capture"
        title="Save from any app"
        description="Copy a link, picture, file or text anywhere, then press the shortcut to save it to Resources. Windows and macOS."
      >
        <Row
          label="Clipboard shortcut"
          description={shortcutError ?? `Default ${DEFAULT_CAPTURE_SHORTCUT}.`}
        >
          <input
            aria-label="Clipboard shortcut"
            value={shortcut}
            onChange={(event) => setShortcut(event.target.value)}
            onBlur={() => {
              const next = shortcut.trim() || DEFAULT_CAPTURE_SHORTCUT;
              void applyCaptureShortcut(settings.captureEnabled, next).then(
                (error) => {
                  setShortcutError(error);
                  if (!error) updateResourceSettings({ captureShortcut: next });
                },
              );
            }}
            className={`${INPUT} w-32`}
          />
          <Toggle
            label="Clipboard shortcut"
            on={settings.captureEnabled}
            onChange={(captureEnabled) => {
              void applyCaptureShortcut(
                captureEnabled,
                settings.captureShortcut,
              ).then((error) => {
                setShortcutError(error);
                if (!error) updateResourceSettings({ captureEnabled });
              });
            }}
          />
        </Row>
      </Card>
    </div>
  );
}
