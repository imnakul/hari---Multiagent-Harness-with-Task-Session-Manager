import { RunnerError } from "../errors.js";

/**
 * Last-resort reading of a provider's error text, used only when it sent no
 * machine-readable code. Unknown text stays a retryable `provider_error`.
 */
export function classifyMessage(provider: string, message: string): RunnerError {
  const text = message.trim() || "The provider stopped without explaining why.";
  const make = (code: RunnerError["code"]): RunnerError => new RunnerError(code, text, { provider });
  if (/usage limit|quota (?:reached|exceeded|exhausted)|exceeded your current quota|RESOURCE_EXHAUSTED|limit reached/i.test(text)) {
    return make("limit_reached");
  }
  if (/not logged in|please (?:run \/login|sign in|log in)|authentication (?:required|failed)|UNAUTHENTICATED|invalid api key|API_KEY_INVALID|\b401\b/i.test(text)) {
    return make("login_required");
  }
  if (/model\b.*(?:not found|does not exist|may not exist|not supported)/i.test(text)) return make("model_unavailable");
  return make("provider_error");
}
