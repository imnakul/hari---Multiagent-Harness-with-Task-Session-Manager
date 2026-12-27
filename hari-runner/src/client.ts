import { z } from "zod";
import {
  generateResultSchema,
  jobSchema,
  providerStatusSchema,
  scheduleSchema,
  type GenerateRequest,
  type GenerateResult,
  type Job,
  type JobRequest,
  type JobStatus,
  type ProviderStatus,
  type Schedule,
  type ScheduleRequest,
} from "./schemas.js";

export type { GenerateRequest, GenerateResult, Job, JobRequest, JobStatus, ProviderStatus, Schedule, ScheduleRequest };

const errorBodySchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    provider: z.string().optional(),
    resetAt: z.string().optional(),
  }),
});

const okSchema = z.object({ ok: z.literal(true) });

/** Thrown for every failed call. `code` is one of the codes in docs/API.md, or `unreachable`. */
export class HariRunnerError extends Error {
  readonly code: string;
  readonly status: number;
  readonly provider: string | undefined;
  readonly resetAt: string | undefined;

  constructor(message: string, details: { code: string; status: number; provider?: string | undefined; resetAt?: string | undefined; cause?: unknown }) {
    super(message, { cause: details.cause });
    this.name = "HariRunnerError";
    this.code = details.code;
    this.status = details.status;
    this.provider = details.provider;
    this.resetAt = details.resetAt;
  }
}

export type ClientOptions = {
  /** From `hari-runner token`. Keep it on a server or in a desktop app, never in public web code. */
  token: string;
  /** Defaults to `http://127.0.0.1:4777`. */
  url?: string;
};

export type HariRunnerClient = {
  generate: (request: GenerateRequest, signal?: AbortSignal) => Promise<GenerateResult & { jobId: string }>;
  createJob: (request: JobRequest) => Promise<Job>;
  getJob: (id: string) => Promise<Job>;
  listJobs: (filter?: { status?: JobStatus; limit?: number }) => Promise<Job[]>;
  cancelJob: (id: string) => Promise<Job>;
  retryJob: (id: string) => Promise<Job>;
  createSchedule: (request: ScheduleRequest) => Promise<Schedule>;
  listSchedules: () => Promise<Schedule[]>;
  setScheduleEnabled: (id: string, enabled: boolean) => Promise<Schedule>;
  deleteSchedule: (id: string) => Promise<void>;
  providers: () => Promise<ProviderStatus[]>;
  resumeProvider: (id: string) => Promise<void>;
};

/** Small typed client for apps. Uses only `fetch`, so it works in Node, Electron, Bun and Deno. */
export function createClient({ token, url = "http://127.0.0.1:4777" }: ClientOptions): HariRunnerClient {
  async function call<T>(schema: z.ZodType<T>, method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    let response: Response;
    try {
      response = await fetch(new URL(path, url), {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        ...(signal === undefined ? {} : { signal }),
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new HariRunnerError(`hari-runner is not running at ${url}. Start it with \`hari-runner start\`.`, {
        code: "unreachable",
        status: 0,
        cause: error,
      });
    }
    const data: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      const parsed = errorBodySchema.safeParse(data);
      const details = parsed.success ? parsed.data.error : { code: "unexpected_response", message: `hari-runner answered with status ${response.status}.` };
      throw new HariRunnerError(details.message, { status: response.status, ...details });
    }
    return schema.parse(data);
  }

  const byId = (group: string, id: string, action = ""): string => `/v1/${group}/${encodeURIComponent(id)}${action}`;

  return {
    generate: (request, signal) => call(generateResultSchema.extend({ jobId: z.string() }), "POST", "/v1/generate", request, signal),
    createJob: (request) => call(jobSchema, "POST", "/v1/jobs", request),
    getJob: (id) => call(jobSchema, "GET", byId("jobs", id)),
    listJobs: async (filter = {}) => {
      const query = new URLSearchParams();
      if (filter.status !== undefined) query.set("status", filter.status);
      if (filter.limit !== undefined) query.set("limit", String(filter.limit));
      return (await call(z.object({ jobs: z.array(jobSchema) }), "GET", `/v1/jobs?${query.toString()}`)).jobs;
    },
    cancelJob: (id) => call(jobSchema, "POST", byId("jobs", id, "/cancel")),
    retryJob: (id) => call(jobSchema, "POST", byId("jobs", id, "/retry")),
    createSchedule: (request) => call(scheduleSchema, "POST", "/v1/schedules", request),
    listSchedules: async () => (await call(z.object({ schedules: z.array(scheduleSchema) }), "GET", "/v1/schedules")).schedules,
    setScheduleEnabled: (id, enabled) => call(scheduleSchema, "PATCH", byId("schedules", id), { enabled }),
    deleteSchedule: async (id) => { await call(okSchema, "DELETE", byId("schedules", id)); },
    providers: async () => (await call(z.object({ providers: z.array(providerStatusSchema) }), "GET", "/v1/providers")).providers,
    resumeProvider: async (id) => { await call(okSchema, "POST", byId("providers", id, "/resume")); },
  };
}
