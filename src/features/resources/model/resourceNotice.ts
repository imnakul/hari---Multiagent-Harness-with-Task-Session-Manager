import { useSyncExternalStore } from "react";

/**
 * "Saved to Resources" after a save from outside the page (fork, L-501):
 * the clipboard shortcut, the Browser, a chat reply, the phone. Also the
 * event that opens the Resources tab (optionally on one item).
 */

export type ResourceNotice = {
  id: number;
  ok: boolean;
  message: string;
  /** The saved item, for Add note and Show. */
  resourceId?: string;
};

export const OPEN_RESOURCES_EVENT = "monocode:open-resources";
export type OpenResourcesDetail = { resourceId?: string };

const SHOW_MS = 6_000;
/** The item the tab should open once it shows (set by `openResources`). */
let pendingOpen: string | null = null;
let notice: ResourceNotice | null = null;
let seq = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let held = false;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function arm(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!held && notice) timer = setTimeout(dismissResourceNotice, SHOW_MS);
}

export function showResourceNotice(next: Omit<ResourceNotice, "id">): void {
  seq += 1;
  notice = { ...next, id: seq };
  arm();
  emit();
}

export function dismissResourceNotice(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  notice = null;
  held = false;
  emit();
}

/** Hover or typing a note keeps the notice up. */
export function holdResourceNotice(hold: boolean): void {
  held = hold;
  arm();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useResourceNotice(): ResourceNotice | null {
  return useSyncExternalStore(subscribe, () => notice);
}

/** Opens the Resources tab (App listens), on one item when given. */
export function openResources(resourceId?: string): void {
  pendingOpen = resourceId ?? null;
  window.dispatchEvent(
    new CustomEvent<OpenResourcesDetail>(OPEN_RESOURCES_EVENT, {
      detail: resourceId ? { resourceId } : {},
    }),
  );
}

export function setPendingResource(id: string | null): void {
  pendingOpen = id;
}
export function takePendingResource(): string | null {
  const id = pendingOpen;
  pendingOpen = null;
  return id;
}
