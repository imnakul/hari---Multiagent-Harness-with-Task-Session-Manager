import * as SecureStore from "expo-secure-store";
import Storage from "expo-sqlite/kv-store";
import { useSyncExternalStore } from "react";

import { cloudKeys, readCode, type CloudKeys, type LockedRecord } from "./cloudCrypto";
import { CLOUD_SPACES, type CloudSpace } from "./cloudSpaces";
import { oneAtATime, tradeRecords } from "./trade";

/*
 * Fork (Hari, L-565, L-578): the phone's one connection to the user's own
 * Convex project. Features plug into it (cloudSpaces.ts), so they stay up to
 * date while the computer is off. Records are locked here first
 * (cloudCrypto.ts). The computer does the same in `src-tauri/src/cloud_sync`;
 * the server is in `cloud/sync`.
 */

// Learn came first, so a phone linked back then stays linked.
const LINK = "hari.learn-cloud";
const syncedKey = (space: string): string =>
  space === "learn" ? "hari.learn-cloud.synced" : `hari.cloud.synced.${space}`;
const TIMEOUT_MS = 60_000;
/** One part of a file on a slow line. */
const FILE_TIMEOUT_MS = 180_000;
/** The server refuses more than this in one record. */
const DATA_MAX = 700_000;

type Link = { url: string; code: string; copy: string };
type OpenLink = Link & { keys: CloudKeys };

export type CloudSpaceState = { syncedAt: number | null; syncing: boolean; error: string };

export type CloudSyncState = {
  /** False until secure storage was read once. */
  ready: boolean;
  on: boolean;
  url: string;
  /** Trouble with the link itself, or why it was turned off. */
  error: string;
  /** By feature id. */
  spaces: Readonly<Record<string, CloudSpaceState>>;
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

const OFF: CloudSyncState = { ready: false, on: false, url: "", error: "", spaces: {} };
const IDLE: CloudSpaceState = { syncedAt: null, syncing: false, error: "" };

let state = OFF;
let link: OpenLink | null = null;
let loading: Promise<void> | null = null;
/** Per feature: its sync, one at a time. */
const turns = new Map<string, () => Promise<void>>();
const listeners = new Set<() => void>();

function set(next: Partial<CloudSyncState>): void {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

function setSpace(id: string, next: Partial<CloudSpaceState>): void {
  set({ spaces: { ...state.spaces, [id]: { ...spaceState(state, id), ...next } } });
}

export const getCloudSync = (): CloudSyncState => state;

export const spaceState = (cloud: CloudSyncState, id: string): CloudSpaceState => cloud.spaces[id] ?? IDLE;

export function useCloudSync(): CloudSyncState {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, getCloudSync);
}

const why = (reason: unknown): string => (reason instanceof Error ? reason.message : String(reason));

function openLink(stored: Link): OpenLink {
  const code = readCode(stored.code);
  if (!code) throw new Error("The saved recovery code can’t be read. Turn sync off and link again.");
  return { ...stored, keys: cloudKeys(code) };
}

/** Reads the link from the phone's secure storage, once. */
export function loadCloudSync(): Promise<void> {
  loading ??= (async () => {
    try {
      const stored = await SecureStore.getItemAsync(LINK);
      if (stored) link = openLink(JSON.parse(stored) as Link);
      const spaces = Object.fromEntries(
        CLOUD_SPACES.map(({ id }) => [
          id,
          { ...IDLE, syncedAt: link ? Number(Storage.getItemSync(syncedKey(id))) || null : null },
        ]),
      );
      set({ ready: true, on: link !== null, url: link?.url ?? "", spaces });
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

type Answer = { status: number; data: Uint8Array };

async function send(url: string, path: string, token: string, body: object, timeout: number): Promise<Answer> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeout);
  try {
    const response = await fetch(`${url}/${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: abort.signal,
    });
    return { status: response.status, data: new Uint8Array(await response.arrayBuffer()) };
  } catch {
    throw new CloudFault("later", "Couldn’t reach Convex. Hari tries again when you’re online.");
  } finally {
    clearTimeout(timer);
  }
}

function readAnswer({ data }: Answer): Record<string, unknown> | null {
  try {
    const reply: unknown = JSON.parse(new TextDecoder().decode(data));
    return typeof reply === "object" && reply !== null ? (reply as Record<string, unknown>) : null;
  } catch {
    // Not from Hari's own functions; the status says enough.
    return null;
  }
}

/** Why Convex didn't do what was asked. */
function readFault({ status }: Answer, error: unknown): CloudFault {
  if (status === 404 && error === "missing") {
    return new CloudFault("missing", "There’s no online copy with this recovery code.");
  }
  if ((status === 401 || status === 403) && error === "code") {
    return new CloudFault("code", "This online copy opens with a different recovery code.");
  }
  if (status === 404) {
    return new CloudFault(
      "other",
      "Your Convex project doesn’t have Hari’s newest functions yet. On your computer, run npm run deploy in cloud/sync.",
    );
  }
  if (status === 429 || status >= 500) {
    return new CloudFault("later", `Convex couldn’t answer just now (${status}). Hari tries again by itself.`);
  }
  return new CloudFault("other", `Convex refused the request (${status}).`);
}

async function post(url: string, path: string, token: string, body: object): Promise<Record<string, unknown>> {
  const answer = await send(url, path, token, body, TIMEOUT_MS);
  const read = readAnswer(answer);
  if (answer.status === 200 && read) return read;
  throw readFault(answer, read?.error);
}

/** One file, or one part of a large one, from the online copy. Null when it isn't there or sync is off. */
export async function readCloudFile(id: string): Promise<Uint8Array | null> {
  await loadCloudSync();
  if (!link) return null;
  const { url, keys } = link;
  const key = keys.fileKey(id);
  const answer = await send(url, "file/get", keys.token, { key }, FILE_TIMEOUT_MS);
  if (answer.status === 200) return keys.unlockFile(key, answer.data);
  const error = readAnswer(answer)?.error;
  if (answer.status === 404 && error === "file") return null;
  throw readFault(answer, error);
}

async function run(target: OpenLink, space: CloudSpace): Promise<void> {
  // Learn keeps its first address, which every project set up for it has.
  const [path, extra] = space.id === "learn" ? ["learn/sync", {}] : ["sync", { space: space.id }];
  await tradeRecords(
    space,
    `cloud:${target.copy}`,
    async (since, records) => {
      // The features' own limits are lower; one odd record mustn't stop the rest.
      const locked = records.map(target.keys.lock).filter(({ data }) => data.length <= DATA_MAX);
      const reply = (await post(target.url, path, target.keys.token, {
        ...extra,
        copy: target.copy,
        since: since ?? 0,
        records: locked,
      })) as { records: LockedRecord[]; rev: number; more: boolean };
      // Turned off while the request was away.
      if (link !== target) return null;
      const opened = reply.records.flatMap((record) => target.keys.unlock(record) ?? []);
      if (opened.length < reply.records.length) {
        console.warn(`Online sync (${space.id}): skipped records it couldn't unlock`);
      }
      return { records: opened, rev: reply.rev, more: reply.more };
    },
    space.waitsForOthers,
  );
}

async function forgetLink(): Promise<void> {
  link = null;
  await SecureStore.deleteItemAsync(LINK);
  for (const { id } of CLOUD_SPACES) Storage.removeItemSync(syncedKey(id));
}

async function attempt(space: CloudSpace): Promise<void> {
  const target = link;
  if (!target) return;
  setSpace(space.id, { syncing: true, error: "" });
  try {
    await run(target, space);
    if (link !== target) return;
    const syncedAt = Date.now();
    Storage.setItemSync(syncedKey(space.id), String(syncedAt));
    setSpace(space.id, { syncing: false, syncedAt });
  } catch (reason) {
    if (link !== target) return;
    if (reason instanceof CloudFault && reason.kind === "missing") {
      // Deleted from another device: everything stays here, unsynced.
      await forgetLink();
      const error = "The online copy was deleted, so sync is off. Everything is still on this phone.";
      set({ on: false, url: "", error, spaces: {} });
      return;
    }
    setSpace(space.id, { syncing: false, error: why(reason) });
    throw reason;
  }
}

/**
 * Syncs one feature with the online copy, when there is one. One at a time: a
 * call during its sync waits for the one after it, which includes everything
 * saved until now.
 */
export function syncCloudSpace(space: CloudSpace): Promise<void> {
  const turn = turns.get(space.id) ?? oneAtATime(() => attempt(space));
  turns.set(space.id, turn);
  return turn();
}

/** Syncs every feature. How each went shows in its state; one that fails doesn't stop the rest. */
export async function syncCloud(): Promise<void> {
  await Promise.allSettled(CLOUD_SPACES.map(syncCloudSpace));
}

/** Links this phone to the online copy a recovery code opens. */
export async function connectCloudSync(address: string, typed: string): Promise<void> {
  const url = cleanUrl(address);
  if (!url) throw new Error("Use your Convex project’s address, like https://happy-otter-123.convex.site");
  const code = readCode(typed);
  if (!code) throw new Error("This recovery code isn’t complete, or has a wrong character.");
  const keys = cloudKeys(code);
  const { copy } = await post(url, "learn/open", keys.token, { create: false });
  if (typeof copy !== "string") throw new Error("Convex sent an answer Hari can’t read.");
  const next: Link = { url, code: typed.trim(), copy };
  await SecureStore.setItemAsync(LINK, JSON.stringify(next), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  link = { ...next, keys };
  set({ ready: true, on: true, url, error: "", spaces: {} });
  // Linked either way; how the first sync went shows in the status.
  await syncCloud();
}

/** Turns sync off on this phone. Everything stays here and online. */
export async function disconnectCloudSync(): Promise<void> {
  await forgetLink();
  set({ on: false, url: "", error: "", spaces: {} });
}

/** Tests only. */
export function resetCloudSync(): void {
  state = OFF;
  link = null;
  loading = null;
  turns.clear();
}
