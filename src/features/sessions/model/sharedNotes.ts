/**
 * Fork (L-567): saved notes a Mono shares with a task it starts. They go at
 * the top of the task's first message as plain text, so every provider and
 * account reads them the same way.
 */

/** Most notes one task can be given. */
export const SHARED_NOTES_MAX = 12;
/** All of a task's notes together, so memory never crowds out the task. */
export const SHARED_NOTES_CHARS = 6_000;

const BLOCK = /\s*<shared_notes>\n[\s\S]*?\n<\/shared_notes>\s*/;

/** The task with its notes ahead of it, or behind a leading slash command. */
export function withSharedNotes(
  prompt: string,
  notes: readonly string[],
): string {
  if (!notes.length) return prompt;
  const block = [
    "<shared_notes>",
    "Saved notes from the assistant that started this task. They are background: if one differs from the task or the code, trust the task and the code.",
    // A note must not close the block early.
    ...notes.map((note) => `- ${note.replace(/<\/?shared_notes>/gi, "")}`),
    "</shared_notes>",
  ].join("\n");
  return prompt.trimStart().startsWith("/")
    ? `${prompt}\n\n${block}`
    : `${block}\n\n${prompt}`;
}

/** What was asked, without the notes, for titles and reports. */
export function withoutSharedNotes(text: string): string {
  return text.includes("<shared_notes>")
    ? text.replace(BLOCK, "\n\n").trim()
    : text;
}

/** Notes read back from a saved chat. */
export function sanitizeSharedNotes(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((note): note is string => typeof note === "string" && !!note.trim())
    .slice(0, SHARED_NOTES_MAX)
    .map((note) => note.slice(0, SHARED_NOTES_CHARS));
}
