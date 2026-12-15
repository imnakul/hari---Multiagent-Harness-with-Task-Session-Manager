import {
  SKILL_ICON_IDS,
  SKILL_TYPES,
  SKILL_TYPE_HINTS,
  isSkillIconId,
  isSkillType,
  type SkillIconId,
  type SkillType,
} from "../../../features/skills/model/skillTypes";
import { HARNESS_TITLE } from "../../../features/sessions/model/session";
import {
  loadAiHelperSettings,
  type AiHelperSettings,
  type AiHelperTarget,
} from "../../../features/settings/model/settings";
import { continueHelperAvailable } from "./continueHelper";
import {
  runHelperPipeline,
  type HelperFailureKind,
  type HelperResult,
} from "./helperPipeline";
import { runHarnessHelperPrompt } from "./registry";
import { whiteboardAgentTargets } from "./whiteboardHelper";
import { SKILL_TYPES_OUTPUT_SCHEMA } from "./helperSchemas";

/**
 * Fork (L-521): the Skills page's "Sort with AI" run. One call sorts a batch of
 * skills into types and gives each an icon; the answers land in the `auto` half
 * of `skill-types.json`, so a user's own choice is never overwritten.
 */
export type SkillForSorting = {
  readonly name: string;
  readonly description: string;
};

export type SkillTypeChoice = { type: SkillType; icon?: SkillIconId };

export type SkillTypeOutcome =
  | { ok: true; choices: Record<string, SkillTypeChoice>; helper: AiHelperTarget }
  | { ok: false; cancelled: boolean; message: string };

/** How many skills go in one call: enough for a short list, small enough to read. */
export const SKILL_BATCH = 40;
const PER_CALL_TIMEOUT_MS = 90_000;
const DEADLINE_MS = 150_000;
/** Long descriptions are cut; the first lines say what a skill is for. */
const DESCRIPTION_LIMIT = 220;

const FAILURE_TEXT: Record<HelperFailureKind, string> = {
  auth: "needs you to sign in",
  "tool-attempt": "tried to use a tool, so MonoCode stopped it",
  cancelled: "was cancelled",
  timeout: "took too long",
  invalid: "gave an answer MonoCode could not read",
  unavailable: "is not available",
  failed: "failed",
};

function shorten(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > DESCRIPTION_LIMIT
    ? `${line.slice(0, DESCRIPTION_LIMIT)}…`
    : line;
}

export function buildSkillTypePrompt(skills: readonly SkillForSorting[]): string {
  const types = SKILL_TYPES.map(
    (type) => `- ${type}: ${SKILL_TYPE_HINTS[type]}`,
  ).join("\n");
  const list = skills
    .map((skill) => `- ${skill.name}: ${shorten(skill.description) || "(no description)"}`)
    .join("\n");
  return [
    "Sort these agent skills by the kind of work each one is for, and give each one an icon.",
    "",
    "Types (use the id on the left, exactly):",
    types,
    "",
    `Icon ids (use one of these, exactly): ${SKILL_ICON_IDS.join(", ")}`,
    "",
    "Skills:",
    list,
    "",
    "Answer with JSON only, no prose and no code fence:",
    '{"skills":[{"name":"<the name exactly as above>","type":"<type id>","icon":"<icon id>"}]}',
    "Include every skill once. Pick the icon that best shows what the skill does.",
  ].join("\n");
}

/** Reads the reply, keeping only rows for skills that were asked about. */
export function parseSkillTypeReply(
  raw: string,
  asked: readonly string[],
): Record<string, SkillTypeChoice> | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
  const rows = (parsed as { skills?: unknown })?.skills;
  if (!Array.isArray(rows)) return null;
  const wanted = new Set(asked);
  const choices: Record<string, SkillTypeChoice> = {};
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const { name, type, icon } = row as Record<string, unknown>;
    if (typeof name !== "string" || !wanted.has(name)) continue;
    if (!isSkillType(type)) continue;
    // An icon id MonoCode does not know is dropped; the type's own icon stands in.
    choices[name] = isSkillIconId(icon) ? { type, icon } : { type };
  }
  return Object.keys(choices).length ? choices : null;
}

/** The AI helper settings first, then any helper that is signed in. */
export function skillTypeTargets(
  settings: AiHelperSettings = loadAiHelperSettings(),
  isAvailable: (target: AiHelperTarget) => boolean = continueHelperAvailable,
): AiHelperTarget[] {
  return whiteboardAgentTargets(settings, isAvailable);
}

export type SkillSortProgress = { done: number; total: number };

export async function categoriseSkills(input: {
  skills: readonly SkillForSorting[];
  cwd: string;
  signal?: AbortSignal;
  onProgress?: (progress: SkillSortProgress) => void;
  targets?: AiHelperTarget[];
  isAvailable?: (target: AiHelperTarget) => boolean;
  run?: (
    target: AiHelperTarget,
    prompt: string,
    timeoutMs: number,
    outputSchema: Record<string, unknown>,
  ) => Promise<string>;
}): Promise<SkillTypeOutcome> {
  const isAvailable = input.isAvailable ?? continueHelperAvailable;
  const targets = input.targets ?? skillTypeTargets(loadAiHelperSettings(), isAvailable);
  if (!targets.length) {
    return {
      ok: false,
      cancelled: false,
      message: "No AI helper is available. Check Settings → Chat → AI helper.",
    };
  }
  if (!input.skills.length) {
    return { ok: true, choices: {}, helper: targets[0] };
  }
  const run =
    input.run ??
    ((target, prompt, timeoutMs, outputSchema) =>
      runHarnessHelperPrompt(target.provider, {
        cwd: input.cwd,
        prompt,
        timeoutMs,
        providerAccountId: target.accountId,
        model: target.model,
        ...(target.provider === "codex" ? { outputSchema } : {}),
      }));

  const batches: SkillForSorting[][] = [];
  for (let at = 0; at < input.skills.length; at += SKILL_BATCH) {
    batches.push(input.skills.slice(at, at + SKILL_BATCH));
  }
  const choices: Record<string, SkillTypeChoice> = {};
  let helper: AiHelperTarget | null = null;
  let done = 0;
  for (const batch of batches) {
    if (input.signal?.aborted) return { ok: false, cancelled: true, message: "" };
    const asked = batch.map((skill) => skill.name);
    const result: HelperResult<Record<string, SkillTypeChoice>> = await runHelperPipeline({
      // Once one helper has answered, stay with it for the rest of the batches.
      targets: helper ? [helper] : targets,
      prompt: buildSkillTypePrompt(batch),
      outputSchema: SKILL_TYPES_OUTPUT_SCHEMA,
      parse: (raw: string) => parseSkillTypeReply(raw, asked),
      describeExpected: 'JSON {"skills": [{"name": string, "type": string, "icon": string}]}',
      perCallTimeoutMs: PER_CALL_TIMEOUT_MS,
      deadlineMs: DEADLINE_MS,
      isAvailable,
      signal: input.signal,
      run: (target, prompt, opts) =>
        run(target, prompt, opts.timeoutMs, opts.outputSchema ?? SKILL_TYPES_OUTPUT_SCHEMA),
    });
    if (input.signal?.aborted) return { ok: false, cancelled: true, message: "" };
    if (!result.ok) {
      if (result.kind === "cancelled") return { ok: false, cancelled: true, message: "" };
      // Whatever came back before the failure is still worth keeping.
      if (Object.keys(choices).length && helper) {
        return { ok: true, choices, helper };
      }
      const name = result.target ? HARNESS_TITLE[result.target.provider] : "The AI helper";
      return {
        ok: false,
        cancelled: false,
        message: `Couldn't sort the skills: ${name} ${FAILURE_TEXT[result.kind]}.`,
      };
    }
    helper = result.target ?? targets[0];
    Object.assign(choices, result.value);
    done += batch.length;
    input.onProgress?.({ done, total: input.skills.length });
  }
  return { ok: true, choices, helper: helper ?? targets[0] };
}
