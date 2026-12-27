import { useSyncExternalStore } from "react";

import type { SyncRecord } from "@/features/cloud/cloudCrypto";
import { recordDb } from "@/features/cloud/recordDb";
import type { SyncSource } from "@/features/cloud/trade";

import { cleanTags, parseResourceItem, type Resource } from "./shared/resourceModel";

/*
 * Fork (Hari, L-579): the Resources library as the phone keeps it: every item
 * with its notes and comments, in a database of its own, so the list works
 * offline. Files are apart (resourceFiles.ts). The computer's side is
 * `src-tauri/src/resource_cloud.rs`.
 */

const KIND = "resources/item";

/** What a record holds. Only the parts the phone changes are named; the rest goes back as it came. */
type Stored = { item: Record<string, unknown>; notes: string };

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function readStored(json: string): Stored | null {
  try {
    const value: unknown = JSON.parse(json);
    if (!isObject(value) || !isObject(value.item)) return null;
    return { item: value.item, notes: typeof value.notes === "string" ? value.notes : "" };
  } catch {
    return null;
  }
}

type Comment = { id: string; at?: unknown };
const commentsOf = ({ item }: Stored): Comment[] =>
  (Array.isArray(item.comments) ? item.comments : []).filter(
    (comment): comment is Comment => isObject(comment) && typeof comment.id === "string",
  );

/** The newer item, with the comments only the other one has; null when it has none. As the computer does. */
export function joinComments(newer: string, other: string): string | null {
  const [first, second] = [readStored(newer), readStored(other)];
  if (!first || !second) return null;
  const comments = commentsOf(first);
  const known = new Set(comments.map(({ id }) => id));
  const extra = commentsOf(second).filter(({ id }) => !known.has(id));
  if (!extra.length) return null;
  const at = (comment: Comment): number => (typeof comment.at === "number" ? comment.at : 0);
  first.item.comments = [...comments, ...extra].sort((a, b) => at(a) - at(b));
  return JSON.stringify(first);
}

const db = recordDb("hari-resources.db", joinComments);
/** Tests only. */
export const closeResourceDb = db.close;

export type ResourceState = {
  /** Why the phone's own copy couldn't be read. */
  error: string;
  /** Newest first. */
  items: readonly Resource[];
};

type Held = { resource: Resource; json: string };

let held: Map<string, Held> | null = null;
let state: ResourceState = { error: "", items: [] };
const listeners = new Set<() => void>();
const writeListeners = new Set<() => void>();

function take(into: Map<string, Held>, record: SyncRecord): void {
  const stored = record.deleted || record.kind !== KIND ? null : readStored(record.json);
  const item = stored && parseResourceItem(stored.item);
  if (item) into.set(item.id, { resource: { ...item, notes: stored.notes, dir: null }, json: record.json });
  else into.delete(record.id);
}

function publish(next: Map<string, Held>, error = ""): void {
  held = next;
  const items = [...next.values()].map(({ resource }) => resource);
  state = { error, items: items.sort((a, b) => b.updatedAt - a.updatedAt) };
  for (const listener of listeners) listener();
}

/** Reads the phone's copy, the first time or again after a failure. */
export function loadResources(): void {
  const next = new Map<string, Held>();
  let error = "";
  try {
    for (const record of db.readRecords()) take(next, record);
  } catch (reason) {
    error = reason instanceof Error ? reason.message : String(reason);
  }
  publish(next, error);
}

export function getResources(): ResourceState {
  if (!held) loadResources();
  return state;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const useResources = (): ResourceState => useSyncExternalStore(subscribe, getResources);

/** Called after each change made here, to send it on. */
export function onResourceWrite(listener: () => void): () => void {
  writeListeners.add(listener);
  return () => {
    writeListeners.delete(listener);
  };
}

function write(id: string, json: string | null, now: number): void {
  const { error } = getResources();
  // Without the saved records on screen, a write could bury them.
  if (error) throw new Error(error);
  db.writeRecords([{ kind: KIND, id, json }], now);
  const next = new Map(held);
  take(next, { kind: KIND, id, json: json ?? "{}", updatedAt: now, deleted: json === null });
  publish(next);
  for (const listener of writeListeners) listener();
}

/** Saves an item's notes or tags on the phone, then shows them. Throws when it couldn't. */
export function editResource(id: string, change: { notes?: string; tags?: readonly string[] }): void {
  getResources();
  const before = held?.get(id);
  const stored = before && readStored(before.json);
  if (!stored) throw new Error("This item was deleted.");
  const now = Math.max(Date.now(), before.resource.updatedAt + 1);
  const next: Stored = {
    item: { ...stored.item, ...(change.tags ? { tags: cleanTags(change.tags) } : {}), updatedAt: now },
    notes: change.notes ?? stored.notes,
  };
  write(id, JSON.stringify(next), now);
}

/** Deletes an item here and, once synced, on every other device. The computer keeps it in its trash. */
export function deleteResource(id: string): void {
  write(id, null, Date.now());
}

/** What syncing needs of Resources, over the phone link and online alike. */
export const resourceSource: SyncSource = {
  readCursor: db.readCursor,
  changesAfter: db.changesAfter,
  applyReply: db.applyReply,
  readsFirst: true,
  showSynced(records) {
    if (!records.length) return;
    getResources();
    const next = new Map(held);
    for (const record of records) take(next, record);
    publish(next, state.error);
  },
};

/** Tests only. */
export function resetResources(): void {
  held = null;
  state = { error: "", items: [] };
  db.close();
}
