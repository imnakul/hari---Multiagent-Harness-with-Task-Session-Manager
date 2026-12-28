import { useRef, useState, type ReactNode } from "react";
import {
  runCloudSync,
  useCloudLabel,
  useCloudSpace,
} from "../../cloud-sync/model/cloudSync";
import { openCloudSync } from "../../cloud-sync/ui/CloudSyncButton";
import { Popover } from "../../../shared/ui/Popover";
import {
  CircleAlert,
  Cloud,
  CloudUpload,
  LoaderCircle,
} from "../../../shared/ui/icons";
import {
  nextPushTime,
  useResourceSettings,
  useSyncRecord,
} from "../model/resourceSettings";
import { PublicRepoError, pushNow, useGitStatus } from "../model/resourceSync";

const TIME = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
});
const DAY_TIME = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

const HEADING =
  "text-[10px] font-medium uppercase tracking-wide text-content/40";
const LINK =
  "text-content/55 underline-offset-2 hover:text-content hover:underline";
const ACTION =
  "ml-auto flex h-7 items-center gap-1.5 rounded-md bg-accent px-2.5 text-[12px] font-medium text-white transition-[transform,opacity] duration-150 active:scale-96 disabled:opacity-40";
const ALERT = "rounded-md bg-red-500/10 px-2 py-1.5 text-red-300";

/** The same library on the phone and other computers (fork, L-578). */
function OnlineSection({ onLeave }: { onLeave: () => void }): ReactNode {
  const space = useCloudSpace("resources", false);
  const label = useCloudLabel(space);
  return (
    <section aria-label="Online sync" className="flex flex-col gap-2.5">
      <h3 className={HEADING}>Online sync</h3>
      <p role="status" className="text-content/70">
        {space.on
          ? label
          : "Keep Resources the same on your phone and other computers, encrypted in your own Convex project."}
      </p>
      {space.on && space.error ? (
        <p role="alert" className={ALERT}>
          {space.error}
        </p>
      ) : null}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            onLeave();
            openCloudSync();
          }}
          className={LINK}
        >
          {space.on ? "Settings" : "Set up"}
        </button>
        {space.on ? (
          <button
            type="button"
            disabled={space.syncing}
            onClick={() =>
              void runCloudSync("resources").catch(() => undefined)
            }
            className={ACTION}
          >
            Sync now
          </button>
        ) : null}
      </div>
    </section>
  );
}

/** A history of the library in the owner's GitHub repository (fork, L-531). */
function GitSection({
  onOpenSettings,
}: {
  onOpenSettings?: () => void;
}): ReactNode {
  const [busy, setBusy] = useState(false);
  const [publicRemote, setPublicRemote] = useState<string | null>(null);
  const record = useSyncRecord();
  const settings = useResourceSettings();
  const { status, refresh } = useGitStatus(settings.gitBackup);
  const next = nextPushTime(settings.pushTimes, Date.now());

  const sync = async (allowPublic = false): Promise<void> => {
    setBusy(true);
    setPublicRemote(null);
    try {
      await pushNow(allowPublic);
    } catch (error) {
      if (error instanceof PublicRepoError) setPublicRemote(error.remote);
    } finally {
      setBusy(false);
      refresh();
    }
  };

  return (
    <section
      aria-label="Backup to GitHub"
      className="flex flex-col gap-2.5 border-t border-content/10 pt-2.5"
    >
      <h3 className={HEADING}>Backup to GitHub</h3>
      {settings.gitBackup ? (
        <>
          {status && !status.installed ? (
            <p className="text-content/70">
              Git is not installed on this computer, so Resources stay local.
            </p>
          ) : status && !status.remote ? (
            <p className="text-content/70">
              No repository yet. Add an empty private GitHub repo in Settings.
            </p>
          ) : (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-content/70">
              <dt className="text-content/45">Repository</dt>
              <dd className="truncate" title={status?.remote ?? undefined}>
                {status?.remote
                  ?.replace(/^https:\/\/github\.com\//, "")
                  .replace(/\.git$/, "") ?? "…"}
              </dd>
              <dt className="text-content/45">Last push</dt>
              <dd className="tabular-nums">
                {record.lastPushAt
                  ? DAY_TIME.format(record.lastPushAt)
                  : "Never"}
              </dd>
              <dt className="text-content/45">Next push</dt>
              <dd className="tabular-nums">
                {next ? TIME.format(next) : "Off"}
              </dd>
              <dt className="text-content/45">Waiting</dt>
              <dd className="tabular-nums">
                {status
                  ? `${status.changed} changed · ${status.ahead} commits`
                  : "…"}
              </dd>
            </dl>
          )}
          {record.lastError ? (
            <p
              role="alert"
              className="rounded-md bg-red-500/10 px-2 py-1.5 text-red-300"
            >
              {record.lastError}
            </p>
          ) : null}
          {publicRemote ? (
            <div
              role="alert"
              className="flex flex-col gap-2 rounded-md border border-yellow-300/30 bg-yellow-300/10 px-2 py-2 text-content/80"
            >
              This GitHub repository is public: anyone could read your
              Resources.
              <button
                type="button"
                onClick={() => void sync(true)}
                className="self-start rounded-md border border-yellow-300/40 px-2 py-1 text-[12px] hover:bg-yellow-300/15"
              >
                Push anyway
              </button>
            </div>
          ) : null}
        </>
      ) : (
        <p className="text-content/70">Off. Your files stay as they are.</p>
      )}
      <div className="flex items-center gap-2">
        {onOpenSettings ? (
          <button type="button" onClick={onOpenSettings} className={LINK}>
            Settings
          </button>
        ) : null}
        {settings.gitBackup ? (
          <button
            type="button"
            disabled={busy || !status?.remote}
            onClick={() => void sync()}
            className={ACTION}
          >
            <CloudUpload aria-hidden className="size-3.5" />
            Push now
          </button>
        ) : null}
      </div>
    </section>
  );
}

/**
 * Sync status at the end of the Resources toolbar: the online copy when it is
 * on (L-578), else the last GitHub push (L-531). A click shows both.
 */
export function ResourceSyncButton({
  active,
  onOpenSettings,
}: {
  active: boolean;
  onOpenSettings?: () => void;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const record = useSyncRecord();
  const { gitBackup } = useResourceSettings();
  const space = useCloudSpace("resources", active);
  const online = useCloudLabel(space);
  const gitError = gitBackup ? record.lastError : undefined;
  const problem = (space.on && space.error) || gitError;
  const label = space.on
    ? space.syncing || space.error || !gitError
      ? online
      : "Backup issue"
    : gitError
      ? "Backup issue"
      : gitBackup && record.lastPushAt
        ? `Backed up ${TIME.format(record.lastPushAt)}`
        : "Sync";

  return (
    <>
      <button
        ref={anchor}
        type="button"
        aria-label={`Sync: ${label}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={problem || undefined}
        onClick={() => setOpen((value) => !value)}
        className={`flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] outline-none transition-[background-color,border-color,color,transform] duration-150 focus-visible:ring-1 focus-visible:ring-accent active:scale-96 ${
          problem
            ? "border-red-400/40 bg-red-500/10 text-red-300"
            : "border-content/10 bg-content/5 text-content/70 hover:text-content"
        }`}
      >
        {space.syncing ? (
          <LoaderCircle
            aria-hidden
            className="size-3.5 motion-safe:animate-spin"
          />
        ) : problem ? (
          <CircleAlert aria-hidden className="size-3.5" />
        ) : (
          <Cloud aria-hidden className="size-3.5" strokeWidth={1.75} />
        )}
        <span className="hidden tabular-nums lg:inline">{label}</span>
      </button>
      {open ? (
        <Popover
          anchor={anchor}
          side="bottom"
          align="end"
          width={300}
          firm
          onDismiss={() => setOpen(false)}
          className="flex flex-col gap-3 p-3 text-[12px]"
        >
          <OnlineSection onLeave={() => setOpen(false)} />
          <GitSection
            onOpenSettings={
              onOpenSettings
                ? () => {
                    setOpen(false);
                    onOpenSettings();
                  }
                : undefined
            }
          />
        </Popover>
      ) : null}
    </>
  );
}
