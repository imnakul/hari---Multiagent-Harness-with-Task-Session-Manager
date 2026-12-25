import { useSyncExternalStore } from "react";
import { deleteLearnRecord, listLearnRecords, putLearnRecords } from "./records";
import type { LearnKind, LearnTables, LearnWrite } from "./types";

export type LearnState = {
  status: "idle" | "loading" | "ready" | "error";
  error: string;
  tables: LearnTables;
};

function emptyTables(): LearnTables {
  return {
    question: new Map(),
    attempt: new Map(),
    card: new Map(),
    talk: new Map(),
    saved: new Map(),
    example: new Map(),
    setting: new Map(),
  };
}

let state: LearnState = { status: "idle", error: "", tables: emptyTables() };
const listeners = new Set<() => void>();
/** Writes run one after another, so an older save can't land on a newer one. */
let writes: Promise<unknown> = Promise.resolve();
/** Counts changes made here, so a read that missed one is done again. */
let edits = 0;
let loading: Promise<void> | null = null;

function emit(next: Partial<LearnState>): void {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

export function subscribeLearn(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getLearnState(): LearnState {
  return state;
}

export function useLearnState(): LearnState {
  return useSyncExternalStore(subscribeLearn, getLearnState, getLearnState);
}

function setEntry(kind: LearnKind, id: string, value: LearnWrite["value"] | undefined): void {
  edits += 1;
  const table = new Map<string, LearnWrite["value"]>(state.tables[kind]);
  if (value) table.set(id, value);
  else table.delete(id);
  state = { ...state, tables: { ...state.tables, [kind]: table } };
}

function readEntry(kind: LearnKind, id: string): LearnWrite["value"] | undefined {
  return state.tables[kind].get(id);
}

function enqueue<T>(run: () => Promise<T>): Promise<T> {
  const next = writes.then(run, run);
  writes = next.catch(() => undefined);
  return next;
}

/** Reads everything again: another window or the phone may have changed it. */
export async function reloadLearn(): Promise<void> {
  for (;;) {
    const seen = edits;
    const records = await enqueue(listLearnRecords);
    // A change made meanwhile is saved after this read, so it isn't in it.
    if (seen !== edits) continue;
    state = { ...state, tables: emptyTables() };
    for (const { kind, value } of records) setEntry(kind, value.id, value);
    emit({ status: "ready", error: "" });
    return;
  }
}

export function loadLearn(): Promise<void> {
  if (state.status === "ready") return Promise.resolve();
  if (loading) return loading;
  emit({ status: "loading", error: "" });
  loading = reloadLearn()
    .catch((error: unknown) =>
      emit({ status: "error", error: error instanceof Error ? error.message : String(error) }),
    )
    .finally(() => {
      loading = null;
    });
  return loading;
}

/**
 * Shows the change at once and saves it. If saving fails, the old value comes
 * back and the promise rejects, so the caller can say so.
 */
export async function saveLearn(...changes: LearnWrite[]): Promise<void> {
  const before = changes.map(({ kind, value }) => ({ kind, value, old: readEntry(kind, value.id) }));
  for (const { kind, value } of changes) setEntry(kind, value.id, value);
  emit({});
  try {
    await enqueue(() => putLearnRecords(changes));
  } catch (error) {
    for (const { kind, value, old } of before) {
      // A newer edit may have replaced it meanwhile; leave that one alone.
      if (readEntry(kind, value.id) === value) setEntry(kind, value.id, old);
    }
    emit({});
    throw error;
  }
}

export async function removeLearn(kind: LearnKind, id: string): Promise<void> {
  const old = readEntry(kind, id);
  if (!old) return;
  setEntry(kind, id, undefined);
  emit({});
  try {
    await enqueue(() => deleteLearnRecord(kind, id));
  } catch (error) {
    if (!readEntry(kind, id)) setEntry(kind, id, old);
    emit({});
    throw error;
  }
}

/** Tests only. */
export function resetLearnStore(): void {
  writes = Promise.resolve();
  loading = null;
  emit({ status: "idle", error: "", tables: emptyTables() });
}
