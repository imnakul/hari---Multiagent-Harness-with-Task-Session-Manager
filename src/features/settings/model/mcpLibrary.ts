import type { McpConnection } from "./mcp";

/** Providers a server can be copied to (their user-scope config). */
export type CopyTarget = "claude" | "codex" | "opencode" | "antigravity-cli";
export const COPY_TARGETS: readonly CopyTarget[] = [
  "claude",
  "codex",
  "opencode",
  "antigravity-cli",
];

/** has: the provider lists it · add: it can be copied there · signIn: needs sign-in · none: cannot take it. */
export type McpBadge = "has" | "add" | "signIn" | "none";

export type McpLibraryRow = McpConnection & { status?: string };

export type McpServerGroup = {
  name: string;
  rows: McpLibraryRow[];
  badges: Record<CopyTarget, McpBadge>;
  /** On for this project in at least one provider that has a switch (or one without). */
  enabledHere: boolean;
  /** Length of the tools JSON, from a probe. Set by the page once it is known. */
  contextChars?: number;
  transport: string;
};

/** Providers whose entries have an on/off switch the page can drive. */
const SWITCHABLE = new Set<McpConnection["provider"]>([
  "claude",
  "codex",
  "opencode",
  "antigravity-cli",
]);

export function isSwitchable(row: McpLibraryRow): boolean {
  return row.configPath.length > 0 && SWITCHABLE.has(row.provider);
}

export function signInKey(provider: string, name: string): string {
  return `${provider}\u0000${name}`;
}

/** Claude's `mcp list` says "Needs authentication" for a server that wants OAuth. */
export function statusNeedsSignIn(status: string | undefined): boolean {
  return status !== undefined && /needs (sign|auth|login|log in)/i.test(status);
}

const COPY_SOURCE_ORDER: readonly McpConnection["provider"][] = [
  "claude",
  "codex",
  "opencode",
  "antigravity-cli",
  "cursor",
  "claude_desktop",
];

/** The row a copy reads from: one that has a file, preferring the providers MonoCode writes. */
export function copySource(group: McpServerGroup): McpLibraryRow | undefined {
  return [...group.rows]
    .filter((row) => row.configPath.length > 0)
    .sort(
      (a, b) =>
        COPY_SOURCE_ORDER.indexOf(a.provider) -
        COPY_SOURCE_ORDER.indexOf(b.provider),
    )[0];
}

function canTake(target: CopyTarget, transport: string): boolean {
  if (transport === "ws") return false;
  if (target === "codex" && transport === "sse") return false;
  return true;
}

/**
 * One group per server name (case-sensitive), keeping every config row.
 * `signIn` holds `signInKey` values known to need sign-in (Claude's status,
 * a probe, or a server just copied that wants OAuth).
 */
export function groupMcpConnections(
  rows: readonly McpLibraryRow[],
  signIn: ReadonlySet<string>,
): McpServerGroup[] {
  const byName = new Map<string, McpLibraryRow[]>();
  for (const row of rows) {
    const list = byName.get(row.name) ?? [];
    list.push(row);
    byName.set(row.name, list);
  }
  return [...byName].map(([name, group]) => {
    const transport =
      group.find((row) => row.transport)?.transport ?? "";
    const hasSource = group.some((row) => row.configPath.length > 0);
    const badges = {} as Record<CopyTarget, McpBadge>;
    for (const target of COPY_TARGETS) {
      const present = group.filter((row) => row.provider === target);
      if (present.length > 0) {
        badges[target] =
          signIn.has(signInKey(target, name)) ||
          present.some((row) => statusNeedsSignIn(row.status))
            ? "signIn"
            : "has";
      } else {
        badges[target] =
          hasSource && canTake(target, transport) ? "add" : "none";
      }
    }
    const switchable = group.filter(isSwitchable);
    return {
      name,
      rows: group,
      badges,
      transport,
      enabledHere:
        switchable.length === 0
          ? group.some((row) => row.enabled !== false)
          : switchable.some((row) => row.enabled !== false),
    };
  });
}

/** `~N k context`: tools JSON length / 4 chars per token, in thousands, one decimal. */
export function contextThousands(chars: number): number {
  return Math.round((chars / 4 / 1000) * 10) / 10;
}

export function formatContext(chars: number): string {
  return `~${contextThousands(chars)} k context`;
}

export type McpFilter = "all" | "on" | "signIn" | "off";

export function needsSignIn(group: McpServerGroup): boolean {
  return COPY_TARGETS.some((target) => group.badges[target] === "signIn");
}

export function matchesFilter(group: McpServerGroup, filter: McpFilter): boolean {
  if (filter === "on") return group.enabledHere;
  if (filter === "off") return !group.enabledHere;
  if (filter === "signIn") return needsSignIn(group);
  return true;
}

/** Search by server name or by a provider that has it (its id or label). */
export function matchesSearch(
  group: McpServerGroup,
  query: string,
  providerLabel: (provider: McpConnection["provider"]) => string,
): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return (
    group.name.toLowerCase().includes(needle) ||
    group.rows.some(
      (row) =>
        row.provider.toLowerCase().includes(needle) ||
        providerLabel(row.provider).toLowerCase().includes(needle),
    )
  );
}

export type McpPreset = { name: string; servers: string[] };

/** What a preset would change in this project. Only servers that exist are counted. */
export function presetChanges(
  groups: readonly McpServerGroup[],
  preset: McpPreset,
): { turnOn: McpServerGroup[]; turnOff: McpServerGroup[] } {
  const wanted = new Set(preset.servers);
  const switchable = groups.filter((group) => group.rows.some(isSwitchable));
  return {
    turnOn: switchable.filter(
      (group) => wanted.has(group.name) && !group.enabledHere,
    ),
    turnOff: switchable.filter(
      (group) => !wanted.has(group.name) && group.enabledHere,
    ),
  };
}

/** Footer: servers on here and the context their tools add, when it is known. */
export function summarizeOnHere(groups: readonly McpServerGroup[]): {
  count: number;
  contextChars: number | undefined;
} {
  const on = groups.filter((group) => group.enabledHere);
  const known = on.filter((group) => group.contextChars !== undefined);
  return {
    count: on.length,
    contextChars:
      known.length === 0
        ? undefined
        : known.reduce((sum, group) => sum + (group.contextChars ?? 0), 0),
  };
}

/** Which provider tooltip applies (T3): these edit their file, so the switch is global. */
export const GLOBAL_SWITCH_PROVIDERS: ReadonlySet<McpConnection["provider"]> =
  new Set(["opencode", "antigravity-cli"]);
