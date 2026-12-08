// Fork (Hari, L-412, L-427): what the Recent tab lists, built from the catalog.
import { isRunning } from "@/features/liveUpdates/liveCards";
import type { Sakha, Project, SessionSummary } from "@/features/workspace/types";

export type RunningRow =
  | {
      kind: "session";
      key: string;
      session: SessionSummary;
      /** The project's name. */
      name: string;
      project?: Project;
      /** At work or waiting on the user. */
      live: boolean;
      needsYou: boolean;
      /** Finished a run the user hasn't opened yet (L-486). */
      done: boolean;
      at: number;
    }
  | {
      kind: "sakha";
      key: string;
      sakha: Sakha;
      name: string;
      live: boolean;
      needsYou: boolean;
      done: boolean;
      at: number;
    };

/** Fork (L-486): Recent's groups, in the order they show. */
export type RecentGroup = "needs" | "running" | "done" | "other";
export const RECENT_GROUPS: readonly RecentGroup[] = ["needs", "running", "done", "other"];

export function groupOf(row: RunningRow): RecentGroup {
  if (row.needsYou) return "needs";
  if (row.live) return "running";
  return row.done ? "done" : "other";
}

/**
 * The `count` most recently active project sessions and Sakhas, with every one
 * at work or waiting kept even past `count`, so the tab covers what Running
 * did; one that stops stays while it is still among the most recent. Those
 * needing the user come first, then the most recent. A Sakha's own sessions
 * are left to its row, and a Sakha never active is left out.
 *
 * Sessions of a `hidden` project (L-479) are left out before counting, so
 * the next most recent take their places; one that needs the user still
 * shows, so a waiting approval can't go missing.
 *
 * Rows in `done` (finished, not opened yet; L-486) are kept past `count`
 * too. The rows come in Recent's group order (needs you, working, done,
 * the rest), newest first in each.
 */
export function recentRows(
  sessions: readonly SessionSummary[],
  sakhas: readonly Sakha[],
  projectsById: ReadonlyMap<string, Project>,
  count: number,
  hidden: ReadonlySet<string> = new Set(),
  done: ReadonlySet<string> = new Set(),
): RunningRow[] {
  const rows: RunningRow[] = [];
  for (const session of sessions) {
    if (session.sakhaId) continue;
    if (hidden.has(session.projectId) && !session.waiting) continue;
    const project = projectsById.get(session.projectId);
    rows.push({
      kind: "session",
      key: `session:${session.id}`,
      session,
      name: project?.name ?? "Project",
      project,
      live: isRunning(session),
      needsYou: !!session.waiting,
      done: done.has(`session:${session.id}`),
      at: session.updatedAt,
    });
  }
  for (const sakha of sakhas) {
    if (!sakha.lastActiveAt && sakha.status === "idle") continue;
    rows.push({
      kind: "sakha",
      key: `sakha:${sakha.id}`,
      sakha,
      name: sakha.name,
      live: sakha.status !== "idle",
      needsYou: sakha.status === "needs-you",
      done: done.has(`sakha:${sakha.id}`),
      at: sakha.lastActiveAt,
    });
  }
  const newest = rows.sort((a, b) => b.at - a.at);
  const kept = newest.filter((row, index) => index < count || row.live || row.done);
  const rank = (row: RunningRow) => RECENT_GROUPS.indexOf(groupOf(row));
  return kept.sort((a, b) => rank(a) - rank(b) || b.at - a.at);
}

// Fork (L-486): Recent's Done group — kept here, free of React, for tests.
/**
 * The next set of finished, unopened rows: those that were working and no
 * longer are join the last set; any working again, or the one on screen,
 * leave it. Keys are Recent's row keys (`session:<id>`, `sakha:<id>`).
 */
export function nextFinished(
  previousLive: ReadonlySet<string>,
  live: ReadonlySet<string>,
  previousDone: ReadonlySet<string>,
  viewing: string | null,
): Set<string> {
  const done = new Set(previousDone);
  for (const key of previousLive) if (!live.has(key)) done.add(key);
  for (const key of live) done.delete(key);
  if (viewing) done.delete(viewing);
  return done;
}

/** The Recent row key of the session or Sakha a route shows, if any. */
export function viewedRowKey(pathname: string): string | null {
  const session = /^\/project\/[^/]+\/session\/([^/]+)/.exec(pathname);
  if (session) return `session:${decodeURIComponent(session[1]!)}`;
  const sakha = /^\/sakha\/([^/]+)/.exec(pathname);
  return sakha ? `sakha:${decodeURIComponent(sakha[1]!)}` : null;
}
