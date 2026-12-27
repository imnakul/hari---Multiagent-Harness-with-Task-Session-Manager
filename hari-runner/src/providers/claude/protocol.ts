import { z } from "zod";
import { RunnerError } from "../../errors.js";
import { classifyMessage } from "../classify.js";
import type { ProviderOutput } from "../types.js";

const PROVIDER = "claude";

const initSchema = z.object({
  type: z.literal("system"),
  subtype: z.literal("init"),
  tools: z.array(z.string()),
  mcp_servers: z.array(z.unknown()).default([]),
  model: z.string().optional(),
  apiKeySource: z.string().optional(),
});

const assistantSchema = z.object({ type: z.literal("assistant"), error: z.string() });

const rateLimitSchema = z.object({
  type: z.literal("rate_limit_event"),
  rate_limit_info: z.object({
    status: z.string(),
    resetsAt: z.number().optional(),
    isUsingOverage: z.boolean().optional(),
  }),
});

const resultSchema = z.object({
  type: z.literal("result"),
  is_error: z.boolean().default(false),
  subtype: z.string().optional(),
  result: z.string().optional(),
  structured_output: z.unknown().optional(),
  stop_reason: z.string().nullish(),
  api_error_status: z.number().nullish(),
});

const eventSchema = z.union([initSchema, assistantSchema, rateLimitSchema, resultSchema]);

function parseEvent(line: string): z.infer<typeof eventSchema> | undefined {
  if (!line.trimStart().startsWith("{")) return undefined;
  let data: unknown;
  try {
    data = JSON.parse(line);
  } catch {
    return undefined;
  }
  return eventSchema.safeParse(data).data;
}

/**
 * Reads Claude Code's line-by-line output for a single answer.
 *
 * Claude Code reports a failed request as `subtype: "success"` with `is_error: true`,
 * so `is_error` decides, never `subtype`.
 */
export class ClaudeOutputReader {
  private readonly auth: "plan" | "api-key";
  private model: string | undefined;
  private errorCode: string | undefined;
  private rateLimit: z.infer<typeof rateLimitSchema>["rate_limit_info"] | undefined;
  private result: z.infer<typeof resultSchema> | undefined;

  constructor(auth: "plan" | "api-key") {
    this.auth = auth;
  }

  /** Returns an error when the run must be stopped immediately. */
  read(line: string): RunnerError | undefined {
    const event = parseEvent(line);
    if (event === undefined) return undefined;
    switch (event.type) {
      case "system":
        this.model = event.model;
        return this.checkStart(event);
      case "assistant":
        this.errorCode = event.error;
        return undefined;
      case "rate_limit_event":
        this.rateLimit = event.rate_limit_info;
        return undefined;
      case "result":
        this.result = event;
        return undefined;
    }
  }

  finish(exitCode: number | null, stderr: string): ProviderOutput {
    const result = this.result;
    if (result === undefined) {
      if (/unknown option/i.test(stderr)) {
        throw new RunnerError("not_installed", "This Claude Code version is too old. Run `claude update`.", { provider: PROVIDER });
      }
      throw classifyMessage(PROVIDER, stderr || `Claude Code exited with code ${String(exitCode)} and no answer.`);
    }
    if (result.is_error || (result.subtype !== undefined && result.subtype !== "success")) throw this.failure(result);
    if (result.stop_reason === "refusal") {
      throw new RunnerError("refused", "Claude declined this request.", { provider: PROVIDER });
    }
    if (result.stop_reason === "max_tokens") {
      throw new RunnerError("invalid_output", "The answer was cut off because it was too long.", { provider: PROVIDER });
    }
    const text = result.result?.trim() ?? "";
    if (text === "" && result.structured_output === undefined) {
      throw new RunnerError("invalid_output", "Claude returned an empty answer.", { provider: PROVIDER });
    }
    const usedExtra = this.auth === "plan" && this.rateLimit?.isUsingOverage === true;
    return {
      text,
      ...(result.structured_output === undefined ? {} : { json: result.structured_output }),
      ...(this.model === undefined ? {} : { model: this.model }),
      warnings: usedExtra ? ["This answer used paid extra usage, because your Claude plan limit was already reached."] : [],
    };
  }

  /** Fail closed: a future version that ignores our flags must not run with tools or on another bill. */
  private checkStart(event: z.infer<typeof initSchema>): RunnerError | undefined {
    const tools = event.tools.filter((tool) => tool !== "StructuredOutput");
    if (tools.length > 0 || event.mcp_servers.length > 0) {
      return new RunnerError("tool_blocked", "Claude Code started with tools switched on, so the job was stopped.", { provider: PROVIDER });
    }
    const source = event.apiKeySource;
    if (source === undefined) return undefined;
    const usesKey = source !== "none" && source !== "oauth";
    if (this.auth === "plan" && usesKey) {
      return new RunnerError(
        "billing_mismatch",
        "Claude Code would bill an API key instead of your plan, so the job was stopped. Run `hari-runner login claude` and choose your subscription.",
        { provider: PROVIDER },
      );
    }
    if (this.auth === "api-key" && !usesKey) {
      return new RunnerError(
        "billing_mismatch",
        'Claude is set to "api-key" but ANTHROPIC_API_KEY is not being used, so the job was stopped.',
        { provider: PROVIDER },
      );
    }
    return undefined;
  }

  private failure(result: z.infer<typeof resultSchema>): RunnerError {
    const message = result.result?.trim() || `Claude Code stopped early (${result.subtype ?? "unknown reason"}).`;
    const status = result.api_error_status ?? undefined;
    const make = (code: RunnerError["code"], resetAt?: Date): RunnerError =>
      new RunnerError(code, message, { provider: PROVIDER, ...(resetAt === undefined ? {} : { resetAt }) });

    if (this.rateLimit?.status === "rejected") {
      const seconds = this.rateLimit.resetsAt;
      return make("limit_reached", seconds === undefined ? undefined : new Date(seconds * 1000));
    }
    if (this.errorCode === "rate_limit" || status === 429) return make("limit_reached");
    if (this.errorCode === "authentication_failed" || status === 401 || status === 403) return make("login_required");
    if (this.errorCode === "billing_error") return make("billing_mismatch");
    if (this.errorCode === "model_not_found") return make("model_unavailable");
    if (this.errorCode === "invalid_request" || status === 400 || status === 413) return make("invalid_request");
    if (status !== undefined) return make("provider_error");
    if (result.subtype === "error_max_structured_output_retries") return make("invalid_output");
    return classifyMessage(PROVIDER, message);
  }
}
