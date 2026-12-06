// Fork (Hari, L-412, L-427): what the Recent tab lists, built from the catalog.
import { isRunning } from "@/features/liveUpdates/liveCards";
import type { Mono, Project, SessionSummary } from "@/features/workspace/types";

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
      at: number;
    }
  | { kind: "mono"; key: string; mono: Mono; name: string; live: boolean; needsYou: boolean; at: number };

/**
 * The `count` most recently active project sessions and Monos, with every one
 * at work or waiting kept even past `count`, so the tab covers what Running
 * did; one that stops stays while it is still among the most recent. Those
 * needing the user come first, then the most recent. A Mono's own sessions
 * are left to its row, and a Mono never active is left out.
 *
 * Sessions of a `hidden` project (L-479) are left out before counting, so
 * the next most recent take their places; one that needs the user still
 * shows, so a waiting approval can't go missing.
 */
export function recentRows(
  sessions: readonly SessionSummary[],
  monos: readonly Mono[],
  projectsById: ReadonlyMap<string, Project>,
  count: number,
  hidden: ReadonlySet<string> = new Set(),
): RunningRow[] {
  const rows: RunningRow[] = [];
  for (const session of sessions) {
    if (session.monoId) continue;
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
      at: session.updatedAt,
    });
  }
  for (const mono of monos) {
    if (!mono.lastActiveAt && mono.status === "idle") continue;
    rows.push({
      kind: "mono",
      key: `mono:${mono.id}`,
      mono,
      name: mono.name,
      live: mono.status !== "idle",
      needsYou: mono.status === "needs-you",
      at: mono.lastActiveAt,
    });
  }
  const newest = rows.sort((a, b) => b.at - a.at);
  const kept = newest.filter((row, index) => index < count || row.live);
  return kept.sort((a, b) => Number(b.needsYou) - Number(a.needsYou) || b.at - a.at);
}
