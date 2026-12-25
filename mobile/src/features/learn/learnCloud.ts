import * as SecureStore from "expo-secure-store";
import Storage from "expo-sqlite/kv-store";
import { useSyncExternalStore } from "react";

import { cloudKeys, readCode, type CloudKeys, type LockedRecord } from "./cloudCrypto";
import { applyReply, changesAfter, readCursor } from "./learnDb";
import { showSynced } from "./learnStore";

/*
 * Fork (Hari, L-565): trades Learn's changes with the user's own Convex
 * project, so the phone stays up to date while the computer is off. Records
 * are locked here first (cloudCrypto.ts). The computer does the same in
 * `src-tauri/src/learn_cloud.rs`; the server is in `cloud/learn`.
 */

const LINK = "hari.learn-cloud";
const SYNCED_AT = "hari.learn-cloud.synced";
const TIMEOUT_MS = 60_000;
/** The server refuses more than this in one record. */
const DATA_MAX = 700_000;

type Link = { url: string; code: string; copy: string };
type OpenLink = Link & { keys: CloudKeys };

export type LearnCloudState = {
  /** False until secure storage was read once. */
  ready: boolean;
  on: boolean;
  url: string;
  syncedAt: number | null;
  syncing: boolean;
  error: string;
};

type FaultKind = "missing" | "code" | "later" | "other";

/** `later` is worth trying again by itself. */
export class CloudFault extends Error {
  constructor(
    readonly kind: FaultKind,
    message: string,
  ) {
    super(message);
  }
}

const OFF: LearnCloudState = { ready: false, on: false, url: "", syncedAt: null, syncing: false, error: "" };

let state = OFF;
let link: OpenLink | null = null;
let loading: Promise<void> | null = null;
let running: Promise<void> | null = null;
let again: Promise<void> | null = null;
const listeners = new Set<() => void>();

function set(next: Partial<LearnCloudState>): void {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

export const getLearnCloud = (): LearnCloudState => state;

export function useLearnCloud(): LearnCloudState {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, getLearnCloud);
}

const why = (reason: unknown): string => (reason instanceof Error ? reason.message : String(reason));

function openLink(stored: Link): OpenLink {
  const code = readCode(stored.code);
  if (!code) throw new Error("The saved recovery code can’t be read. Turn sync off and link again.");
  return { ...stored, keys: cloudKeys(code) };
}

/** Reads the link from the phone's secure storage, once. */
export function loadLearnCloud(): Promise<void> {
  loading ??= (async () => {
    try {
      const stored = await SecureStore.getItemAsync(LINK);
      if (stored) link = openLink(JSON.parse(stored) as Link);
      const syncedAt = Number(Storage.getItemSync(SYNCED_AT)) || null;
      set({ ready: true, on: link !== null, url: link?.url ?? "", syncedAt: link ? syncedAt : null });
    } catch (reason) {
      // Tried again the next time, as storage can be locked right after a restart.
      loading = null;
      set({ ready: true, error: why(reason) });
    }
  })();
  return loading;
}

/** What the computer's code holds, or null for any other code. */
export function readCloudLink(text: string): { url: string; code: string } | null {
  const [mark, url, code, ...rest] = text.trim().split(/\s+/);
  return mark === "harilearn1" && url && code && !rest.length ? { url, code } : null;
}

/** Convex's own address for requests, from either one its dashboard shows; null for anything else. */
export function cleanUrl(text: string): string | null {
  const name = /^(?:https:\/\/)?([a-z0-9-]+(?:\.[a-z0-9-]+)?)\.convex\.(?:site|cloud)\/?$/.exec(text.trim())?.[1];
  return name ? `https://${name}.convex.site` : null;
}

async function post(url: string, path: string, token: string, body: object): Promise<Record<string, unknown>> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  let status: number;
  let text: string;
  try {
    const response = await fetch(`${url}/learn/${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: abort.signal,
    });
    status = response.status;
    text = await response.text();
  } catch {
    throw new CloudFault("later", "Couldn’t reach Convex. Hari tries again when you’re online.");
  } finally {
    clearTimeout(timer);
  }
  let reply: unknown = null;
  try {
    reply = JSON.parse(text);
  } catch {
    // Not from Learn's own functions; the status says enough.
  }
  const read = typeof reply === "object" && reply !== null ? (reply as Record<string, unknown>) : null;
  if (status === 200 && read) return read;
  if (status === 404 && read?.error === "missing") {
    throw new CloudFault("missing", "There’s no online copy with this recovery code.");
  }
  if ((status === 401 || status === 403) && read?.error === "code") {
    throw new CloudFault("code", "This online copy opens with a different recovery code.");
  }
  if (status === 404) throw new CloudFault("other", "This Convex project isn’t set up for Learn sync yet.");
  if (status === 429 || status >= 500) {
    throw new CloudFault("later", `Convex couldn’t answer just now (${status}). Hari tries again by itself.`);
  }
  throw new CloudFault("other", `Convex refused the request (${status}).`);
}

async function run(target: OpenLink): Promise<void> {
  const cursorName = `cloud:${target.copy}`;
  for (;;) {
    const cursor = readCursor(cursorName);
    const { records, last } = changesAfter(cursor.pushed);
    // Learn's own limit is lower; one odd record mustn't stop the rest.
    const locked = records.map(target.keys.lock).filter(({ data }) => data.length <= DATA_MAX);
    const reply = (await post(target.url, "sync", target.keys.token, {
      copy: target.copy,
      since: cursor.pulled ?? 0,
      records: locked,
    })) as { records: LockedRecord[]; rev: number; more: boolean };
    // Turned off while the request was away.
    if (link !== target) return;
    const opened = reply.records.flatMap((record) => target.keys.unlock(record) ?? []);
    if (opened.length < reply.records.length) console.warn("Learn sync: skipped records it couldn't unlock");
    const { taken, pending } = applyReply(cursorName, last, { records: opened, rev: reply.rev });
    showSynced(taken);
    if (!reply.more && !pending) return;
  }
}

async function forgetLink(): Promise<void> {
  link = null;
  await SecureStore.deleteItemAsync(LINK);
  Storage.removeItemSync(SYNCED_AT);
}

async function attempt(): Promise<void> {
  const target = link;
  if (!target) return;
  set({ syncing: true, error: "" });
  try {
    await run(target);
    if (link !== target) return;
    const syncedAt = Date.now();
    Storage.setItemSync(SYNCED_AT, String(syncedAt));
    set({ syncing: false, syncedAt });
  } catch (reason) {
    if (link !== target) return;
    if (reason instanceof CloudFault && reason.kind === "missing") {
      // Deleted from another device: everything stays here, unsynced.
      await forgetLink();
      const error = "The online copy was deleted, so sync is off. Everything is still on this phone.";
      set({ on: false, url: "", syncedAt: null, syncing: false, error });
      return;
    }
    set({ syncing: false, error: why(reason) });
    throw reason;
  }
}

/**
 * Syncs with the online copy, when there is one. One at a time: a call during
 * a sync waits for the one after it, which includes everything saved until now.
 */
export function syncLearnCloud(): Promise<void> {
  if (!running) {
    running = attempt().finally(() => {
      running = null;
    });
    return running;
  }
  again ??= running
    .catch(() => undefined)
    .then(() => {
      again = null;
      return syncLearnCloud();
    });
  return again;
}

/** Links this phone to the online copy a recovery code opens. */
export async function connectLearnCloud(address: string, typed: string): Promise<void> {
  const url = cleanUrl(address);
  if (!url) throw new Error("Use your Convex project’s address, like https://happy-otter-123.convex.site");
  const code = readCode(typed);
  if (!code) throw new Error("This recovery code isn’t complete, or has a wrong character.");
  const keys = cloudKeys(code);
  const { copy } = await post(url, "open", keys.token, { create: false });
  if (typeof copy !== "string") throw new Error("Convex sent an answer Hari can’t read.");
  const next: Link = { url, code: typed.trim(), copy };
  await SecureStore.setItemAsync(LINK, JSON.stringify(next), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  link = { ...next, keys };
  set({ ready: true, on: true, url, syncedAt: null, syncing: false, error: "" });
  // Linked either way; how the first sync went shows in the status.
  await syncLearnCloud().catch(() => undefined);
}

/** Turns sync off on this phone. Everything stays here and online. */
export async function disconnectLearnCloud(): Promise<void> {
  await forgetLink();
  set({ on: false, url: "", syncedAt: null, syncing: false, error: "" });
}

/** Tests only. */
export function resetLearnCloud(): void {
  state = OFF;
  link = null;
  loading = null;
  running = null;
  again = null;
}
