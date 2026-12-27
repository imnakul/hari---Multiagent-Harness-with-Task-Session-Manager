import type { ReactNode } from "react";
import { Cloud, RefreshCw } from "../../../shared/ui/icons";
import { OPEN_CLOUD_SYNC_EVENT, runCloudSync, useCloudLabel, useCloudSpace } from "../model/cloudSync";

const BUTTON =
  "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md transition-[transform,color,background-color] duration-150 hover:bg-content/10 hover:text-content focus-visible:outline-2 focus-visible:outline-accent active:scale-[0.97] disabled:cursor-default";

export const openCloudSync = (): void => void window.dispatchEvent(new Event(OPEN_CLOUD_SYNC_EVENT));

/**
 * For a feature's own bar (fork, L-565, L-578): how fresh it is, and a sync on
 * click. While it doesn't sync, it opens the place in Settings that sets it up.
 */
export function CloudSyncButton({ space, active }: { space: string; active: boolean }): ReactNode {
  const status = useCloudSpace(space, active);
  const label = useCloudLabel(status);
  if (!status.on) {
    return (
      <button
        type="button"
        aria-label="Set up sync with your phone"
        title="Set up sync with your phone"
        onClick={openCloudSync}
        className={`${BUTTON} w-7 justify-center text-content/55`}
      >
        <Cloud aria-hidden className="size-3.5" strokeWidth={1.75} />
      </button>
    );
  }
  return (
    <button
      type="button"
      title={status.error || "Sync now"}
      disabled={status.syncing}
      onClick={() => void runCloudSync(space).catch(() => undefined)}
      className={`${BUTTON} px-2 text-[11px] tabular-nums ${status.error ? "text-amber-500" : "text-content/55"}`}
    >
      <RefreshCw
        aria-hidden
        className={`size-3.5 ${status.syncing ? "motion-safe:animate-spin" : ""}`}
        strokeWidth={1.75}
      />
      {label}
    </button>
  );
}
