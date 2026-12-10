import { invoke } from "@tauri-apps/api/core";
import { z } from "zod";

/**
 * Fork (L-494): prompts set to run later, made here or on the phone. The
 * computer keeps them (`scheduled_prompts.rs`) and sends each one once, as a
 * phone request would: a new chat in the project, or a message in a session.
 */

export const SCHEDULES_CHANGED = "monocode:scheduled-prompts-changed";
export const SCHEDULE_FINISHED = "monocode:scheduled-prompt-finished";

const ScheduleStatusSchema = z.enum(["waiting", "running", "sent", "failed"]);

export const ScheduledPromptSchema = z.object({
  id: z.string(),
  runAt: z.number(),
  projectId: z.string(),
  projectName: z.string(),
  sessionId: z.string().optional(),
  sessionTitle: z.string().optional(),
  harness: z.string().optional(),
  model: z.string().optional(),
  providerAccountId: z.string().optional(),
  modelSettings: z.record(z.string(), z.string()).optional(),
  runtimeMode: z.string().optional(),
  text: z.string(),
  createdOn: z.string(),
  status: ScheduleStatusSchema,
  error: z.string().optional(),
  resultSessionId: z.string().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
  finishedAt: z.number().optional(),
});

export type ScheduledPrompt = z.infer<typeof ScheduledPromptSchema>;
export type ScheduleStatus = z.infer<typeof ScheduleStatusSchema>;

/** What a save sends: everything but the computer's status and results. */
export type ScheduleInput = Pick<
  ScheduledPrompt,
  | "id"
  | "runAt"
  | "projectId"
  | "projectName"
  | "sessionId"
  | "sessionTitle"
  | "harness"
  | "model"
  | "providerAccountId"
  | "modelSettings"
  | "runtimeMode"
  | "text"
>;

export async function listScheduledPrompts(): Promise<ScheduledPrompt[]> {
  const raw = await invoke<unknown>("scheduled_prompt_list");
  return z.array(ScheduledPromptSchema).parse(raw);
}

export async function saveScheduledPrompt(
  schedule: ScheduleInput,
): Promise<ScheduledPrompt> {
  const raw = await invoke<unknown>("scheduled_prompt_save", {
    schedule: { ...schedule, createdOn: "desktop" },
  });
  return ScheduledPromptSchema.parse(raw);
}

export function deleteScheduledPrompt(id: string): Promise<void> {
  return invoke("scheduled_prompt_delete", { id });
}

export function parseFinishedSchedule(raw: unknown): ScheduledPrompt | null {
  const parsed = ScheduledPromptSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** "Today 3:00 AM", "Tomorrow 9:30 AM", else "Fri, Dec 12, 3:00 AM". */
export function formatRunAt(runAt: number, now = new Date()): string {
  const date = new Date(runAt);
  const time = date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  const day = (value: Date) =>
    new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const days = Math.round((day(date) - day(now)) / 86_400_000);
  if (days === 0) return `Today ${time}`;
  if (days === 1) return `Tomorrow ${time}`;
  if (days === -1) return `Yesterday ${time}`;
  return date.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** The project folder behind a phone-style project id ("" when unknown). */
export function scheduleProjectPath(projectId: string): string {
  try {
    const path = decodeURIComponent(projectId);
    return path.startsWith(":") ? "" : path;
  } catch {
    return "";
  }
}

/** The prompt's first line, for one-line rows. */
export function promptPreview(text: string): string {
  return text.trim().split(/\r?\n/, 1)[0] ?? "";
}

/** Waiting ones first by time, then finished ones newest first. */
export function orderSchedules(
  schedules: readonly ScheduledPrompt[],
): ScheduledPrompt[] {
  const open = schedules
    .filter((item) => item.status === "waiting" || item.status === "running")
    .sort((a, b) => a.runAt - b.runAt);
  const done = schedules
    .filter((item) => item.status === "sent" || item.status === "failed")
    .sort((a, b) => (b.finishedAt ?? b.runAt) - (a.finishedAt ?? a.runAt));
  return [...open, ...done];
}

export const STATUS_LABEL: Record<ScheduleStatus, string> = {
  waiting: "Waiting",
  running: "Sending",
  sent: "Sent",
  failed: "Failed",
};
