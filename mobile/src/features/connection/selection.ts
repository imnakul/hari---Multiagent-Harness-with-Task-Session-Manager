export type MobileSelection = { projectIds: string[]; sakhaIds: string[] };

/**
 * Whether sakhas can be picked and shown. Off for the first version, as the
 * phone has no good way to talk to them yet; sakhas picked before are kept in
 * the selection, so they come back when this is turned on.
 */
export const SAKHAS_ENABLED = true;
export function normalizeSelection(value: unknown): MobileSelection | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  if (!Array.isArray(item.projectIds) || !Array.isArray(item.sakhaIds))
    return null;
  const ids = (values: unknown[]) => [
    ...new Set(
      values.filter((value): value is string => typeof value === "string"),
    ),
  ];
  return { projectIds: ids(item.projectIds), sakhaIds: ids(item.sakhaIds) };
}
export function selectedWorkspace<
  T extends {
    projects: { id: string; chats?: boolean }[];
    sakhas: { id: string }[];
    sessions: { projectId: string; sakhaId?: string }[];
  },
>(catalog: T, selection: MobileSelection | null) {
  // Fork (Hari, L-469): Chats are always shown, first, and never picked.
  const chats = catalog.projects.filter((project) => project.chats);
  const projects = new Set([
    ...(selection?.projectIds ?? []),
    ...chats.map((project) => project.id),
  ]);
  const sakhas = new Set(SAKHAS_ENABLED ? (selection?.sakhaIds ?? []) : []);
  return {
    ...catalog,
    projects: [
      ...chats,
      ...catalog.projects.filter(
        (project) => !project.chats && projects.has(project.id),
      ),
    ],
    sakhas: catalog.sakhas.filter((sakha) => sakhas.has(sakha.id)),
    sessions: catalog.sessions.filter(
      (session) =>
        projects.has(session.projectId) ||
        (!!session.sakhaId && sakhas.has(session.sakhaId)),
    ),
  };
}
