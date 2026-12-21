import {
  loadPromptImproveSettings,
  type PromptImproveSettings,
} from "../../../features/prompt-improve/model/promptImproveStore";
import {
  buildReplySuggestionPrompt,
  parseReplySuggestions,
  type ReplyTurn,
} from "../../../features/prompt-improve/model/replySuggestions";
import type { HarnessId } from "../../../features/sessions/model/session";
import {
  loadAiHelperSettings,
  type AiHelperTarget,
} from "../../../features/settings/model/settings";
import { continueHelperAvailable } from "./continueHelper";
import { runHelperPipeline } from "./helperPipeline";
import { runHarnessHelperPrompt, warmupHarnessText } from "./registry";
import { sessionMetadataHelperTargets } from "./sessionMetadataHelper";

/**
 * Reply suggestions (fork, L-544): one short helper call after an agent reply
 * finishes. It runs outside the chat, with tools off, like Improve prompt.
 */

const TIMEOUT_MS = 45_000;
const DEADLINE_MS = 60_000;

/**
 * Providers whose helper reuses a process that a warm-up starts (L-542 for
 * Antigravity; OpenCode's server). Claude's warm-up starts a different
 * process from its helper's, so warming it would not help (docs/PARKED.md).
 */
const WARM_PROVIDERS: readonly HarnessId[] = ["antigravity-cli", "opencode"];

type Run = (
  target: AiHelperTarget,
  prompt: string,
  timeoutMs: number,
) => Promise<string>;

export function replySuggestionTargets(
  harness: HarnessId,
  settings: PromptImproveSettings = loadPromptImproveSettings(),
): AiHelperTarget[] {
  return sessionMetadataHelperTargets({
    settings: { helper: settings.replySuggestionsHelper ?? settings.helper },
    aiHelper: loadAiHelperSettings(),
    harness,
  });
}

/** Starts the helper's process while the reply is still streaming. */
export function warmReplySuggestionHelper(
  cwd: string,
  harness: HarnessId,
): void {
  const first = replySuggestionTargets(harness)[0];
  if (!first || !WARM_PROVIDERS.includes(first.provider)) return;
  void warmupHarnessText(first.provider, cwd).catch((): void => {});
}

/** Up to 3 next messages for the turn (none when nothing fits), or null when no helper could write them. */
export async function suggestReplies(input: {
  turn: ReplyTurn;
  /** Messages read from the reply that already show, so the AI doesn't repeat them (L-551). */
  offered?: readonly string[];
  cwd: string;
  harness: HarnessId;
  signal?: AbortSignal;
  targets?: AiHelperTarget[];
  isAvailable?: (target: AiHelperTarget) => boolean;
  run?: Run;
}): Promise<string[] | null> {
  const effort = loadPromptImproveSettings().replySuggestionsEffort;
  const run: Run =
    input.run ??
    ((target, prompt, timeoutMs) =>
      runHarnessHelperPrompt(target.provider, {
        cwd: input.cwd,
        prompt,
        timeoutMs,
        providerAccountId: target.accountId,
        model: target.model,
        // Short answers, so Low by default; Settings can change it (L-548).
        ...(effort === "auto" ? {} : { modelSettings: { effort } }),
      }));
  const result = await runHelperPipeline({
    targets: input.targets ?? replySuggestionTargets(input.harness),
    prompt: buildReplySuggestionPrompt(input.turn, input.offered),
    outputSchema: {},
    parse: parseReplySuggestions,
    describeExpected:
      'Only up to 3 short messages, most likely first, one per line, each starting with "- ", or only NONE.',
    perCallTimeoutMs: TIMEOUT_MS,
    deadlineMs: DEADLINE_MS,
    isAvailable: input.isAvailable ?? continueHelperAvailable,
    run: (target, prompt, opts) => run(target, prompt, opts.timeoutMs),
    ...(input.signal ? { signal: input.signal } : {}),
  });
  if (result.ok) return result.value;
  if (result.kind !== "cancelled")
    console.warn(
      `[reply-suggestions] ${result.target?.provider ?? "no helper"} failed (${result.kind}): ${result.message}`,
    );
  return null;
}
