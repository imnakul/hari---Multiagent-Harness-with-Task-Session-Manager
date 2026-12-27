import { z } from "zod";

/** Every way a job can go wrong, in terms an app can act on. */
export const ERROR_CODES = [
  "invalid_request",
  "not_installed",
  "login_required",
  "limit_reached",
  "billing_mismatch",
  "model_unavailable",
  "tool_blocked",
  "refused",
  "invalid_output",
  "timeout",
  "provider_error",
  "cancelled",
  "missed",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/** JSON form of a {@link RunnerError}, used by the HTTP API and the database. */
export const errorDetailsSchema = z.object({
  code: z.enum(ERROR_CODES),
  message: z.string(),
  provider: z.string().optional(),
  /** When the plan limit resets, if the provider told us. */
  resetAt: z.string().optional(),
});

export type ErrorDetails = z.infer<typeof errorDetailsSchema>;

/** The only error type providers and the job engine throw on purpose. */
export class RunnerError extends Error {
  readonly code: ErrorCode;
  readonly provider: string | undefined;
  readonly resetAt: Date | undefined;

  constructor(
    code: ErrorCode,
    message: string,
    details: { provider?: string; resetAt?: Date; cause?: unknown } = {},
  ) {
    super(message, { cause: details.cause });
    this.name = "RunnerError";
    this.code = code;
    this.provider = details.provider;
    this.resetAt = details.resetAt;
  }

  toDetails(): ErrorDetails {
    return {
      code: this.code,
      message: this.message,
      ...(this.provider === undefined ? {} : { provider: this.provider }),
      ...(this.resetAt === undefined ? {} : { resetAt: this.resetAt.toISOString() }),
    };
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Wrap anything unexpected so callers only ever deal with {@link RunnerError}. */
export function toRunnerError(error: unknown, provider?: string): RunnerError {
  if (error instanceof RunnerError) return error;
  return new RunnerError("provider_error", errorMessage(error), {
    cause: error,
    ...(provider === undefined ? {} : { provider }),
  });
}
