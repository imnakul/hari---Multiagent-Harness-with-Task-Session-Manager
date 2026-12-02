import { pathKey } from "../../shared/lib/paths";
import type { Note } from "./notes";

/** Fork (L-438): which notes the Session overview's Notes tab shows for a chat. */
export type SessionNoteGroups = {
  /** Notes made in this chat (`sourceSessionId`). */
  thisChat: Note[];
  /** Notes of the same project (`sourceCwd`) that are not this chat's. */
  project: Note[];
};

function newestFirst(notes: readonly Note[]): Note[] {
  return [...notes].sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
}

/** Splits notes into This chat and Project; a chat without a project has no Project group. */
export function sessionNoteGroups(
  notes: readonly Note[],
  sessionId: string,
  projectCwd: string | undefined,
): SessionNoteGroups {
  const projectKey = projectCwd ? pathKey(projectCwd) : null;
  const ordered = newestFirst(notes);
  return {
    thisChat: ordered.filter((note) => note.sourceSessionId === sessionId),
    project: ordered.filter(
      (note) =>
        note.sourceSessionId !== sessionId &&
        projectKey !== null &&
        note.sourceCwd !== undefined &&
        pathKey(note.sourceCwd) === projectKey,
    ),
  };
}

/** Case-insensitive match on title, body and tags; a blank query matches all. */
export function noteMatchesQuery(note: Note, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return true;
  return [note.title, note.body, ...note.tags].some((text) =>
    text.toLocaleLowerCase().includes(needle),
  );
}
