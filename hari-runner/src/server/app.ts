import { createHash, timingSafeEqual } from "node:crypto";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { RunnerError, toRunnerError, type ErrorCode, type ErrorDetails } from "../errors.js";
import type { JobEngine } from "../jobs/engine.js";
import type { Logger } from "../logger.js";
import { describeIssues, generateRequestSchema, jobRequestSchema, jobStatusSchema, scheduleRequestSchema } from "../schemas.js";
import { VERSION } from "../version.js";

const MAX_BODY_BYTES = 1024 * 1024;
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 413 | 422 | 429 | 500 | 502 | 503 | 504;

const STATUS_BY_CODE: Record<ErrorCode, ErrorStatus> = {
  invalid_request: 400,
  not_installed: 503,
  login_required: 503,
  limit_reached: 429,
  billing_mismatch: 503,
  model_unavailable: 422,
  tool_blocked: 502,
  refused: 422,
  invalid_output: 502,
  timeout: 504,
  provider_error: 502,
  cancelled: 409,
  missed: 503,
};

const listQuerySchema = z.object({
  status: jobStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export type AppOptions = {
  engine: JobEngine;
  token: string;
  allowedOrigins: readonly string[];
  logger: Logger;
};

/** Hashing first makes both sides the same length, which a constant-time comparison needs. */
function sameSecret(left: string, right: string): boolean {
  const digest = (value: string): Buffer => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(left), digest(right));
}

function hostName(header: string | undefined): string {
  return (header ?? "").toLowerCase().replace(/:\d+$/, "");
}

async function readBody<T>(context: Context, schema: z.ZodType<T>): Promise<T> {
  let data: unknown;
  try {
    data = await context.req.json();
  } catch (error) {
    if (error instanceof HTTPException) throw error;
    throw new RunnerError("invalid_request", "The request body is not valid JSON.", { cause: error });
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new RunnerError("invalid_request", describeIssues(parsed.error));
  return parsed.data;
}

function errorResponse(context: Context, status: ErrorStatus, error: ErrorDetails | { code: string; message: string }): Response {
  return context.json({ error }, status);
}

function notFound(context: Context, what: string): Response {
  return errorResponse(context, 404, { code: "not_found", message: `No ${what} with this id.` });
}

/** The local HTTP API. See docs/API.md. */
export function createApp({ engine, token, allowedOrigins, logger }: AppOptions): Hono {
  const origins = new Set(allowedOrigins.map((origin) => new URL(origin).origin));
  const app = new Hono();

  app.onError((error, context) => {
    if (error instanceof HTTPException) {
      const tooLarge = error.status === 413;
      return errorResponse(context, tooLarge ? 413 : 400, {
        code: "invalid_request",
        message: tooLarge ? "The request is larger than 1 MB." : error.message,
      });
    }
    if (!(error instanceof RunnerError)) {
      logger.warn("request failed", { path: context.req.path, reason: toRunnerError(error).message });
      return errorResponse(context, 500, { code: "internal_error", message: "Something went wrong in hari-runner. Check its log." });
    }
    if (error.resetAt) {
      context.header("Retry-After", String(Math.max(1, Math.ceil((error.resetAt.getTime() - Date.now()) / 1000))));
    }
    return errorResponse(context, STATUS_BY_CODE[error.code], error.toDetails());
  });
  app.notFound((context) => errorResponse(context, 404, { code: "not_found", message: "Unknown address. See docs/API.md." }));

  // A website can point its own domain at 127.0.0.1 (DNS rebinding). Its Host header gives it away.
  app.use(async (context, next) => {
    if (!LOCAL_HOSTS.has(hostName(context.req.header("host")))) {
      return errorResponse(context, 403, { code: "forbidden", message: "Use http://127.0.0.1 to reach hari-runner." });
    }
    const origin = context.req.header("origin");
    if (origin !== undefined && !origins.has(origin)) {
      return errorResponse(context, 403, { code: "forbidden", message: `Add ${origin} to allowedOrigins in the config to use it from this page.` });
    }
    await next();
    return undefined;
  });
  app.use(cors({ origin: [...origins], allowMethods: ["GET", "POST", "PATCH", "DELETE"], allowHeaders: ["Authorization", "Content-Type"] }));

  app.get("/v1/health", (context) => context.json({ ok: true, name: "hari-runner", version: VERSION }));

  app.use(async (context, next) => {
    const given = /^Bearer (.+)$/.exec(context.req.header("authorization") ?? "")?.[1];
    if (given === undefined || !sameSecret(given, token)) {
      return errorResponse(context, 401, { code: "unauthorized", message: "Missing or wrong token. Run `hari-runner token` to see it." });
    }
    await next();
    return undefined;
  });
  app.use(bodyLimit({ maxSize: MAX_BODY_BYTES }));

  app.get("/v1/providers", async (context) => context.json({ providers: await engine.checkProviders() }));
  app.post("/v1/providers/:id/resume", (context) =>
    engine.resumeProvider(context.req.param("id")) ? context.json({ ok: true }) : notFound(context, "provider"),
  );

  app.post("/v1/generate", async (context) => {
    const request = await readBody(context, generateRequestSchema);
    // Closing the connection cancels the job, so an abandoned request does not use up the plan.
    return context.json(await engine.generate(request, context.req.raw.signal));
  });

  app.post("/v1/jobs", async (context) => {
    const { job, created } = engine.createJob(await readBody(context, jobRequestSchema));
    return context.json(job, created ? 201 : 200);
  });
  app.get("/v1/jobs", (context) => {
    const query = listQuerySchema.safeParse(context.req.query());
    if (!query.success) throw new RunnerError("invalid_request", describeIssues(query.error));
    const { status, limit } = query.data;
    return context.json({ jobs: engine.listJobs({ limit, ...(status === undefined ? {} : { status }) }) });
  });
  app.get("/v1/jobs/:id", (context) => {
    const job = engine.getJob(context.req.param("id"));
    return job ? context.json(job) : notFound(context, "job");
  });
  app.post("/v1/jobs/:id/cancel", (context) => {
    const job = engine.cancelJob(context.req.param("id"));
    return job ? context.json(job) : notFound(context, "job");
  });
  app.post("/v1/jobs/:id/retry", (context) => {
    const job = engine.retryJob(context.req.param("id"));
    return job ? context.json(job) : notFound(context, "job");
  });

  app.post("/v1/schedules", async (context) =>
    context.json(engine.createSchedule(await readBody(context, scheduleRequestSchema)), 201),
  );
  app.get("/v1/schedules", (context) => context.json({ schedules: engine.listSchedules() }));
  app.patch("/v1/schedules/:id", async (context) => {
    const { enabled } = await readBody(context, z.strictObject({ enabled: z.boolean() }));
    const schedule = engine.setScheduleEnabled(context.req.param("id"), enabled);
    return schedule ? context.json(schedule) : notFound(context, "schedule");
  });
  app.delete("/v1/schedules/:id", (context) =>
    engine.deleteSchedule(context.req.param("id")) ? context.json({ ok: true }) : notFound(context, "schedule"),
  );

  return app;
}
