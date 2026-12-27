import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useState } from "react";
import {
  RESOURCES_CHANGED_EVENT,
  getResourceState,
  loadResources,
} from "./resourceStore";
import {
  duePushTime,
  loadResourceSettings,
  loadSyncRecord,
  updateSyncRecord,
} from "./resourceSettings";

/**
 * Git sync for Resources (fork, L-531): every change is committed a moment
 * after it happens, pushes run at the owner's daily times (a missed one runs
 * at the next start), and Push now does both at once. Git uses the
 * computer's own sign-in; Hari stores no token.
 */

export type GitStatus = {
  installed: boolean;
  repo: boolean;
  branch: string | null;
  remote: string | null;
  ahead: number;
  changed: number;
  lastCommit: string | null;
};

export const COMMIT_DELAY_MS = 15_000;
const CHECK_EVERY_MS = 60_000;
const LOCK_KEY = "monocode.resources.syncLock";
const LOCK_MS = 120_000;

/** Thrown when the remote is public and the owner has not said push anyway. */
export class PublicRepoError extends Error {
  constructor(readonly remote: string) {
    super("This GitHub repository is public. Anyone could see your Resources.");
    this.name = "PublicRepoError";
  }
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function root(): Promise<string> {
  const current = getResourceState().root;
  if (current) return current;
  await loadResources();
  const loaded = getResourceState().root;
  if (!loaded) throw new Error("The Resources folder could not be opened.");
  return loaded;
}

/** One window at a time runs git: a short lease in local storage. */
function takeLock(now = Date.now()): boolean {
  try {
    const held = Number(localStorage.getItem(LOCK_KEY) ?? 0);
    if (held && now - held < LOCK_MS) return false;
    localStorage.setItem(LOCK_KEY, String(now));
    return true;
  } catch {
    return true;
  }
}

function releaseLock(): void {
  try {
    localStorage.removeItem(LOCK_KEY);
  } catch {
    // nothing to release
  }
}

async function locked<T>(work: () => Promise<T>): Promise<T> {
  if (!takeLock()) throw new Error("Another Hari window is syncing Resources.");
  try {
    return await work();
  } finally {
    releaseLock();
  }
}

export async function gitStatus(): Promise<GitStatus> {
  return invoke<GitStatus>("resources_git_status", { root: await root() });
}

export async function setRemote(url: string): Promise<GitStatus> {
  updateSyncRecord({ publicOk: undefined, lastError: undefined });
  return invoke<GitStatus>("resources_git_set_remote", {
    root: await root(),
    url,
  });
}

/** Commits what changed; false when nothing had. */
export async function commitNow(reason = "Update resources"): Promise<boolean> {
  const committed = await invoke<boolean>("resources_git_commit", {
    root: await root(),
    message: reason,
  });
  if (committed)
    updateSyncRecord({ lastCommitAt: Date.now(), lastError: undefined });
  return committed;
}

/**
 * Commits and pushes. A public GitHub repo stops here with
 * `PublicRepoError` until `allowPublic` (the owner said push anyway).
 */
export async function pushNow(allowPublic = false): Promise<GitStatus> {
  return locked(async () => {
    try {
      const status = await gitStatus();
      if (!status.installed)
        throw new Error("Git is not installed on this computer.");
      if (!status.remote)
        throw new Error(
          "Add a GitHub repository in Settings → Resources first.",
        );
      const record = loadSyncRecord();
      if (!allowPublic && record.publicOk !== status.remote) {
        const isPublic = await invoke<boolean | null>(
          "resources_remote_is_public",
          {
            remote: status.remote,
          },
        ).catch(() => null);
        if (isPublic) throw new PublicRepoError(status.remote);
      }
      if (allowPublic) updateSyncRecord({ publicOk: status.remote });
      await commitNow("Sync resources");
      const pushed = await invoke<GitStatus>("resources_git_push", {
        root: await root(),
      });
      updateSyncRecord({ lastPushAt: Date.now(), lastError: undefined });
      return pushed;
    } catch (error) {
      if (!(error instanceof PublicRepoError))
        updateSyncRecord({ lastError: message(error) });
      throw error;
    }
  });
}

let commitTimer: ReturnType<typeof setTimeout> | null = null;
let started = false;

function scheduleCommit(): void {
  const { gitBackup, autoCommit } = loadResourceSettings();
  if (!gitBackup || !autoCommit) return;
  if (commitTimer) clearTimeout(commitTimer);
  commitTimer = setTimeout(() => {
    commitTimer = null;
    void locked(() => commitNow()).catch((error: unknown) => {
      const text = message(error);
      if (!/another hari window|not installed/i.test(text))
        updateSyncRecord({ lastError: text });
    });
  }, COMMIT_DELAY_MS);
}

async function pushIfDue(now = Date.now()): Promise<void> {
  const { gitBackup, pushTimes } = loadResourceSettings();
  if (!gitBackup || pushTimes.length === 0) return;
  if (duePushTime(pushTimes, loadSyncRecord().lastPushAt, now) === null) return;
  const status = await gitStatus().catch(() => null);
  if (!status?.installed || !status.remote) return;
  await pushNow().catch((error: unknown) => {
    if (error instanceof PublicRepoError)
      updateSyncRecord({
        lastError:
          "Scheduled push paused: the repository is public. Push now to confirm.",
      });
  });
}

/** Starts auto commit and the daily pushes for this window. Idempotent. */
export function startResourceSync(): () => void {
  if (started || typeof window === "undefined") return () => {};
  started = true;
  window.addEventListener(RESOURCES_CHANGED_EVENT, scheduleCommit);
  const first = setTimeout(() => void pushIfDue(), 20_000);
  const timer = setInterval(() => void pushIfDue(), CHECK_EVERY_MS);
  return () => {
    started = false;
    window.removeEventListener(RESOURCES_CHANGED_EVENT, scheduleCommit);
    clearTimeout(first);
    clearInterval(timer);
    if (commitTimer) clearTimeout(commitTimer);
  };
}

/** Git status for a status button or Settings, refreshed on demand. */
export function useGitStatus(enabled = true): {
  status: GitStatus | null;
  error: string | null;
  refresh: () => void;
} {
  const [status, setStatus] = useState<GitStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    gitStatus()
      .then((next) => {
        if (!cancelled) {
          setStatus(next);
          setError(null);
        }
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(message(reason));
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, revision]);
  return { status, error, refresh };
}
