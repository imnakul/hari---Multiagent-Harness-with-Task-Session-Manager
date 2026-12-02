import type { Note } from "../../notes/notes";
import { loadNotes } from "../../notes/notes";
import { sessionNoteGroups } from "../../notes/sessionNotes";
import type { Session } from "../../sessions/model/session";
import { loadSessionMetadataFor } from "../../sessions/model/sessionMetadata";
import { notesSummary } from "../../sessions/model/sessionMetadataAi";
import {
  blockTimes,
  loadSessionPanel,
  sessionFileTouches,
  timelineDays,
  type SessionBookmark,
  type SessionPanelData,
} from "../../sessions/model/sessionPanel";
import type { Task } from "../../tasks/tasks";
import { loadTasks } from "../../tasks/tasks";
import { sessionTaskGroups } from "../../tasks/sessionTasks";

/** Long note bodies are cut for the phone; the full note stays in Notes. */
const NOTE_BODY_MAX = 1200;

export type MobileOverviewBookmark = {
  id: string;
  kind: SessionBookmark["kind"];
  /** The quote, the table/list/code markdown, or the reply's opening text. */
  text: string;
  at: number;
  pinned: boolean;
};

/**
 * Fork (Hari, L-452): the desktop Session overview, read-only, for the phone.
 * Nothing here writes: no AI summary or timeline runs, no edits. The phone
 * shows what the desktop last saved.
 */
export type MobileSessionOverview = {
  label: string | null;
  summary: { leftOff: string | null; groups: { heading: string; body: string }[] };
  timeline: {
    key: string;
    time: number;
    points: { id: string; kind: "event" | "decision" | "found"; text: string }[];
  }[];
  bookmarks: MobileOverviewBookmark[];
  files: { path: string; edits: number }[];
  tasks: { id: string; title: string; status: string }[];
  notes: { id: string; title: string; body: string }[];
};

/**
 * An image bookmark keeps only its kind and caption: its `content` is a file
 * path on the desktop, which the phone can't open.
 */
function mobileBookmark(bookmark: SessionBookmark): MobileOverviewBookmark {
  const body =
    bookmark.kind === "image"
      ? bookmark.text || "Image"
      : (bookmark.content ?? bookmark.quote ?? bookmark.text);
  return {
    id: bookmark.id,
    kind: bookmark.kind,
    text: body,
    at: bookmark.at,
    pinned: bookmark.pinned === true,
  };
}

/** Pure: shapes what the desktop already has. Exported for tests. */
export function buildSessionOverview(input: {
  session: Pick<Session, "id" | "cwd" | "blocks">;
  label: string;
  notes: string;
  panel: SessionPanelData;
  tasks: readonly Task[];
  savedNotes: readonly Note[];
}): MobileSessionOverview {
  const { session, panel } = input;
  const summary = notesSummary(input.notes);
  return {
    label: input.label.trim() || null,
    summary: { leftOff: summary.leftOff, groups: summary.groups },
    timeline: timelineDays(panel.points, blockTimes(session.blocks)).map((day) => ({
      key: day.key,
      time: day.time,
      points: day.entries.map(({ point }) => ({ id: point.id, kind: point.kind, text: point.text })),
    })),
    bookmarks: panel.bookmarks.map(mobileBookmark),
    files: sessionFileTouches(session.blocks).map(({ path, edits }) => ({ path, edits })),
    tasks: sessionTaskGroups(input.tasks, session.id, session.cwd).thisChat.map((task) => ({
      id: task.id,
      title: task.title,
      status: task.status,
    })),
    notes: sessionNoteGroups(input.savedNotes, session.id, session.cwd).thisChat.map((note) => ({
      id: note.id,
      title: note.title,
      body: note.body.length > NOTE_BODY_MAX ? `${note.body.slice(0, NOTE_BODY_MAX)}…` : note.body,
    })),
  };
}

/**
 * Reads the chat's saved overview. A source that fails to load (tasks or
 * notes turned off, a missing panel file) shows as empty rather than failing
 * the whole sheet.
 */
export async function mobileSessionOverview(
  session: Pick<Session, "id" | "cwd" | "blocks">,
): Promise<MobileSessionOverview> {
  const [metadata, panel, tasks, savedNotes] = await Promise.all([
    loadSessionMetadataFor(session.id).catch(() => null),
    loadSessionPanel(session.id).catch(
      (): SessionPanelData => ({ version: 1, points: [], bookmarks: [] }),
    ),
    loadTasks().catch((): Task[] => []),
    loadNotes().catch((): Note[] => []),
  ]);
  return buildSessionOverview({
    session,
    label: metadata?.label ?? "",
    notes: metadata?.notes ?? "",
    panel,
    tasks,
    savedNotes,
  });
}
