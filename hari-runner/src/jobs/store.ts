import { chmodSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { errorDetailsSchema, type ErrorDetails } from "../errors.js";
import {
  generateRequestSchema,
  generateResultSchema,
  jobStatusSchema,
  type GenerateRequest,
  type GenerateResult,
  type Job,
  type JobStatus,
  type Schedule,
} from "../schemas.js";

const SCHEMA_VERSION = 1;

const CREATE_TABLES = `
  CREATE TABLE jobs (
    id TEXT PRIMARY KEY,
    status TEXT NOT NULL,
    waiting_for TEXT,
    request TEXT NOT NULL,
    providers TEXT NOT NULL,
    on_hold TEXT NOT NULL,
    schedule_id TEXT,
    idempotency_key TEXT UNIQUE,
    run_at INTEGER NOT NULL,
    useful_until INTEGER NOT NULL,
    next_attempt_at INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    started_at INTEGER,
    finished_at INTEGER,
    result TEXT,
    error TEXT
  ) STRICT;
  CREATE INDEX jobs_due ON jobs (status, next_attempt_at);
  CREATE INDEX jobs_created ON jobs (created_at);
  CREATE TABLE schedules (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    cron TEXT NOT NULL,
    timezone TEXT NOT NULL,
    enabled INTEGER NOT NULL,
    useful_for_minutes INTEGER NOT NULL,
    request TEXT NOT NULL,
    next_run_at INTEGER,
    last_run_at INTEGER,
    skipped_runs INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE limits (
    provider TEXT PRIMARY KEY,
    until INTEGER NOT NULL
  ) STRICT;
`;

const jsonText = z.string().transform((text, context): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    context.addIssue({ code: "custom", message: "stored JSON is damaged" });
    return z.NEVER;
  }
});

const jobRowSchema = z
  .object({
    id: z.string(),
    status: jobStatusSchema,
    waiting_for: z.enum(["limit", "login"]).nullable(),
    request: jsonText.pipe(generateRequestSchema),
    providers: jsonText.pipe(z.array(z.string())),
    on_hold: z.enum(["wait", "fail"]),
    schedule_id: z.string().nullable(),
    idempotency_key: z.string().nullable(),
    run_at: z.number(),
    useful_until: z.number(),
    next_attempt_at: z.number(),
    attempts: z.number(),
    created_at: z.number(),
    started_at: z.number().nullable(),
    finished_at: z.number().nullable(),
    result: jsonText.pipe(generateResultSchema).nullable(),
    error: jsonText.pipe(errorDetailsSchema).nullable(),
  })
  .transform((row) => ({
    id: row.id,
    status: row.status,
    waitingFor: row.waiting_for,
    request: row.request,
    providers: row.providers,
    onHold: row.on_hold,
    scheduleId: row.schedule_id,
    idempotencyKey: row.idempotency_key,
    runAt: row.run_at,
    usefulUntil: row.useful_until,
    nextAttemptAt: row.next_attempt_at,
    attempts: row.attempts,
    createdAt: row.created_at,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    result: row.result,
    error: row.error,
  }));

/** A job as the engine sees it, with times as epoch milliseconds. */
export type StoredJob = z.infer<typeof jobRowSchema>;

const scheduleRowSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    cron: z.string(),
    timezone: z.string(),
    enabled: z.number(),
    useful_for_minutes: z.number(),
    request: jsonText.pipe(generateRequestSchema),
    next_run_at: z.number().nullable(),
    last_run_at: z.number().nullable(),
    skipped_runs: z.number(),
    created_at: z.number(),
  })
  .transform((row) => ({
    id: row.id,
    name: row.name,
    cron: row.cron,
    timezone: row.timezone,
    enabled: row.enabled === 1,
    usefulForMinutes: row.useful_for_minutes,
    request: row.request,
    nextRunAt: row.next_run_at,
    lastRunAt: row.last_run_at,
    skippedRuns: row.skipped_runs,
    createdAt: row.created_at,
  }));

export type StoredSchedule = z.infer<typeof scheduleRowSchema>;

export type NewJob = {
  id: string;
  request: GenerateRequest;
  /** Providers this job may use, best first. */
  providers: string[];
  /** What to do when every provider is on hold: keep waiting, or fail straight away. */
  onHold: "wait" | "fail";
  scheduleId: string | null;
  idempotencyKey: string | null;
  runAt: number;
  usefulUntil: number;
  createdAt: number;
};

const iso = (time: number): string => new Date(time).toISOString();
const isoOrNull = (time: number | null): string | null => (time === null ? null : iso(time));

/** Public form of a job, as the HTTP API returns it. */
export function toJob(job: StoredJob): Job {
  const { id, status, waitingFor, request, scheduleId, attempts, result, error } = job;
  return {
    id,
    status,
    waitingFor,
    request,
    scheduleId,
    attempts,
    result,
    error,
    runAt: iso(job.runAt),
    usefulUntil: iso(job.usefulUntil),
    nextAttemptAt: iso(job.nextAttemptAt),
    createdAt: iso(job.createdAt),
    startedAt: isoOrNull(job.startedAt),
    finishedAt: isoOrNull(job.finishedAt),
  };
}

export function toSchedule(schedule: StoredSchedule): Schedule {
  return {
    ...schedule,
    nextRunAt: isoOrNull(schedule.nextRunAt),
    lastRunAt: isoOrNull(schedule.lastRunAt),
    createdAt: iso(schedule.createdAt),
  };
}

/** Jobs, schedules and plan limits on disk, so nothing is lost when the computer restarts. */
export class JobStore {
  private readonly db: DatabaseSync;

  constructor(file: string) {
    this.db = new DatabaseSync(file);
    try {
      // One runner per folder. The lock disappears by itself if the process crashes.
      this.db.exec("PRAGMA locking_mode = EXCLUSIVE; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
      this.db.exec("BEGIN EXCLUSIVE; COMMIT;");
    } catch (error) {
      this.db.close();
      throw new Error("Another hari-runner is already using this folder.", { cause: error });
    }
    if (file !== ":memory:") chmodSync(file, 0o600);
    this.migrate();
  }

  close(): void {
    this.db.close();
  }

  insertJob(job: NewJob): StoredJob {
    this.db
      .prepare(
        `INSERT INTO jobs (id, status, request, providers, on_hold, schedule_id, idempotency_key, run_at, useful_until, next_attempt_at, created_at)
         VALUES (?, 'queued', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        job.id,
        JSON.stringify(job.request),
        JSON.stringify(job.providers),
        job.onHold,
        job.scheduleId,
        job.idempotencyKey,
        job.runAt,
        job.usefulUntil,
        job.runAt,
        job.createdAt,
      );
    return this.requireJob(job.id);
  }

  getJob(id: string): StoredJob | undefined {
    return parseRow(jobRowSchema, this.db.prepare("SELECT * FROM jobs WHERE id = ?").get(id));
  }

  findByKey(key: string): StoredJob | undefined {
    return parseRow(jobRowSchema, this.db.prepare("SELECT * FROM jobs WHERE idempotency_key = ?").get(key));
  }

  listJobs(filter: { status?: JobStatus; limit: number }): StoredJob[] {
    const rows =
      filter.status === undefined
        ? this.db.prepare("SELECT * FROM jobs ORDER BY created_at DESC, rowid DESC LIMIT ?").all(filter.limit)
        : this.db
            .prepare("SELECT * FROM jobs WHERE status = ? ORDER BY created_at DESC, rowid DESC LIMIT ?")
            .all(filter.status, filter.limit);
    return z.array(jobRowSchema).parse(rows);
  }

  dueJobs(now: number, limit: number): StoredJob[] {
    return z.array(jobRowSchema).parse(
      this.db
        .prepare("SELECT * FROM jobs WHERE status = 'queued' AND next_attempt_at <= ? ORDER BY next_attempt_at, rowid LIMIT ?")
        .all(now, limit),
    );
  }

  /** Queued jobs whose answer is no longer useful. */
  expiredJobs(now: number): StoredJob[] {
    return z.array(jobRowSchema).parse(
      this.db.prepare("SELECT * FROM jobs WHERE status = 'queued' AND useful_until < ?").all(now),
    );
  }

  markRunning(id: string, now: number): void {
    this.db
      .prepare("UPDATE jobs SET status = 'running', waiting_for = NULL, started_at = COALESCE(started_at, ?) WHERE id = ?")
      .run(now, id);
  }

  /** Put a job back in the queue. */
  requeue(
    id: string,
    next: { at: number; waitingFor: "limit" | "login" | null; providers: string[]; attempts: number; error: ErrorDetails | null },
  ): void {
    this.db
      .prepare(
        "UPDATE jobs SET status = 'queued', next_attempt_at = ?, waiting_for = ?, providers = ?, attempts = ?, error = COALESCE(?, error) WHERE id = ?",
      )
      .run(next.at, next.waitingFor, JSON.stringify(next.providers), next.attempts, next.error ? JSON.stringify(next.error) : null, id);
  }

  finish(id: string, now: number, outcome: { status: JobStatus; result?: GenerateResult; error?: ErrorDetails }): void {
    this.db
      .prepare("UPDATE jobs SET status = ?, waiting_for = NULL, finished_at = ?, result = ?, error = ? WHERE id = ?")
      .run(
        outcome.status,
        now,
        outcome.result ? JSON.stringify(outcome.result) : null,
        outcome.error ? JSON.stringify(outcome.error) : null,
        id,
      );
  }

  /** Start a finished job again from the beginning. */
  restart(id: string, next: { now: number; usefulUntil: number; providers: string[] }): void {
    this.db
      .prepare(
        `UPDATE jobs SET status = 'queued', waiting_for = NULL, attempts = 0, next_attempt_at = ?, useful_until = ?,
         providers = ?, started_at = NULL, finished_at = NULL, result = NULL, error = NULL WHERE id = ?`,
      )
      .run(next.now, next.usefulUntil, JSON.stringify(next.providers), id);
  }

  /** Make on-hold jobs due again, after a limit resets or the user signs in. */
  wakeWaiting(now: number): void {
    this.db
      .prepare("UPDATE jobs SET next_attempt_at = ? WHERE status = 'queued' AND waiting_for IS NOT NULL AND next_attempt_at > ?")
      .run(now, now);
  }

  /**
   * Jobs cut off by a crash. Generating text has no side effects, so running them again is safe.
   * It counts as an attempt, so a job that crashes the runner cannot do so forever.
   */
  recoverInterrupted(now: number): number {
    const outcome = this.db
      .prepare("UPDATE jobs SET status = 'queued', next_attempt_at = ?, attempts = attempts + 1 WHERE status = 'running'")
      .run(now);
    return Number(outcome.changes);
  }

  /** Unfinished jobs from callers that were waiting on an open connection, which a restart has closed. */
  abandonedJobIds(): string[] {
    return z
      .array(z.object({ id: z.string() }))
      .parse(this.db.prepare("SELECT id FROM jobs WHERE status = 'queued' AND on_hold = 'fail'").all())
      .map((row) => row.id);
  }

  deleteFinishedBefore(time: number): void {
    this.db
      .prepare("DELETE FROM jobs WHERE status IN ('succeeded', 'failed', 'missed', 'cancelled') AND finished_at < ?")
      .run(time);
  }

  insertSchedule(schedule: Omit<StoredSchedule, "lastRunAt" | "skippedRuns" | "enabled">): StoredSchedule {
    this.db
      .prepare(
        `INSERT INTO schedules (id, name, cron, timezone, enabled, useful_for_minutes, request, next_run_at, created_at)
         VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)`,
      )
      .run(
        schedule.id,
        schedule.name,
        schedule.cron,
        schedule.timezone,
        schedule.usefulForMinutes,
        JSON.stringify(schedule.request),
        schedule.nextRunAt,
        schedule.createdAt,
      );
    const stored = this.getSchedule(schedule.id);
    if (stored === undefined) throw new Error("The schedule was not saved.");
    return stored;
  }

  getSchedule(id: string): StoredSchedule | undefined {
    return parseRow(scheduleRowSchema, this.db.prepare("SELECT * FROM schedules WHERE id = ?").get(id));
  }

  listSchedules(): StoredSchedule[] {
    return z.array(scheduleRowSchema).parse(this.db.prepare("SELECT * FROM schedules ORDER BY created_at, rowid").all());
  }

  dueSchedules(now: number): StoredSchedule[] {
    return z.array(scheduleRowSchema).parse(
      this.db.prepare("SELECT * FROM schedules WHERE enabled = 1 AND next_run_at <= ?").all(now),
    );
  }

  setScheduleEnabled(id: string, enabled: boolean, nextRunAt: number | null): void {
    this.db.prepare("UPDATE schedules SET enabled = ?, next_run_at = ? WHERE id = ?").run(enabled ? 1 : 0, nextRunAt, id);
  }

  /** Save the new job and move the schedule on together, so a crash can neither repeat nor lose a run. */
  advanceSchedule(id: string, next: { nextRunAt: number | null; lastRunAt: number | null; skipped: number; job: NewJob | undefined }): void {
    this.db.exec("BEGIN");
    try {
      if (next.job) this.insertJob(next.job);
      this.db
        .prepare(
          "UPDATE schedules SET next_run_at = ?, last_run_at = COALESCE(?, last_run_at), skipped_runs = skipped_runs + ? WHERE id = ?",
        )
        .run(next.nextRunAt, next.lastRunAt, next.skipped, id);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  /** Remove a schedule. Its past jobs stay in the history. */
  deleteSchedule(id: string): boolean {
    return Number(this.db.prepare("DELETE FROM schedules WHERE id = ?").run(id).changes) > 0;
  }

  unfinishedJobIds(scheduleId: string): string[] {
    return z
      .array(z.object({ id: z.string() }))
      .parse(this.db.prepare("SELECT id FROM jobs WHERE schedule_id = ? AND status IN ('queued', 'running')").all(scheduleId))
      .map((row) => row.id);
  }

  saveLimit(provider: string, until: number): void {
    this.db.prepare("INSERT INTO limits VALUES (?, ?) ON CONFLICT (provider) DO UPDATE SET until = excluded.until").run(provider, until);
  }

  clearLimit(provider: string): void {
    this.db.prepare("DELETE FROM limits WHERE provider = ?").run(provider);
  }

  activeLimits(now: number): { provider: string; until: number }[] {
    return z
      .array(z.object({ provider: z.string(), until: z.number() }))
      .parse(this.db.prepare("SELECT provider, until FROM limits WHERE until > ?").all(now));
  }

  private requireJob(id: string): StoredJob {
    const job = this.getJob(id);
    if (job === undefined) throw new Error("The job was not saved.");
    return job;
  }

  private migrate(): void {
    const { user_version: version } = z.object({ user_version: z.number() }).parse(this.db.prepare("PRAGMA user_version").get());
    if (version > SCHEMA_VERSION) {
      this.db.close();
      throw new Error("The job database was made by a newer hari-runner. Update hari-runner to open it.");
    }
    if (version === 0) this.db.exec(`BEGIN; ${CREATE_TABLES} PRAGMA user_version = ${SCHEMA_VERSION}; COMMIT;`);
  }
}

function parseRow<T>(schema: z.ZodType<T>, row: unknown): T | undefined {
  return row === undefined ? undefined : schema.parse(row);
}
