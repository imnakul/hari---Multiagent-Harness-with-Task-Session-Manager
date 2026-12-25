import type { LearnProvider } from "../../../features/learn/model/prefs";
import { HARNESS_TITLE } from "../../../features/sessions/model/session";
import { runInteractiveClaudeHelper } from "../providers/claude/claudeInteractiveHelper";
import { continueHelperAvailable } from "./continueHelper";
import { runHelperPipeline, type HelperFailureKind } from "./helperPipeline";
import { runHarnessHelperPrompt } from "./registry";

/** Learn (fork, L-565): one reply from the chosen model, without tools. */
export type LearnTarget = { provider: LearnProvider; accountId?: string; model?: string };

export type LearnOutcome<T> =
  | { ok: true; value: T }
  | { ok: false; cancelled: boolean; message: string };

const TIMEOUT_MS = 240_000;

const FAILURE_TEXT: Record<HelperFailureKind, string> = {
  auth: "needs sign-in",
  "tool-attempt": "tried a tool",
  cancelled: "was cancelled",
  timeout: "took too long",
  invalid: "gave a reply Learn couldn't read",
  unavailable: "is not available",
  failed: "failed",
};

const CANCELLED = { ok: false, cancelled: true, message: "" } as const;

/** Resolves when `signal` aborts; some helpers can't stop half-way. */
function aborted(signal: AbortSignal): { done: Promise<typeof CANCELLED>; clear: () => void } {
  let onAbort = (): void => undefined;
  const done = new Promise<typeof CANCELLED>((resolve) => {
    onAbort = () => resolve(CANCELLED);
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
  });
  return { done, clear: () => signal.removeEventListener("abort", onAbort) };
}

export async function askLearnAgent<T>(input: {
  target: LearnTarget;
  cwd: string;
  prompt: string;
  /** e.g. effort and fast mode, from the model picker. */
  modelSettings?: Record<string, string>;
  parse: (raw: string) => T | null;
  describeExpected: string;
  signal: AbortSignal;
  isAvailable?: (target: LearnTarget) => boolean;
  run?: (target: LearnTarget, prompt: string, timeoutMs: number) => Promise<string>;
}): Promise<LearnOutcome<T>> {
  const { target, signal } = input;
  const name = HARNESS_TITLE[target.provider];
  const isAvailable = input.isAvailable ?? continueHelperAvailable;
  if (!isAvailable(target)) {
    return { ok: false, cancelled: false, message: `${name} is not available. Check it in Settings → Providers.` };
  }
  const run =
    input.run ??
    ((_target: LearnTarget, prompt: string, timeoutMs: number): Promise<string> => {
      const request = {
        cwd: input.cwd,
        prompt,
        timeoutMs,
        providerAccountId: target.accountId,
        model: target.model,
        ...(input.modelSettings ? { modelSettings: input.modelSettings } : {}),
      };
      // Claude always answers through its own CLI here, on the user's plan.
      return target.provider === "claude"
        ? runInteractiveClaudeHelper({ ...request, signal, purpose: "learn" })
        : runHarnessHelperPrompt(target.provider, request);
    });
  const reply = runHelperPipeline({
    targets: [target],
    prompt: input.prompt,
    outputSchema: {},
    parse: input.parse,
    describeExpected: input.describeExpected,
    perCallTimeoutMs: TIMEOUT_MS,
    deadlineMs: TIMEOUT_MS + 60_000,
    isAvailable: () => true,
    run: (next, prompt, options) => run({ ...next, provider: target.provider }, prompt, options.timeoutMs),
    signal,
  });
  const stop = aborted(signal);
  const result = await Promise.race([reply, stop.done]);
  stop.clear();
  if (signal.aborted) return CANCELLED;
  if (result.ok) return { ok: true, value: result.value };
  if (!("kind" in result) || result.kind === "cancelled") return CANCELLED;
  // The CLI's own reason (sign-in, a usage limit) is what the user needs.
  const detail = result.kind === "failed" && result.message ? ` ${result.message}` : "";
  return { ok: false, cancelled: false, message: `${name} ${FAILURE_TEXT[result.kind]}.${detail}` };
}
