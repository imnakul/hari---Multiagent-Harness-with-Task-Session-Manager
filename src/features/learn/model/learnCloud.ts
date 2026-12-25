import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState, useSyncExternalStore } from "react";
import { formatRelativeTime } from "../../inbox/model/githubTasks";

/*
 * Learn's online copy in the user's own Convex project. The work is in
 * `learn_cloud.rs`; this follows its status for Settings and Learn.
 */

export type LearnCloudStatus = {
  on: boolean;
  url: string;
  syncedAt: number | null;
  syncing: boolean;
  error: string;
};

/** The recovery code, and the text a phone scans to link itself. */
export type LearnCloudCode = { code: string; link: string };

const STATUS_EVENT = "monocode://learn-cloud";
const FRESH_MS = 60_000;
const OFF: LearnCloudStatus = { on: false, url: "", syncedAt: null, syncing: false, error: "" };

let status = OFF;
let started = false;
const listeners = new Set<() => void>();

function set(next: LearnCloudStatus): void {
  status = next;
  for (const listener of listeners) listener();
}

function start(): void {
  if (started || !isTauri()) return;
  started = true;
  listen<LearnCloudStatus>(STATUS_EVENT, ({ payload }) => set(payload)).catch(() => undefined);
  invoke<LearnCloudStatus>("learn_cloud_status")
    .then(set)
    .catch(() => undefined);
}

export function getLearnCloud(): LearnCloudStatus {
  return status;
}

export function useLearnCloud(): LearnCloudStatus {
  useEffect(start, []);
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, getLearnCloud);
}

/** With a code, opens the online copy it belongs to; without one, starts a new copy. */
export const connectLearnCloud = (url: string, code: string | null): Promise<void> =>
  invoke("learn_cloud_connect", { url, code });

export const readLearnCloudCode = (): Promise<LearnCloudCode> => invoke("learn_cloud_code");

/** How it went arrives with the status. */
export const syncLearnCloud = (): Promise<void> => invoke("learn_cloud_sync");

export const disconnectLearnCloud = (erase: boolean): Promise<void> =>
  invoke("learn_cloud_disconnect", { erase });

/** Coming back to Learn brings in what other devices did meanwhile. */
export function refreshLearnCloud(now = Date.now()): void {
  if (!status.on || status.syncing || now - (status.syncedAt ?? 0) < FRESH_MS) return;
  syncLearnCloud().catch(() => undefined);
}

export function cloudLabel({ syncing, error, syncedAt }: LearnCloudStatus, now: number): string {
  if (syncing) return "Syncing…";
  if (error) return "Couldn’t sync";
  if (!syncedAt) return "Not synced yet";
  if (now - syncedAt < FRESH_MS) return "Synced just now";
  return `Synced ${formatRelativeTime(new Date(syncedAt).toISOString(), now)}`;
}

/** The label, kept right while the page stays open. */
export function useCloudLabel(cloud: LearnCloudStatus): string {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!cloud.on) return;
    const timer = window.setInterval(() => setTick((tick) => tick + 1), 30_000);
    return () => window.clearInterval(timer);
  }, [cloud.on]);
  return cloudLabel(cloud, Date.now());
}
