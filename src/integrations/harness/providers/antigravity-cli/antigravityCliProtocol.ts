import type {
  AgentModel,
  ModelSetting,
} from "../../../../features/sessions/model/models";
import {
  attachmentPathText,
  isVisionImage,
  normalizeImageMime,
} from "../../../../features/sessions/model/attachments";
import type { Attachment, RuntimeMode } from "../../../../features/sessions/model/session";
import type { ProcessedUsage } from "../../../../features/sessions/model/tokenAccounting";
import type { UserQuestion } from "../../../../features/sessions/model/userQuestion";
import {
  nativeCommandInvocation,
  type NativeCommand,
} from "../../core/nativeCommands";
import type { HarnessEvent } from "../../core/types";
import {
  asRecord,
  eventsFromAcpUpdate,
  type AntigravityPermissionRequest,
} from "../antigravity/antigravityProtocol";

export const CLI_HELP =
  "Install the official agy CLI, sign in once by running agy in a terminal, then Recheck Antigravity in Providers.";

export function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

/** agy conversation IDs are UUIDs in both its stream-json and ACP modes. */
export function nativeConversationId(value: unknown): string | undefined {
  return typeof value === "string" &&
    /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(value)
    ? value
    : undefined;
}

export function cliAgentName(settings?: Record<string, string>): string {
  const agent = settings?.antigravityAgent ?? "default";
  if (!/^[a-z\d][a-z\d_.-]{0,127}$/i.test(agent))
    throw new Error("Invalid Antigravity agent name. Choose an available agent or Default agent.");
  return agent;
}

/**
 * Fork (L-431): `agy acp` speaks the Agent Client Protocol over stdio. The
 * agent is fixed per process; model, thinking level and mode are set per turn
 * over the protocol, so they never need a restart.
 */
export function acpSpawnArgs(agent: string): string[] {
  return agent === "default" ? ["acp"] : ["acp", "--agent", agent];
}

export type AcpModeId = "default" | "accept-edits" | "auto" | "plan";

/**
 * agy's native modes. Full access runs in `auto` and MonoCode allows whatever
 * agy still asks about, so a mode change never needs a new process.
 */
export function acpModeId(runtimeMode: RuntimeMode, planning = false): AcpModeId {
  if (planning) return "plan";
  if (runtimeMode === "auto-accept-edits") return "accept-edits";
  if (runtimeMode === "auto" || runtimeMode === "full-access") return "auto";
  return "default";
}

export type AcpPromptBlock =
  | { type: "text"; text: string }
  | { type: "image"; mimeType: string; data: string };

/**
 * agy accepts images natively. Every other attachment still travels as the
 * path of its saved copy (L-209), which its own tools open.
 */
export function acpPromptBlocks(
  text: string,
  attachments: Attachment[] = [],
  imagesAllowed = true,
): AcpPromptBlock[] {
  const images = imagesAllowed
    ? attachments.filter((file) => !!file.data && isVisionImage(file.mimeType))
    : [];
  const rest = attachments.filter((file) => !images.includes(file));
  const body = cliPromptText(text, rest);
  const blocks: AcpPromptBlock[] = body.trim() ? [{ type: "text", text: body }] : [];
  for (const file of images)
    blocks.push({ type: "image", mimeType: normalizeImageMime(file.mimeType), data: file.data ?? "" });
  return blocks;
}

/** agy reports Windows file locations as `/C:/…` paths. */
export function agyPath(path: string): string {
  return /^\/[a-z]:[\\/]/i.test(path) ? path.slice(1) : path;
}

const OUTPUT_LIMIT = 8_000;

/**
 * agy names its tool inputs in PascalCase (`CommandLine`, `Path`) and returns
 * command output as `{output, exit_code}`. Normalize them so tool rows show the
 * real command, file and output instead of a bare tool name.
 */
export function antigravityAcpEvents(params: unknown): HarnessEvent[] {
  const rec = asRecord(params);
  const update = asRecord(rec?.update);
  if (!update) return [];
  const kind = update.sessionUpdate;
  if (kind !== "tool_call" && kind !== "tool_call_update")
    return eventsFromAcpUpdate(params);
  const rawInput = asRecord(update.rawInput) ?? asRecord(update.args);
  const rawOutput = asRecord(update.rawOutput);
  const command =
    rawInput?.CommandLine ?? rawInput?.commandLine ?? rawInput?.command_line ?? rawInput?.command;
  const path = rawInput?.Path ?? rawInput?.AbsolutePath ?? rawInput?.path;
  const output =
    rawOutput?.output ?? rawOutput?.combinedOutput ?? rawOutput?.combined_output;
  const exitCode = rawOutput?.exit_code ?? rawOutput?.exitCode;
  const locations = Array.isArray(update.locations)
    ? update.locations.map((item) => {
        const location = asRecord(item);
        return location && typeof location.path === "string"
          ? { ...location, path: agyPath(location.path) }
          : item;
      })
    : update.locations;
  const outputText =
    typeof output === "string"
      ? output.length > OUTPUT_LIMIT
        ? `…\n${output.slice(-OUTPUT_LIMIT)}`
        : output
      : undefined;
  const events = eventsFromAcpUpdate({
    ...rec,
    update: {
      ...update,
      ...(locations !== undefined ? { locations } : {}),
      ...(rawInput
        ? {
            rawInput: {
              ...rawInput,
              ...(typeof command === "string" ? { command } : {}),
              ...(typeof path === "string" ? { path: agyPath(path) } : {}),
            },
          }
        : {}),
      ...(typeof command === "string" && !update.kind ? { kind: "execute" } : {}),
      ...(outputText !== undefined ? { rawOutput: outputText } : {}),
    },
  });
  if (typeof exitCode !== "number" || exitCode === 0) return events;
  return events.map((event) =>
    event.type === "tool.updated" && event.status === "completed"
      ? { ...event, status: "failed" }
      : event,
  );
}

/** Per-turn token counts from the `session/prompt` result. */
export function acpTurnUsage(result: unknown): ProcessedUsage | undefined {
  const usage = record(record(result)?.usage);
  if (!usage) return undefined;
  const count = (key: string): number => {
    const value = usage[key];
    return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
  };
  if (!["inputTokens", "outputTokens", "totalTokens"].some((key) => typeof usage[key] === "number"))
    return undefined;
  const input = count("inputTokens");
  const output = count("outputTokens");
  return {
    input,
    output,
    total: typeof usage.totalTokens === "number" ? count("totalTokens") : input + output,
    cachedInput: count("cachedReadTokens"),
    reasoning: count("thoughtTokens"),
  };
}

/** Slash commands agy advertised for this session. */
export function acpCommandsFromUpdate(params: unknown): NativeCommand[] | null {
  const update = asRecord(asRecord(params)?.update);
  if (update?.sessionUpdate !== "available_commands_update") return null;
  const raw = update.availableCommands ?? update.available_commands;
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>(REPORT_COMMANDS);
  return raw.flatMap((item): NativeCommand[] => {
    const entry = asRecord(item);
    const name = typeof entry?.name === "string" ? entry.name.trim().replace(/^\//, "") : "";
    if (!entry || !name || seen.has(name)) return [];
    seen.add(name);
    const hint = asRecord(entry.input)?.hint;
    return [
      {
        name,
        description: typeof entry.description === "string" ? entry.description.trim() : "",
        invocation: nativeCommandInvocation("antigravity-cli", name),
        source: "antigravity-cli",
        ...(typeof hint === "string" && hint.trim() ? { inputHint: hint.trim() } : {}),
      },
    ];
  });
}

const REPORT_COMMANDS = ["usage", "quota", "credits", "models", "model"];

/** Read-only reports run as one short `agy` process, outside the chat. */
export const REPORT_COMMAND_LIST: NativeCommand[] = [
  {
    name: "usage",
    invocation: "usage",
    description: "Read the CLI's model quota report",
    source: "antigravity-cli",
    aliases: ["quota"],
  },
  {
    name: "models",
    invocation: "models",
    description: "List installed CLI models",
    source: "antigravity-cli",
  },
  {
    name: "credits",
    invocation: "credits",
    description: "Read the CLI's account credit report",
    source: "antigravity-cli",
  },
];

/**
 * agy asks its fixed-choice questions through `session/request_permission`
 * with an `interaction_` call ID. They are questions, never approvals.
 */
export function isAcpQuestion(request: AntigravityPermissionRequest): boolean {
  return !!request.callId?.startsWith("interaction_");
}

export function questionFromPermission(
  request: AntigravityPermissionRequest,
  params: unknown,
): UserQuestion | null {
  if (!request.callId || request.optionIds.length === 0) return null;
  if (new Set(request.optionIds).size !== request.optionIds.length) return null;
  const rawOptions = asRecord(params)?.options;
  const options: unknown[] = Array.isArray(rawOptions) ? rawOptions : [];
  const names = new Map<string, string>();
  for (const item of options) {
    const option = asRecord(item);
    if (typeof option?.optionId === "string" && typeof option.name === "string")
      names.set(option.optionId, option.name.trim());
  }
  const prompt = request.title.trim() || "Choose an option.";
  return {
    id: request.callId,
    header: "Question",
    prompt: prompt.length > 512 ? `${prompt.slice(0, 509)}...` : prompt,
    multiSelect: false,
    allowCustom: false,
    options: request.optionIds.map((id) => ({ id, label: names.get(id) || id })),
  };
}

/** Only a conversation agy no longer has may be replaced by a new one. */
export function acpSessionMissing(error: unknown): boolean {
  const detail = error instanceof Error ? error.message : String(error);
  return /session.*not found|not found.*session|no such session|unknown session|conversation.*not found|does not exist/i.test(
    detail,
  );
}

export function acpTurnError(error: unknown): Error {
  const detail = (error instanceof Error ? error.message : String(error)).trim();
  if (/auth|sign.?in|log.?in|credential|keyring/i.test(detail))
    return new Error(`Antigravity authentication required. ${CLI_HELP}`);
  return new Error(detail ? `Antigravity turn failed: ${detail}` : "Antigravity turn failed.");
}

export function acpStartupError(error: unknown): Error {
  const detail = (error instanceof Error ? error.message : String(error)).trim();
  if (/auth|sign.?in|log.?in|credential|keyring/i.test(detail))
    return new Error(`Antigravity authentication required. ${CLI_HELP}`);
  return new Error(detail ? `Antigravity could not start: ${detail}` : `Antigravity could not start. ${CLI_HELP}`);
}

const EFFORTS = ["low", "medium", "high", "xhigh"];
const VARIANT = /^(.+)-(low|medium|high|xhigh)$/;
const EFFORT_LABEL: Record<string, string> = { xhigh: "Extra High" };

function effortSetting(values: string[]): ModelSetting {
  return {
    id: "effort",
    label: "Reasoning",
    kind: "select",
    value: values.includes("high") ? "high" : values[values.length - 1],
    options: values.map((value) => ({
      value,
      label: EFFORT_LABEL[value] ?? value[0].toUpperCase() + value.slice(1),
    })),
  };
}

/**
 * agy names its reasoning level in the slug (`gemini-3.8-flash-high`), so the
 * Reasoning choice picks the matching listed variant. A saved level the model
 * does not list keeps the saved slug instead of inventing one.
 */
export function cliModelSlug(
  slug: string,
  effort: string | undefined,
  models: AgentModel[],
): string {
  const variant = slug.match(VARIANT);
  if (!variant || !effort || effort === variant[2]) return slug;
  const group = models.find(
    (model) => model.nativeId?.match(VARIANT)?.[1] === variant[1],
  );
  const listed = group?.settings?.find((setting) => setting.id === "effort");
  return listed?.options.some((option) => option.value === effort)
    ? `${variant[1]}-${effort}`
    : slug;
}

/**
 * The official `agy models` output is a slug followed by its display name.
 * Variants that differ only by reasoning level become one model whose
 * Reasoning setting picks the variant.
 */
export function cliModels(output: string): AgentModel[] {
  const seen = new Set<string>();
  const rows = output
    .replace(/\x1b\[[0-9;]*m/g, "")
    .split(/\r?\n/)
    .flatMap((line) => {
      const match = line
        .trim()
        .match(/^([a-z\d][a-z\d._/-]*)(?:\t+| {2,})(.+)$/i);
      if (
        !match ||
        ["model", "slug", "name"].includes(match[1].toLowerCase()) ||
        seen.has(match[1])
      )
        return [];
      seen.add(match[1]);
      return [{ slug: match[1], name: match[2].trim() }];
    });
  const levels = new Map<string, string[]>();
  for (const row of rows) {
    const variant = row.slug.match(VARIANT);
    if (variant)
      levels.set(variant[1], [...(levels.get(variant[1]) ?? []), variant[2]]);
  }
  const grouped = new Set<string>();
  return rows.flatMap((row): AgentModel[] => {
    const base = row.slug.match(VARIANT)?.[1];
    const values = base ? (levels.get(base) ?? []) : [];
    if (!base || values.length < 2)
      return [
        {
          id: `antigravity-cli:${row.slug}`,
          harness: "antigravity-cli",
          nativeId: row.slug,
          name: row.name,
        },
      ];
    if (grouped.has(base)) return [];
    grouped.add(base);
    const setting = effortSetting(
      EFFORTS.filter((value) => values.includes(value)),
    );
    const slug = `${base}-${setting.value}`;
    const name = rows.find((item) => item.slug === slug)?.name ?? row.name;
    return [
      {
        id: `antigravity-cli:${slug}`,
        harness: "antigravity-cli",
        nativeId: slug,
        name: name.replace(/\s*\((?:low|medium|high|xhigh)\)\s*$/i, ""),
        settings: [setting],
      },
    ];
  });
}

/** Read-only CLI reports run as their own `agy` process, never as a chat turn. */
export function reportArgs(text: string): string[] | undefined {
  const command = text.trim().toLowerCase();
  if (["/usage", "/quota", "/credits"].includes(command))
    return ["--print", command, "--print-timeout", "30s"];
  if (["/models", "/model"].includes(command)) return ["models"];
  return undefined;
}

/**
 * Fork (L-209): attachments other than images travel as the path of their
 * saved copy (or a text note's own text) and the agent opens them itself.
 */
export function cliPromptText(text: string, attachments: Attachment[] = []): string {
  if (!attachments.length) return text;
  return [text, ...attachments.map(attachmentPathText)].filter((part) => part.trim()).join("\n\n");
}
