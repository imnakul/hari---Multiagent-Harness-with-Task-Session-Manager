import { errorMessage, RunnerError } from "../../errors.js";
import { classifyMessage } from "../classify.js";

function hasCode(error: unknown, code: string): boolean {
  if (typeof error !== "object" || error === null) return false;
  if (("code" in error && error.code === code) || ("detailCode" in error && error.detailCode === code)) return true;
  return "cause" in error && hasCode(error.cause, code);
}

/** Turn an acpx failure into one of our codes. */
export function toProviderError(provider: string, cause: unknown): RunnerError {
  if (cause instanceof RunnerError) return cause;
  const make = (code: RunnerError["code"], message: string): RunnerError => new RunnerError(code, message, { provider, cause });
  if (hasCode(cause, "AUTH_REQUIRED")) return make("login_required", "Sign-in is needed.");
  if (hasCode(cause, "ACP_MODEL_UNSUPPORTED")) return make("model_unavailable", errorMessage(cause));
  return classifyMessage(provider, errorMessage(cause));
}

/**
 * Antigravity reports some failures as a normal, successful answer that starts with
 * this marker. Without the check, the error text would be published as the result.
 */
const IN_ANSWER_ERROR = /(?:^|\n)\s*⚠ agent executor error:\s*(?<detail>[\s\S]*)/u;

export function errorInsideAnswer(provider: string, answer: string): RunnerError | undefined {
  const detail = IN_ANSWER_ERROR.exec(answer)?.groups?.["detail"];
  if (detail === undefined) return undefined;
  const status = /\bError (\d{3})\b/.exec(detail)?.[1];
  const summary = /Message: ([^\n]*?)(?:, Status:|$)/.exec(detail)?.[1] ?? detail.slice(0, 300).trim();
  if (status === "429") return new RunnerError("limit_reached", summary, { provider });
  if (status === "401" || status === "403") return new RunnerError("login_required", summary, { provider });
  // Classify on the full detail, because the useful reason code comes after the message.
  return new RunnerError(classifyMessage(provider, detail).code, summary, { provider });
}
