import { invoke } from "@tauri-apps/api/core";
import type { LearnJobs } from "./jobKeys";
import type { LearnKind, LearnWrite } from "./types";
import { parseLearnRecord } from "./validate";

type StoredRecord = { kind: string; id: string; json: string; updatedAt: number };

export async function listLearnRecords(): Promise<LearnWrite[]> {
  const stored = await invoke<StoredRecord[]>("learn_list");
  return stored.flatMap((record) => {
    const parsed = parseLearnRecord(record);
    if (!parsed) console.warn("Learn: skipped a record it can't read", record.kind, record.id);
    return parsed ? [parsed] : [];
  });
}

export async function putLearnRecords(writes: readonly LearnWrite[]): Promise<void> {
  await invoke("learn_put", {
    records: writes.map(({ kind, value }) => ({ kind, id: value.id, json: JSON.stringify(value) })),
  });
}

export async function deleteLearnRecord(kind: LearnKind, id: string): Promise<void> {
  await invoke("learn_delete", { kind, id });
}

/** An empty folder of the app's own, so an AI reply can't read project files. */
export async function learnFolder(): Promise<string> {
  return invoke<string>("learn_folder");
}

/** Tells the phone what this window's AI work is doing. */
export async function publishLearnJobs(jobs: LearnJobs): Promise<void> {
  await invoke("learn_jobs", { jobs: Object.fromEntries(jobs) });
}
