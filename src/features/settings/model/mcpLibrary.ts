import type { McpConnection } from "./mcp";

/** Apps MonoCode manages (their global config), in the order the page lists them. */
export type CopyTarget = "claude" | "codex" | "opencode" | "antigravity-cli";
export const COPY_TARGETS: readonly CopyTarget[] = [
  "claude",
  "codex",
  "opencode",
  "antigravity-cli",
];

/** has: the app lists it · add: it can be copied there · signIn: needs sign-in · none: cannot take it. */
export type McpBadge = "has" | "add" | "signIn" | "none";

export type McpLibraryRow = McpConnection & { status?: string };

export type McpServerGroup = {
  name: string;
  rows: McpLibraryRow[];
  badges: Record<CopyTarget, McpBadge>;
  /** Managed apps where at least one copy is on, in COPY_TARGETS order. */
  onIn: CopyTarget[];
  /** A MonoCode account differs from main, or a copy needs sign-in. */
  warn: boolean;
  /** Length of the tools JSON, from a probe. Set by the page once it is known. */
  contextChars?: number;
  transport: string;
};

const MANAGED = new Set<McpConnection["provider"]>(COPY_TARGETS);

/** Project files belong to the repo; CLI-only rows have no file. Neither is edited here. */
export function isReadOnly(row: McpLibraryRow): boolean {
  return row.scope === "project" || row.configPath.length === 0;
}

export function isSwitchable(row: McpLibraryRow): boolean {
  return MANAGED.has(row.provider) && !isReadOnly(row);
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

/** The row a copy reads from: one that has a file, preferring the apps MonoCode writes. */
export function copySource(group: McpServerGroup): McpLibraryRow | undefined {
  return [...group.rows]
    .filter((row) => row.configPath.length > 0)
    .sort(
      (a, b) =>
        COPY_SOURCE_ORDER.indexOf(a.provider) -
        COPY_SOURCE_ORDER.indexOf(b.provider),
    )[0];
}

/** Why an app can't take this transport, or null when it can. */
export function cannotTake(target: CopyTarget, transport: string): string | null {
  if (transport === "ws") return "WebSocket servers can't be copied";
  if (target === "codex" && transport === "sse") return "Codex doesn't support SSE servers";
  return null;
}

/** One app's rows for a server: its global (user) copy first, then local, then project files. */
export function providerRows(
  group: McpServerGroup,
  provider: McpConnection["provider"],
): McpLibraryRow[] {
  const rank = (row: McpLibraryRow) =>
    row.scope === "user" ? 0 : row.scope === "local" ? 1 : 2;
  return group.rows
    .filter((row) => row.provider === provider)
    .sort((a, b) => rank(a) - rank(b));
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
    const transport = group.find((row) => row.transport)?.transport ?? "";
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
          hasSource && cannotTake(target, transport) === null ? "add" : "none";
      }
    }
    const onIn = COPY_TARGETS.filter((target) =>
      group.some((row) => row.provider === target && row.enabled !== false),
    );
    return {
      name,
      rows: group,
      badges,
      transport,
      onIn,
      warn:
        group.some((row) => row.accountsDiffer === true) ||
        COPY_TARGETS.some((target) => badges[target] === "signIn"),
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

export type McpFilter = "all" | "on" | "off";

/** On: on in at least one managed app. Off: the rest. */
export function matchesFilter(group: McpServerGroup, filter: McpFilter): boolean {
  if (filter === "on") return group.onIn.length > 0;
  if (filter === "off") return group.onIn.length === 0;
  return true;
}

/** Search by server name or by an app that has it (its id or label). */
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

/** Folder name of a project file path (the folder holding `.mcp.json`, `.codex`, …). */
export function projectFolder(configPath: string): string {
  const parts = configPath.split(/[\\/]/).filter(Boolean);
  parts.pop();
  while (parts.length > 1 && /^\.(codex|cursor|opencode|gemini|vscode|antigravity)$/i.test(parts[parts.length - 1])) {
    parts.pop();
  }
  return parts[parts.length - 1] ?? configPath;
}
