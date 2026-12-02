import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { RecentProject } from "../../projects/model/recents";
import {
  NOTES_CHANGED_EVENT,
  NOTES_CHANGED_TAURI_EVENT,
  deleteNote,
  loadNotes,
  peekNotes,
  requestAddNoteToChat,
  type Note,
} from "../../notes/notes";
import { noteMatchesQuery, sessionNoteGroups } from "../../notes/sessionNotes";
import { NoteDetail } from "../../notes/ui/NotesView";
import { ZenSplit } from "../../zen/ui/ZenSplit";
import type { Session } from "../model/session";
import { panelPlace, rememberPanelPlace } from "../model/sessionPanelPlace";
import { File } from "../../../shared/ui/icons";
import { OpenItemBar, OverviewGroupLabel, OverviewItemRow } from "./OverviewItemRow";
import { SharedHoverHighlight } from "./SharedHoverHighlight";
import { useLiveList } from "./useLiveList";

/**
 * Fork (L-438): the Session overview's Notes tab. Notes made in this chat, a
 * divider, then the project's other notes; the editor opens in the bottom half.
 */
export function SessionNotesTab({
  session,
  recents,
  query,
}: {
  session: Session;
  recents: RecentProject[];
  query: string;
}): ReactNode {
  const { items, loading, error, refresh, patch } = useLiveList<Note>(
    () => loadNotes(),
    peekNotes,
    NOTES_CHANGED_EVENT,
    NOTES_CHANGED_TAURI_EVENT,
  );
  const [openId, setOpenId] = useState<string | null>(() => panelPlace(session.id, "notes").openId);
  const [actionError, setActionError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const groups = useMemo(() => {
    const found = sessionNoteGroups(items, session.id, session.cwd);
    return {
      thisChat: found.thisChat.filter((note) => noteMatchesQuery(note, query)),
      project: found.project.filter((note) => noteMatchesQuery(note, query)),
    };
  }, [items, session.id, session.cwd, query]);
  const selected = openId ? (items.find((note) => note.id === openId) ?? null) : null;

  const restored = useRef(false);
  useEffect(() => {
    const list = listRef.current;
    if (!list || restored.current || loading) return;
    restored.current = true;
    list.scrollTop = panelPlace(session.id, "notes").scrollTop;
  }, [loading, session.id]);

  useEffect(() => {
    if (openId && !loading && !items.some((note) => note.id === openId)) setOpenId(null);
  }, [items, loading, openId]);

  const open = (id: string | null): void => {
    setOpenId(id);
    rememberPanelPlace(session.id, "notes", { openId: id });
  };
  const remove = async (id: string): Promise<void> => {
    setActionError(null);
    if (openId === id) open(null);
    try {
      await deleteNote(id);
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : "Could not delete the note.");
    }
    void refresh();
  };

  const renderGroup = (rows: Note[]): ReactNode => (
    <ul className="px-0.5">
      {rows.map((note) => (
        <OverviewItemRow
          key={note.id}
          noun="note"
          title={note.title}
          selected={note.id === openId}
          onOpen={() => open(note.id === openId ? null : note.id)}
          onEdit={() => open(note.id)}
          onDelete={() => void remove(note.id)}
        />
      ))}
    </ul>
  );

  const nothing = groups.thisChat.length === 0 && groups.project.length === 0;
  const list = (
    <div
      ref={listRef}
      onScroll={(event) =>
        rememberPanelPlace(session.id, "notes", {
          scrollTop: event.currentTarget.scrollTop,
        })
      }
      className="relative min-h-0 flex-1 overflow-y-auto px-1 pb-3"
    >
      <SharedHoverHighlight />
      {error ? (
        <p role="alert" className="px-2 py-2 text-[12px] text-red-400/90">
          {error}
        </p>
      ) : null}
      {actionError ? (
        <p role="alert" className="px-2 py-1 text-[12px] text-red-400/90">
          {actionError}
        </p>
      ) : null}
      {loading ? (
        <p className="px-2 py-3 text-[12px] text-content/45">Loading notes…</p>
      ) : nothing ? (
        <p className="px-2 py-3 text-[12px] leading-[18px] text-content/50">
          {query ? "No notes match." : "No notes from this chat or project yet."}
        </p>
      ) : (
        <>
          <OverviewGroupLabel count={groups.thisChat.length}>This chat</OverviewGroupLabel>
          {groups.thisChat.length ? (
            renderGroup(groups.thisChat)
          ) : (
            <p className="px-2 py-1 text-[12px] text-content/40">None in this chat.</p>
          )}
          {session.cwd ? (
            <>
              <OverviewGroupLabel divided count={groups.project.length}>
                Project
              </OverviewGroupLabel>
              {groups.project.length ? (
                renderGroup(groups.project)
              ) : (
                <p className="px-2 py-1 text-[12px] text-content/40">None from other chats.</p>
              )}
            </>
          ) : null}
        </>
      )}
    </div>
  );

  return (
    <ZenSplit
      name="session-notes"
      label="Resize note editor"
      top={list}
      bottom={
        selected ? (
          <>
            <OpenItemBar
              icon={<File className="size-3.5 shrink-0" strokeWidth={1.75} />}
              title={selected.title || "Untitled"}
              noun="note"
              onCollapse={() => open(null)}
            />
            <NoteDetail
              note={selected}
              compact
              recents={recents}
              activeCwd={session.cwd}
              onSaved={(note) => patch(note, (other) => other.id === note.id)}
              onDelete={remove}
              onAddToChat={requestAddNoteToChat}
            />
          </>
        ) : null
      }
    />
  );
}
