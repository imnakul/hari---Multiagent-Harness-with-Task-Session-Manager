import Storage from "expo-sqlite/kv-store";
import { useSyncExternalStore } from "react";

import type { Attachment } from "./attachments";

// Fork (Hari, L-505): messages written to a chat while the computer can't be
// reached. They wait on the phone, kept across restarts, and go to the
// computer they were written for in the order they were written once it is
// back. A message that fails stays, with why, until it is retried or removed,
// and holds back the ones after it so they don't overtake it.

export type OutboxItem = {
  id: string;
  /** The paired computer's fingerprint: a message only goes to its own computer. */
  desktop: string;
  conversationId: string;
  text: string;
  attachments: Attachment[];
  createdAt: number;
  /** Why the last try failed; the item waits for Retry. */
  error?: string;
};

const STORE_KEY = "hari.outbox.v1";

let items: OutboxItem[] | null = null;
const listeners = new Set<() => void>();
// Writes are chained so an older list never lands after a newer one.
let writing: Promise<void> = Promise.resolve();

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function isItem(value: unknown): value is OutboxItem {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.desktop === "string" &&
    typeof value.conversationId === "string" &&
    typeof value.text === "string" &&
    typeof value.createdAt === "number" &&
    Array.isArray(value.attachments) &&
    value.attachments.every(
      (file) =>
        isRecord(file) &&
        typeof file.name === "string" &&
        typeof file.mimeType === "string" &&
        typeof file.data === "string",
    )
  );
}

function load(): OutboxItem[] {
  if (items) return items;
  try {
    const raw = Storage.getItemSync(STORE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    items = Array.isArray(parsed) ? parsed.filter(isItem) : [];
  } catch {
    // An unreadable list is dropped rather than blocking every send after it.
    items = [];
  }
  return items;
}

function save(next: OutboxItem[]) {
  items = next;
  listeners.forEach((listener) => listener());
  const raw = JSON.stringify(next);
  writing = writing
    .then(() => (next.length ? Storage.setItem(STORE_KEY, raw) : Storage.removeItem(STORE_KEY)))
    .catch(() => {
      // Still held in memory for this run; only a restart before it sends loses it.
    });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Holds a message until its computer is back. */
export function enqueueMessage(
  desktop: string,
  conversationId: string,
  text: string,
  attachments: Attachment[],
): void {
  const createdAt = Date.now();
  save([
    ...load(),
    {
      id: `${createdAt}:${Math.random().toString(36).slice(2, 8)}`,
      desktop,
      conversationId,
      text,
      // Thumbnails' phone paths may be gone after a restart; the bytes go.
      attachments: attachments.map(({ preparing: _preparing, ...file }) => file),
      createdAt,
    },
  ]);
}

export function removeQueuedMessage(id: string): void {
  save(load().filter((item) => item.id !== id));
}

/** Clears the failure, so the next flush tries it again. */
export function retryQueuedMessage(id: string): void {
  save(load().map((item) => (item.id === id ? { ...item, error: undefined } : item)));
}

const EMPTY: OutboxItem[] = [];
let snapshotKey = "";
let snapshotSource: OutboxItem[] | null = null;
let snapshot: OutboxItem[] = EMPTY;

function select(desktop: string | undefined, conversationId: string | undefined): OutboxItem[] {
  const all = load();
  const key = `${desktop}\n${conversationId ?? ""}`;
  // The same array while nothing changed, as useSyncExternalStore needs.
  if (snapshotSource === all && snapshotKey === key) return snapshot;
  snapshotSource = all;
  snapshotKey = key;
  const picked = all.filter(
    (item) =>
      item.desktop === desktop && (conversationId === undefined || item.conversationId === conversationId),
  );
  snapshot = picked.length ? picked : EMPTY;
  return snapshot;
}

/** The waiting messages for that computer, and that chat if given, oldest first. */
export function useOutbox(desktop: string | undefined, conversationId?: string): OutboxItem[] {
  return useSyncExternalStore(subscribe, () => select(desktop, conversationId));
}

let flushing = false;

/**
 * Sends that computer's waiting messages one by one, oldest first, and stops
 * at the first that fails (or failed before): it keeps its place, with why.
 * A failure because the computer went away again is not one: the message
 * just waits for the next reconnect.
 */
export async function flushOutbox(
  desktop: string,
  send: (conversationId: string, text: string, attachments: Attachment[]) => Promise<void>,
  stillConnected: () => boolean,
): Promise<void> {
  if (flushing) return;
  flushing = true;
  try {
    for (;;) {
      const next = load().find((item) => item.desktop === desktop);
      if (!next || next.error) return;
      try {
        await send(next.conversationId, next.text, next.attachments);
        removeQueuedMessage(next.id);
      } catch (reason) {
        if (!stillConnected()) return;
        const error = reason instanceof Error ? reason.message : String(reason);
        save(load().map((item) => (item.id === next.id ? { ...item, error } : item)));
        return;
      }
    }
  } finally {
    flushing = false;
  }
}

/** For tests: forget what was loaded. */
export function resetOutboxForTests(): void {
  items = null;
  snapshotSource = null;
  flushing = false;
}
