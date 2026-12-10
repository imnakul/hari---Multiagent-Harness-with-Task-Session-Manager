import Storage from "expo-sqlite/kv-store";

import {
  armScheduleAlarm,
  armedScheduleAlarms,
  cancelScheduleAlarm,
} from "@/features/liveUpdates/nativeLive";

import {
  SAVE_LEAD_MS,
  alarmTimes,
  parseOutbox,
  parseSchedule,
  parseScheduleList,
  withOutbox,
  type Outbox,
  type Schedule,
  type ScheduleInput,
} from "./scheduleModel";

// Fork (Hari, L-494): the phone's copy of each computer's scheduled prompts,
// its outbox, and the alarms that go with them. Kept per paired computer, as
// the catalog is.

export type ScheduleCommand = <T>(method: string, params?: object) => Promise<T>;

const key = (fingerprint: string, kind: string) => `monocode.mobile.${fingerprint}.${kind}`;
const MIRROR = "schedules";
const OUTBOX = "scheduleOutbox";

const listeners = new Set<() => void>();
const merged = new Map<string, Schedule[]>();

function read(fingerprint: string, kind: string): unknown {
  try {
    return JSON.parse(Storage.getItemSync(key(fingerprint, kind)) ?? "null");
  } catch {
    return null;
  }
}

function readMirror(fingerprint: string): Schedule[] {
  return parseScheduleList({ schedules: read(fingerprint, MIRROR) }) ?? [];
}

function readOutbox(fingerprint: string): Outbox {
  return parseOutbox(read(fingerprint, OUTBOX));
}

function changed(fingerprint: string) {
  merged.delete(fingerprint);
  syncAlarms(fingerprint);
  listeners.forEach((listener) => listener());
}

function writeMirror(fingerprint: string, schedules: readonly Schedule[]) {
  Storage.setItemSync(key(fingerprint, MIRROR), JSON.stringify(schedules));
  changed(fingerprint);
}

function writeOutbox(fingerprint: string, outbox: Outbox) {
  Storage.setItemSync(key(fingerprint, OUTBOX), JSON.stringify(outbox));
  changed(fingerprint);
}

function putMirror(fingerprint: string, schedule: Schedule) {
  writeMirror(fingerprint, [
    schedule,
    ...readMirror(fingerprint).filter((item) => item.id !== schedule.id),
  ]);
}

/** Drops an outbox entry, unless it changed again since `at`. */
function settle(fingerprint: string, id: string, at: number) {
  const outbox = readOutbox(fingerprint);
  if (outbox[id]?.at !== at) return;
  delete outbox[id];
  writeOutbox(fingerprint, outbox);
}

export function subscribeSchedules(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The list the phone shows: the computer's, with the phone's changes on top. */
export function schedulesFor(fingerprint: string): Schedule[] {
  let list = merged.get(fingerprint);
  if (!list) {
    list = withOutbox(readMirror(fingerprint), readOutbox(fingerprint));
    merged.set(fingerprint, list);
  }
  return list;
}

/** One alarm per waiting schedule; the rest are cancelled. */
export function syncAlarms(fingerprint: string): void {
  const want = alarmTimes(schedulesFor(fingerprint), Date.now());
  for (const id of armedScheduleAlarms(fingerprint)) if (!want.has(id)) cancelScheduleAlarm(id);
  for (const [id, runAt] of want) armScheduleAlarm(id, fingerprint, runAt);
}

/** Puts the computer's answer for one schedule in the phone's copy. */
export function recordSchedule(fingerprint: string, raw: unknown): Schedule | null {
  const schedule = parseSchedule(raw);
  if (schedule) putMirror(fingerprint, schedule);
  return schedule;
}

/**
 * Sends the outbox, then takes the computer's list. Throws when the computer
 * doesn't answer; a change it refuses (one that already ran) is dropped.
 */
export async function refreshSchedules(
  fingerprint: string,
  command: ScheduleCommand,
): Promise<void> {
  const first = parseScheduleList(await command<unknown>("schedules.list"));
  if (!first) throw new Error("The computer sent scheduled prompts Hari can't read");
  const outbox = Object.entries(readOutbox(fingerprint));
  if (outbox.length === 0) {
    writeMirror(fingerprint, first);
    return;
  }
  for (const [id, entry] of outbox) {
    try {
      if (entry.op === "delete") await command("schedules.delete", { id });
      // Too close to its time to save; it goes with its run instead.
      else if (entry.schedule.runAt - Date.now() < SAVE_LEAD_MS) continue;
      else await command("schedules.save", { schedule: entry.schedule });
    } catch (error) {
      console.warn("Scheduled prompts: the computer refused a change", error);
    }
    settle(fingerprint, id, entry.at);
  }
  const list = parseScheduleList(await command<unknown>("schedules.list"));
  if (list) writeMirror(fingerprint, list);
}

/**
 * Saves on the computer when it answers; otherwise keeps it in the outbox,
 * which goes when the computer is next reachable (or with its run). Either
 * way, the phone's alarm is set. Throws when the computer refuses it.
 */
export async function saveSchedule(
  fingerprint: string,
  command: ScheduleCommand,
  schedule: ScheduleInput,
  reachable: boolean,
): Promise<"saved" | "queued"> {
  if (reachable) {
    const answer = await command<{ schedule?: unknown }>("schedules.save", { schedule });
    if (recordSchedule(fingerprint, answer.schedule)) {
      settle(fingerprint, schedule.id, readOutbox(fingerprint)[schedule.id]?.at ?? -1);
      return "saved";
    }
  }
  writeOutbox(fingerprint, {
    ...readOutbox(fingerprint),
    [schedule.id]: { op: "save", schedule, at: Date.now() },
  });
  return "queued";
}

export async function deleteSchedule(
  fingerprint: string,
  command: ScheduleCommand,
  id: string,
  reachable: boolean,
): Promise<void> {
  const outbox = readOutbox(fingerprint);
  const onComputer = readMirror(fingerprint).some((item) => item.id === id);
  if (reachable && onComputer) {
    await command("schedules.delete", { id });
    writeMirror(fingerprint, readMirror(fingerprint).filter((item) => item.id !== id));
    if (outbox[id]) settle(fingerprint, id, outbox[id].at);
    return;
  }
  if (onComputer) outbox[id] = { op: "delete", at: Date.now() };
  else delete outbox[id];
  writeOutbox(fingerprint, outbox);
}

/** One deleted on the computer while the phone didn't know. */
export function forgetSchedule(fingerprint: string, id: string): void {
  writeMirror(fingerprint, readMirror(fingerprint).filter((item) => item.id !== id));
}

/** After a run the phone couldn't hand to the computer: marks it failed here. */
export function failLocally(fingerprint: string, schedule: Schedule, error: string): void {
  const outbox = readOutbox(fingerprint);
  if (outbox[schedule.id]) {
    delete outbox[schedule.id];
    Storage.setItemSync(key(fingerprint, OUTBOX), JSON.stringify(outbox));
  }
  const now = Date.now();
  putMirror(fingerprint, {
    ...schedule,
    pending: undefined,
    status: "failed",
    error,
    updatedAt: now,
    finishedAt: now,
  });
}

/** After a run the computer took: its answer replaces the phone's copy. */
export function settleRun(fingerprint: string, raw: unknown): Schedule | null {
  const outbox = readOutbox(fingerprint);
  const schedule = parseSchedule(raw);
  if (schedule && outbox[schedule.id]) {
    delete outbox[schedule.id];
    Storage.setItemSync(key(fingerprint, OUTBOX), JSON.stringify(outbox));
  }
  return schedule ? recordSchedule(fingerprint, schedule) : null;
}
