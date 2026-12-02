import type { Attachment } from "../sessions/model/session";
import { noteImageMarkdown, saveNoteImageAttachments } from "../notes/noteImages";
import { splitTaskPrompt } from "./sessionTasks";
import { SUBTASKS_MAX, newSubtask } from "./subtasks";
import { createTask, getTask, updateTask } from "./tasks";

/** What Send as task will do with the composer's text and attachments. */
export type SendAsTaskPlan =
  | { kind: "task"; title: string; body: string; images: Attachment[] }
  | { kind: "subtask"; parentId: string; title: string }
  | { kind: "refused"; reason: string };

/**
 * Decides what to create. The first line is the title, the rest is the
 * description. A subtask is a title only, so extra text or images are refused
 * rather than dropped.
 */
export function planSendAsTask(
  text: string,
  attachments: readonly Attachment[],
  parentTaskId?: string,
): SendAsTaskPlan {
  const { title, body } = splitTaskPrompt(text);
  if (!title) return { kind: "refused", reason: "Write the task's title on the first line." };
  if (attachments.some((file) => file.kind !== "image"))
    return { kind: "refused", reason: "Only images can go with a task. Remove the other files." };
  const images = attachments.filter((file) => file.kind === "image");
  if (parentTaskId) {
    if (body || images.length > 0)
      return {
        kind: "refused",
        reason: "A subtask is one line. Send it as a new task to add details or images.",
      };
    return { kind: "subtask", parentId: parentTaskId, title };
  }
  return { kind: "task", title, body, images };
}

export type SendAsTaskResult =
  | { ok: true; taskId: string; note?: string }
  | { ok: false; reason: string };

/**
 * Creates the task or subtask, linked to the chat and its project, in To do.
 * Nothing is sent to the agent. Images are saved beside the task and added to
 * its description; if they fail the task still exists and `note` says so.
 */
export async function sendAsTask(
  plan: Exclude<SendAsTaskPlan, { kind: "refused" }>,
  link: { sessionId: string; projectCwd?: string },
): Promise<SendAsTaskResult> {
  try {
    if (plan.kind === "subtask") {
      const parent = await getTask(plan.parentId);
      if (!parent) return { ok: false, reason: "That task no longer exists." };
      const subtasks = parent.subtasks ?? [];
      if (subtasks.length >= SUBTASKS_MAX)
        return { ok: false, reason: `A task can have up to ${SUBTASKS_MAX} subtasks.` };
      await updateTask(parent.id, { subtasks: [...subtasks, newSubtask(plan.title)] });
      return { ok: true, taskId: parent.id };
    }
    const task = await createTask({
      title: plan.title,
      body: plan.body,
      status: "todo",
      sourceSessionId: link.sessionId,
      ...(link.projectCwd ? { projectCwd: link.projectCwd } : {}),
    });
    if (plan.images.length === 0) return { ok: true, taskId: task.id };
    try {
      const saved = await saveNoteImageAttachments(task.id, plan.images);
      const markdown = saved.map(noteImageMarkdown).join("\n\n");
      await updateTask(task.id, { body: [plan.body, markdown].filter(Boolean).join("\n\n") });
      return { ok: true, taskId: task.id };
    } catch {
      return { ok: true, taskId: task.id, note: "The task was saved, but its images could not be added." };
    }
  } catch (failure) {
    return {
      ok: false,
      reason: failure instanceof Error ? failure.message : "Could not save the task.",
    };
  }
}
