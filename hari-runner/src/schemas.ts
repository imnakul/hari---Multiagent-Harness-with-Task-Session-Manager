import { z } from "zod";
import { errorDetailsSchema } from "./errors.js";

/** Windows caps a command line near 8,000 characters, and Claude Code takes the schema as an argument. */
const MAX_SCHEMA_CHARS = 6_000;

export const providerIdSchema = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/);

const outputSchemaSchema = z
  .record(z.string(), z.unknown())
  .refine((schema) => schema["type"] === "object", 'schema must have "type": "object" at the top level')
  .refine(
    (schema) => JSON.stringify(schema).length <= MAX_SCHEMA_CHARS,
    `schema must be under ${MAX_SCHEMA_CHARS} characters`,
  );

/** One piece of text (or structured data) to generate. */
export const generateRequestSchema = z.strictObject({
  prompt: z.string().trim().min(1).max(200_000),
  /** Standing instructions, such as tone or language. */
  system: z.string().trim().min(1).max(50_000).optional(),
  /** Which provider to use. Defaults to `defaultProvider` in the config. */
  provider: providerIdSchema.optional(),
  /** Providers the runner may switch to. It never switches unless you list one here or in the config. */
  fallback: z.array(providerIdSchema).max(5).optional(),
  /** Model for the main provider. Fallback providers use their own default. */
  model: z.string().regex(/^[A-Za-z0-9][\w.:/[\]-]{0,99}$/, "model contains unsupported characters").optional(),
  /** JSON Schema. When set, the answer is parsed, checked against it and returned as `json`. */
  schema: outputSchemaSchema.optional(),
  timeoutSeconds: z.number().int().min(10).max(600).optional(),
});

export type GenerateRequest = z.infer<typeof generateRequestSchema>;

const usefulForMinutesSchema = z.number().int().min(1).max(43_200);

export const jobRequestSchema = generateRequestSchema.extend({
  /** ISO date-time with an offset. Leave out to run now. */
  runAt: z.iso.datetime({ offset: true }).optional(),
  /** How long after `runAt` the answer is still worth having. Later than that, the job is marked missed. */
  usefulForMinutes: usefulForMinutesSchema.optional(),
  /** Sending the same key twice returns the first job instead of creating a second one. */
  idempotencyKey: z.string().min(1).max(200).optional(),
});

export type JobRequest = z.infer<typeof jobRequestSchema>;

export const scheduleRequestSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  /** Five-part cron expression, such as `0 9 * * 1-5`. */
  cron: z.string().trim().min(9).max(100),
  /** IANA time zone, such as `Asia/Kolkata`. Defaults to this computer's. */
  timezone: z.string().min(1).max(60).optional(),
  usefulForMinutes: usefulForMinutesSchema.optional(),
  request: generateRequestSchema,
});

export type ScheduleRequest = z.infer<typeof scheduleRequestSchema>;

export const generateResultSchema = z.object({
  text: z.string(),
  json: z.record(z.string(), z.unknown()).optional(),
  provider: z.string(),
  model: z.string().optional(),
  warnings: z.array(z.string()),
});

export type GenerateResult = z.infer<typeof generateResultSchema>;

export const JOB_STATUSES = ["queued", "running", "succeeded", "failed", "missed", "cancelled"] as const;
export const jobStatusSchema = z.enum(JOB_STATUSES);
export type JobStatus = z.infer<typeof jobStatusSchema>;

export const jobSchema = z.object({
  id: z.string(),
  status: jobStatusSchema,
  /** Why a queued job is on hold: a plan limit, or a provider that needs you to sign in. */
  waitingFor: z.enum(["limit", "login"]).nullable(),
  request: generateRequestSchema,
  scheduleId: z.string().nullable(),
  runAt: z.string(),
  usefulUntil: z.string(),
  nextAttemptAt: z.string(),
  attempts: z.number(),
  createdAt: z.string(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  result: generateResultSchema.nullable(),
  /** The final error, or the latest one while the job is still being retried. */
  error: errorDetailsSchema.nullable(),
});

export type Job = z.infer<typeof jobSchema>;

export const scheduleSchema = z.object({
  id: z.string(),
  name: z.string(),
  cron: z.string(),
  timezone: z.string(),
  enabled: z.boolean(),
  usefulForMinutes: z.number(),
  request: generateRequestSchema,
  nextRunAt: z.string().nullable(),
  lastRunAt: z.string().nullable(),
  /** Runs that never became a job, because the computer was off or the previous run was unfinished. */
  skippedRuns: z.number(),
  createdAt: z.string(),
});

export type Schedule = z.infer<typeof scheduleSchema>;

export const providerStatusSchema = z.object({
  id: z.string(),
  label: z.string(),
  auth: z.enum(["plan", "api-key"]),
  installed: z.boolean(),
  version: z.string().optional(),
  login: z.enum(["signed-in", "signed-out", "unknown"]),
  /** What to do next when something is missing. */
  help: z.string().optional(),
  warnings: z.array(z.string()),
  /** Set while the runner is holding this provider's jobs. */
  onHold: z.object({ reason: z.enum(["limit", "login"]), until: z.string() }).nullable(),
});

export type ProviderStatus = z.infer<typeof providerStatusSchema>;

/** First validation problem as one readable line. */
export function describeIssues(error: z.ZodError): string {
  return error.issues
    .slice(0, 3)
    .map((issue) => (issue.path.length > 0 ? `${issue.path.join(".")}: ${issue.message}` : issue.message))
    .join("; ");
}
