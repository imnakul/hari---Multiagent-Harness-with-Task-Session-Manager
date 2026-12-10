/**
 * Fork (Hari, L-494): prompts set to run later. The computer keeps them
 * (`schedules.*`); the phone keeps a copy per computer, an outbox for changes
 * made while the computer is off, and an exact alarm per waiting one, so it
 * can wake the computer and send it at the set time.
 */

export type ScheduleStatus = "waiting" | "running" | "sent" | "failed";

/** What the phone sends to save one: everything but status and results. */
export type ScheduleInput = {
  id: string;
  runAt: number;
  projectId: string;
  projectName: string;
  sessionId?: string;
  sessionTitle?: string;
  harness?: string;
  model?: string;
  providerAccountId?: string;
  modelSettings?: Record<string, string>;
  runtimeMode?: string;
  text: string;
  createdOn?: string;
};

export type Schedule = ScheduleInput & {
  status: ScheduleStatus;
  error?: string;
  resultSessionId?: string;
  createdAt: number;
  updatedAt: number;
  finishedAt?: number;
  /** Changed on the phone, not yet on the computer. */
  pending?: "save" | "delete";
};

export type OutboxEntry =
  | { op: "save"; schedule: ScheduleInput; at: number }
  | { op: "delete"; at: number };
export type Outbox = Record<string, OutboxEntry>;

/** How late the phone still sends one (the computer allows the same). */
export const PHONE_GRACE_MS = 6 * 60 * 60 * 1000;
/** A save this close to its time goes with the run instead (the computer
 *  takes only future times). */
export const SAVE_LEAD_MS = 60 * 1000;

const STATUSES: readonly ScheduleStatus[] = ["waiting", "running", "sent", "failed"];

const text = (value: unknown) => (typeof value === "string" ? value : undefined);
const number = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;
const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

function settings(value: unknown): Record<string, string> | undefined {
  const source = record(value);
  if (!source) return undefined;
  const entries = Object.entries(source).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string",
  );
  return entries.length ? Object.fromEntries(entries) : undefined;
}

/** Drops undefined fields, so a JSON copy and a fresh parse compare equal. */
function optional<T extends object>(value: T): T {
  // fromEntries loses the key types; the entries are the value's own.
  return Object.fromEntries(
    Object.entries(value).filter((entry) => entry[1] !== undefined),
  ) as T;
}

export function parseInput(value: unknown): ScheduleInput | null {
  const source = record(value);
  if (!source) return null;
  const id = text(source.id);
  const runAt = number(source.runAt);
  const projectId = text(source.projectId);
  const body = text(source.text);
  if (!id || runAt === undefined || !projectId || body === undefined) return null;
  return optional({
    id,
    runAt,
    projectId,
    projectName: text(source.projectName) ?? "",
    sessionId: text(source.sessionId),
    sessionTitle: text(source.sessionTitle),
    harness: text(source.harness),
    model: text(source.model),
    providerAccountId: text(source.providerAccountId),
    modelSettings: settings(source.modelSettings),
    runtimeMode: text(source.runtimeMode),
    text: body,
    createdOn: text(source.createdOn),
  });
}

export function parseSchedule(value: unknown): Schedule | null {
  const input = parseInput(value);
  const source = record(value);
  if (!input || !source) return null;
  const status = STATUSES.find((entry) => entry === source.status);
  if (!status) return null;
  return optional({
    ...input,
    status,
    error: text(source.error),
    resultSessionId: text(source.resultSessionId),
    createdAt: number(source.createdAt) ?? 0,
    updatedAt: number(source.updatedAt) ?? 0,
    finishedAt: number(source.finishedAt),
  });
}

/** `schedules.list`'s answer. Null when it isn't one. */
export function parseScheduleList(value: unknown): Schedule[] | null {
  const list = record(value)?.schedules;
  if (!Array.isArray(list)) return null;
  return list.map(parseSchedule).filter((item): item is Schedule => item !== null);
}

export function parseOutbox(value: unknown): Outbox {
  const source = record(value);
  if (!source) return {};
  const outbox: Outbox = {};
  for (const [id, raw] of Object.entries(source)) {
    const entry = record(raw);
    const at = number(entry?.at) ?? 0;
    if (entry?.op === "delete") outbox[id] = { op: "delete", at };
    else if (entry?.op === "save") {
      const schedule = parseInput(entry.schedule);
      if (schedule) outbox[id] = { op: "save", schedule, at };
    }
  }
  return outbox;
}

export function toInput(schedule: Schedule): ScheduleInput {
  return optional({
    id: schedule.id,
    runAt: schedule.runAt,
    projectId: schedule.projectId,
    projectName: schedule.projectName,
    sessionId: schedule.sessionId,
    sessionTitle: schedule.sessionTitle,
    harness: schedule.harness,
    model: schedule.model,
    providerAccountId: schedule.providerAccountId,
    modelSettings: schedule.modelSettings,
    runtimeMode: schedule.runtimeMode,
    text: schedule.text,
    createdOn: schedule.createdOn,
  });
}

/** The computer's list as the phone last saw it, with the outbox on top. */
export function withOutbox(mirror: readonly Schedule[], outbox: Outbox): Schedule[] {
  const merged = new Map(mirror.map((item) => [item.id, item]));
  for (const [id, entry] of Object.entries(outbox)) {
    const current = merged.get(id);
    if (entry.op === "delete") {
      if (current) merged.set(id, { ...current, pending: "delete" });
      continue;
    }
    merged.set(id, {
      ...entry.schedule,
      status: "waiting",
      createdAt: current?.createdAt ?? entry.at,
      updatedAt: entry.at,
      pending: "save",
    });
  }
  return [...merged.values()].filter((item) => item.pending !== "delete");
}

/** Waiting ones first by time, then finished ones newest first. */
export function orderSchedules(schedules: readonly Schedule[]): Schedule[] {
  const open = schedules
    .filter((item) => item.status === "waiting" || item.status === "running")
    .sort((a, b) => a.runAt - b.runAt);
  const done = schedules
    .filter((item) => item.status === "sent" || item.status === "failed")
    .sort((a, b) => (b.finishedAt ?? b.runAt) - (a.finishedAt ?? a.runAt));
  return [...open, ...done];
}

/** The ones the phone keeps an alarm for. */
export function alarmTimes(schedules: readonly Schedule[], now: number): Map<string, number> {
  return new Map(
    schedules
      .filter((item) => item.status === "waiting" && item.runAt > now - PHONE_GRACE_MS)
      .map((item) => [item.id, item.runAt]),
  );
}

/** "Today 3:00 AM", "Tomorrow 9:30 AM", else "Fri, Dec 12, 3:00 AM". */
export function formatRunAt(runAt: number, now = new Date()): string {
  const date = new Date(runAt);
  const time = date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const day = (value: Date) =>
    new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const days = Math.round((day(date) - day(now)) / 86_400_000);
  if (days === 0) return `Today ${time}`;
  if (days === 1) return `Tomorrow ${time}`;
  if (days === -1) return `Yesterday ${time}`;
  return date.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function promptPreview(body: string): string {
  return body.trim().split(/\r?\n/, 1)[0] ?? "";
}

export const STATUS_LABEL: Record<ScheduleStatus, string> = {
  waiting: "Waiting",
  running: "Sending",
  sent: "Sent",
  failed: "Failed",
};
