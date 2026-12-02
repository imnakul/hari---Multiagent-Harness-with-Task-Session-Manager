import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import { useFocusEffect } from "expo-router";

import { useConnection } from "@/features/connection/ConnectionProvider";

/**
 * Fork (Hari, L-452): the desktop's Session overview, read-only. The phone
 * shows what the desktop last saved; nothing here asks it to write or to run
 * an AI summary.
 */
export type OverviewBookmarkKind = "quote" | "reply" | "table" | "list" | "code" | "image";
export type OverviewPointKind = "event" | "decision" | "found";

export type OverviewBookmark = {
  id: string;
  kind: OverviewBookmarkKind;
  text: string;
  at: number;
  pinned: boolean;
};

export type SessionOverview = {
  label: string | null;
  summary: { leftOff: string | null; groups: { heading: string; body: string }[] };
  timeline: {
    key: string;
    time: number;
    points: { id: string; kind: OverviewPointKind; text: string }[];
  }[];
  bookmarks: OverviewBookmark[];
  files: { path: string; edits: number }[];
  tasks: { id: string; title: string; status: string }[];
  notes: { id: string; title: string; body: string }[];
};

export type OverviewState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; overview: SessionOverview };

const BOOKMARK_KINDS: readonly OverviewBookmarkKind[] = ["quote", "reply", "table", "list", "code", "image"];
const POINT_KINDS: readonly OverviewPointKind[] = ["event", "decision", "found"];

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const count = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;
const oneOf = <T extends string>(options: readonly T[], value: unknown, fallback: T): T =>
  options.find((option) => option === value) ?? fallback;

/** The desktop's reply, checked field by field; anything malformed drops out. */
export function parseSessionOverview(raw: unknown): SessionOverview {
  const value = record(raw);
  const summary = record(value.summary);
  return {
    label: text(value.label) || null,
    summary: {
      leftOff: text(summary.leftOff) || null,
      groups: list(summary.groups).flatMap((item) => {
        const group = record(item);
        const body = text(group.body);
        const heading = text(group.heading);
        return heading || body ? [{ heading, body }] : [];
      }),
    },
    timeline: list(value.timeline).flatMap((item) => {
      const day = record(item);
      const points = list(day.points).flatMap((entry) => {
        const point = record(entry);
        const id = text(point.id);
        const body = text(point.text);
        return id && body ? [{ id, kind: oneOf(POINT_KINDS, point.kind, "event"), text: body }] : [];
      });
      return points.length ? [{ key: text(day.key), time: count(day.time), points }] : [];
    }),
    bookmarks: list(value.bookmarks).flatMap((item) => {
      const bookmark = record(item);
      const id = text(bookmark.id);
      if (!id) return [];
      return [
        {
          id,
          kind: oneOf(BOOKMARK_KINDS, bookmark.kind, "reply"),
          text: text(bookmark.text),
          at: count(bookmark.at),
          pinned: bookmark.pinned === true,
        },
      ];
    }),
    files: list(value.files).flatMap((item) => {
      const file = record(item);
      const path = text(file.path);
      return path ? [{ path, edits: count(file.edits) }] : [];
    }),
    tasks: list(value.tasks).flatMap((item) => {
      const task = record(item);
      const id = text(task.id);
      return id ? [{ id, title: text(task.title) || "Untitled", status: text(task.status) }] : [];
    }),
    notes: list(value.notes).flatMap((item) => {
      const note = record(item);
      const id = text(note.id);
      return id ? [{ id, title: text(note.title) || "Untitled", body: text(note.body) }] : [];
    }),
  };
}

// The last overview read per chat, shared by the pinned strip and the sheet,
// so one opens on what the other already fetched.
const cache = new Map<string, SessionOverview>();
const listeners = new Set<() => void>();

function store(conversationId: string, overview: SessionOverview): void {
  cache.set(conversationId, overview);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The chat's pinned bookmarks from the last read, newest first. */
export function usePinnedBookmarks(conversationId: string): OverviewBookmark[] {
  const overview = useSyncExternalStore(subscribe, () => cache.get(conversationId));
  return (overview?.bookmarks ?? [])
    .filter((bookmark) => bookmark.pinned)
    .sort((left, right) => right.at - left.at);
}

/**
 * Reads the chat's overview from the desktop. Shows the cached copy at once
 * when there is one; `reload` reads again. A superseded read is ignored.
 */
export function useSessionOverview(conversationId: string): {
  state: OverviewState;
  reload: () => void;
} {
  const { command } = useConnection();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<OverviewState>(() => {
    const cached = cache.get(conversationId);
    return cached ? { status: "ready", overview: cached } : { status: "loading" };
  });

  useEffect(() => {
    let current = true;
    command<unknown>("session.overview", { conversationId })
      .then((raw) => {
        if (!current) return;
        const overview = parseSessionOverview(raw);
        store(conversationId, overview);
        setState({ status: "ready", overview });
      })
      .catch((reason: unknown) => {
        if (!current) return;
        // Keep showing a copy already on screen; only an empty sheet shows the error.
        setState((previous) =>
          previous.status === "ready"
            ? previous
            : { status: "error", message: reason instanceof Error ? reason.message : String(reason) },
        );
      });
    return () => {
      current = false;
    };
  }, [command, conversationId, attempt]);

  const reload = useCallback(() => {
    setState((previous) => (previous.status === "error" ? { status: "loading" } : previous));
    setAttempt((value) => value + 1);
  }, []);

  return { state, reload };
}

/**
 * Reads the chat's overview quietly each time its screen comes into focus,
 * for the pinned strip. A failed read keeps the last copy (offline included).
 */
export function useOverviewOnFocus(conversationId: string): void {
  const { command } = useConnection();
  useFocusEffect(
    useCallback(() => {
      let current = true;
      command<unknown>("session.overview", { conversationId })
        .then((raw) => {
          if (current) store(conversationId, parseSessionOverview(raw));
        })
        .catch(() => {
          // The strip keeps what it showed; the sheet reports errors.
        });
      return () => {
        current = false;
      };
    }, [command, conversationId]),
  );
}
