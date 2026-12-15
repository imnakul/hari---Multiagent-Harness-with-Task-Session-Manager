/**
 * Fork (L-538): a skill that lives only in the shared library
 * (~/.agents/skills) with no provider copy and no project folder. The Skills
 * page lists these, with the turned-off skills, under the Inactive tab.
 *
 * Only Claude Code and OpenCode get copies; Codex and Antigravity read the
 * library folder directly, so they still see an inactive library skill.
 */
export function isLibraryOnlySkill(
  skill: { scope: string; source: string },
  sources: readonly string[],
): boolean {
  return (
    skill.scope === "user" &&
    skill.source === "agents" &&
    sources.every((source) => source === "agents")
  );
}

/** Splits entries into the type tabs' list and the Inactive tab's list. */
export function splitInactive<
  T extends { skill: { scope: string; source: string }; sources: readonly string[]; lock: unknown },
>(entries: readonly T[]): { active: T[]; inactive: T[] } {
  const active: T[] = [];
  const inactive: T[] = [];
  for (const entry of entries) {
    if (!entry.lock && isLibraryOnlySkill(entry.skill, entry.sources))
      inactive.push(entry);
    else active.push(entry);
  }
  return { active, inactive };
}
