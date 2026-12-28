import { useSyncExternalStore } from "react";

import type { SyncRecord } from "@/features/cloud/cloudCrypto";
import { readRecords, writeRecords } from "./learnDb";
import { LEARN_KINDS, type LearnKind, type LearnTables, type LearnWrite } from "./shared/types";
import { parseLearnRecord } from "./shared/validate";

/*
 * Fork (Hari, L-565): Learn's records as the screens read them. Read once from
 * the phone's own database; each change is saved there first, then shown.
 */

export type LearnState = { error: string; tables: LearnTables };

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

let state: LearnState | null = null;
const listeners = new Set<() => void>();
const writeListeners = new Set<() => void>();

const why = (reason: unknown): string => (reason instanceof Error ? reason.message : String(reason));

/** The tables with these changes in; `value` is missing for a deletion. */
function changed(
  tables: LearnTables,
  changes: readonly { kind: LearnKind; id: string; value?: LearnWrite["value"] }[],
): LearnTables {
  const next: Record<LearnKind, ReadonlyMap<string, LearnWrite["value"]>> = { ...tables };
  for (const kind of LEARN_KINDS) {
    const own = changes.filter((change) => change.kind === kind);
    if (!own.length) continue;
    const table = new Map(next[kind]);
    for (const { id, value } of own) {
      if (value) table.set(id, value);
      else table.delete(id);
    }
    next[kind] = table;
  }
  return next as LearnTables;
}

const fromRecords = (records: readonly SyncRecord[]) =>
  records.flatMap((record) => {
    const kind = LEARN_KINDS.find((candidate) => candidate === record.kind);
    // A kind this version doesn't know stays in the database for a later one.
    if (!kind) return [];
    return [{ kind, id: record.id, value: record.deleted ? undefined : parseLearnRecord(record)?.value }];
  });

function read(): LearnState {
  try {
    return { error: "", tables: changed(emptyTables(), fromRecords(readRecords())) };
  } catch (reason) {
    return { error: why(reason), tables: emptyTables() };
  }
}

export function getLearnState(): LearnState {
  state ??= read();
  return state;
}

function emit(next: LearnState): void {
  state = next;
  for (const listener of listeners) listener();
}

export function subscribeLearn(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useLearnState(): LearnState {
  return useSyncExternalStore(subscribeLearn, getLearnState);
}

/** Reads the database again, after a failure. */
export function reloadLearn(): void {
  emit(read());
}

/** Called after each change made here, to send it on. */
export function onLearnWrite(listener: () => void): () => void {
  writeListeners.add(listener);
  return () => {
    writeListeners.delete(listener);
  };
}

function write(changes: readonly { kind: LearnKind; id: string; value?: LearnWrite["value"] }[]): void {
  const { error, tables } = getLearnState();
  // Without the saved records on screen, a write could bury them.
  if (error) throw new Error(error);
  writeRecords(
    changes.map(({ kind, id, value }) => ({ kind, id, json: value ? JSON.stringify(value) : null })),
    Date.now(),
  );
  emit({ error: "", tables: changed(tables, changes) });
  for (const listener of writeListeners) listener();
}

/** Saves on the phone, then shows it. Throws when it couldn't be saved. */
export function saveLearn(...changes: LearnWrite[]): void {
  write(changes.map(({ kind, value }) => ({ kind, id: value.id, value })));
}

export function removeLearn(kind: LearnKind, id: string): void {
  write([{ kind, id }]);
}

/** Shows what a sync brought; the database has it already. */
export function showSynced(records: readonly SyncRecord[]): void {
  if (!records.length) return;
  const current = getLearnState();
  emit({ ...current, tables: changed(current.tables, fromRecords(records)) });
}

/** Tests only. */
export function resetLearnStore(): void {
  state = null;
}
