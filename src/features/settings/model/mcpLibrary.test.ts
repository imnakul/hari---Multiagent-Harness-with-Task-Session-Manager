import { expect, it } from "vitest";
import {
  contextThousands,
  copySource,
  formatContext,
  groupMcpConnections,
  matchesFilter,
  matchesSearch,
  presetChanges,
  signInKey,
  summarizeOnHere,
  type McpLibraryRow,
} from "./mcpLibrary";
import { MCP_PROVIDER_LABELS } from "./mcp";

const row = (over: Partial<McpLibraryRow>): McpLibraryRow => ({
  provider: "claude",
  name: "aside",
  scope: "user",
  configPath: "/home/.claude.json",
  transport: "stdio",
  ...over,
});

it("groups rows by name with a badge per target", () => {
  const groups = groupMcpConnections(
    [
      row({}),
      row({ provider: "codex", configPath: "/home/.codex/config.toml" }),
      row({ name: "solo" }),
    ],
    new Set(),
  );
  expect(groups.map((group) => group.name)).toEqual(["aside", "solo"]);
  expect(groups[0].rows).toHaveLength(2);
  expect(groups[0].badges).toEqual({
    claude: "has",
    codex: "has",
    opencode: "add",
    "antigravity-cli": "add",
  });
  expect(groups[1].badges.codex).toBe("add");
});

it("keeps same-named rows of one provider in one group", () => {
  const [group] = groupMcpConnections(
    [row({}), row({ scope: "project", configPath: "/repo/.mcp.json" })],
    new Set(),
  );
  expect(group.rows).toHaveLength(2);
});

it("shows sign-in from the set or from Claude's status", () => {
  const rows = [
    row({ transport: "http", status: "! Needs authentication" }),
    row({ name: "posthog", transport: "http", provider: "codex" }),
  ];
  const groups = groupMcpConnections(
    rows,
    new Set([signInKey("codex", "posthog")]),
  );
  expect(groups[0].badges.claude).toBe("signIn");
  expect(groups[1].badges.codex).toBe("signIn");
});

it("marks a target that cannot take the transport and a group with no file", () => {
  const [sse] = groupMcpConnections([row({ transport: "sse" })], new Set());
  expect(sse.badges.codex).toBe("none");
  expect(sse.badges.opencode).toBe("add");
  const [cliOnly] = groupMcpConnections(
    [row({ configPath: "" })],
    new Set(),
  );
  expect(cliOnly.badges.codex).toBe("none");
});

it("is on here when any switchable row is on, and uses the file-backed row as copy source", () => {
  const [group] = groupMcpConnections(
    [
      row({ enabled: false }),
      row({ provider: "codex", configPath: "/c.toml", enabled: true }),
      row({ provider: "cursor", configPath: "/cursor.json" }),
    ],
    new Set(),
  );
  expect(group.enabledHere).toBe(true);
  expect(copySource(group)?.provider).toBe("claude");
  const [off] = groupMcpConnections([row({ enabled: false })], new Set());
  expect(off.enabledHere).toBe(false);
});

it("rounds context to one decimal of thousands of tokens", () => {
  expect(contextThousands(12_000)).toBe(3);
  expect(contextThousands(5_000)).toBe(1.3);
  expect(formatContext(4_000)).toBe("~1 k context");
});

it("filters by state and searches name and provider", () => {
  const groups = groupMcpConnections(
    [
      row({ name: "a", enabled: true }),
      row({ name: "b", enabled: false }),
      row({ name: "c", transport: "http", status: "Needs authentication" }),
    ],
    new Set(),
  );
  const names = (filter: Parameters<typeof matchesFilter>[1]) =>
    groups.filter((group) => matchesFilter(group, filter)).map((g) => g.name);
  expect(names("on")).toEqual(["a", "c"]);
  expect(names("off")).toEqual(["b"]);
  expect(names("signIn")).toEqual(["c"]);
  const label = (provider: keyof typeof MCP_PROVIDER_LABELS) =>
    MCP_PROVIDER_LABELS[provider];
  expect(matchesSearch(groups[0], "A", label)).toBe(true);
  expect(matchesSearch(groups[0], "claude code", label)).toBe(true);
  expect(matchesSearch(groups[0], "opencode", label)).toBe(false);
});

it("computes what a preset changes and the footer totals", () => {
  const groups = groupMcpConnections(
    [
      row({ name: "a", enabled: true }),
      row({ name: "b", enabled: false }),
      row({ name: "c", enabled: true }),
    ],
    new Set(),
  ).map((group) =>
    group.name === "a" ? { ...group, contextChars: 8_000 } : group,
  );
  const changes = presetChanges(groups, { name: "Web", servers: ["b", "c"] });
  expect(changes.turnOn.map((g) => g.name)).toEqual(["b"]);
  expect(changes.turnOff.map((g) => g.name)).toEqual(["a"]);
  expect(summarizeOnHere(groups)).toEqual({ count: 2, contextChars: 8_000 });
  expect(summarizeOnHere([]).contextChars).toBeUndefined();
});
