import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState, useSyncExternalStore } from "react";
import { formatRelativeTime } from "../../inbox/model/githubTasks";
import { CLOUD_SPACES } from "./cloudSpaces";

/*
 * Online sync (fork, L-565, L-578): one connection to the user's own Convex
 * project that features plug into. The work is in `src-tauri/src/cloud_sync`;
 * this follows its status for Settings and the features' own bars.
 */

export type CloudSpaceStatus = {
  id: string;
  on: boolean;
  syncedAt: number | null;
  syncing: boolean;
  error: string;
};

export type CloudSyncStatus = {
  on: boolean;
  url: string;
  /** Trouble with the connection itself; a feature's own is on the feature. */
  error: string;
  spaces: CloudSpaceStatus[];
};

/** The recovery code, and the text a phone scans to link itself. */
export type CloudSyncCode = { code: string; link: string };

/** Asks the app to open Settings where online sync is set up. */
export const OPEN_CLOUD_SYNC_EVENT = "monocode:open-cloud-sync";

const STATUS_EVENT = "monocode://cloud-sync";
const FRESH_MS = 60_000;
const OFF: CloudSyncStatus = { on: false, url: "", error: "", spaces: [] };

let status = OFF;
let started = false;
const listeners = new Set<() => void>();

function set(next: CloudSyncStatus): void {
  status = next;
  for (const listener of listeners) listener();
}

function start(): void {
  if (started || !isTauri()) return;
  started = true;
  listen<CloudSyncStatus>(STATUS_EVENT, ({ payload }) => set(payload)).catch(() => undefined);
  invoke<CloudSyncStatus>("cloud_sync_status")
    .then(set)
    .catch(() => undefined);
}

export function getCloudSync(): CloudSyncStatus {
  return status;
}

export function useCloudSync(): CloudSyncStatus {
  useEffect(start, []);
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, getCloudSync);
}

/** One feature's part of the status. Off when it doesn't sync here. */
export function spaceStatus(cloud: CloudSyncStatus, id: string): CloudSpaceStatus {
  const found = cloud.spaces.find((space) => space.id === id);
  const off = { id, on: false, syncedAt: null, syncing: false, error: "" };
  if (!found) return off;
  return { ...found, on: cloud.on && found.on, error: found.error || (found.on ? cloud.error : "") };
}

async function prepare(ids: readonly string[]): Promise<void> {
  for (const space of CLOUD_SPACES) if (ids.includes(space.id)) await space.prepare?.();
}

/**
 * With a code, opens the online copy it belongs to; without one, starts a new
 * copy. `spaces` are the features that sync from the start.
 */
export async function connectCloudSync(url: string, code: string | null, spaces: readonly string[]): Promise<void> {
  await prepare(spaces);
  await invoke("cloud_sync_connect", { url, code, spaces });
}

export async function setCloudSpace(space: string, on: boolean): Promise<void> {
  if (on) await prepare([space]);
  await invoke("cloud_sync_set_space", { space, on });
}

export const readCloudCode = (): Promise<CloudSyncCode> => invoke("cloud_sync_code");

/** Syncs one feature, or all of them. How it went arrives with the status. */
export const runCloudSync = (space: string | null = null): Promise<void> => invoke("cloud_sync_run", { space });

export const disconnectCloudSync = (erase: boolean): Promise<void> => invoke("cloud_sync_disconnect", { erase });

/** Coming back to a feature brings in what other devices did meanwhile. */
export function refreshCloudSpace(id: string, now = Date.now()): void {
  const space = spaceStatus(status, id);
  if (!space.on || space.syncing || now - (space.syncedAt ?? 0) < FRESH_MS) return;
  runCloudSync(id).catch(() => undefined);
}

/** One feature's status, kept fresh while its page is the active one. */
export function useCloudSpace(id: string, active: boolean): CloudSpaceStatus {
  const space = spaceStatus(useCloudSync(), id);
  useEffect(() => {
    if (!active || !space.on) return;
    const refresh = (): void => refreshCloudSpace(id);
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [id, active, space.on]);
  return space;
}

export function cloudLabel({ syncing, error, syncedAt }: CloudSpaceStatus, now: number): string {
  if (syncing) return "Syncing…";
  if (error) return "Couldn’t sync";
  if (!syncedAt) return "Not synced yet";
  if (now - syncedAt < FRESH_MS) return "Synced just now";
  return `Synced ${formatRelativeTime(new Date(syncedAt).toISOString(), now)}`;
}

/** The label, kept right while the page stays open. */
export function useCloudLabel(space: CloudSpaceStatus): string {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!space.on) return;
    const timer = window.setInterval(() => setTick((tick) => tick + 1), 30_000);
    return () => window.clearInterval(timer);
  }, [space.on]);
  return cloudLabel(space, Date.now());
}
