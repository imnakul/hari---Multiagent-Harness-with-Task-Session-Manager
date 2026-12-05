// @vitest-environment happy-dom
import { act, createElement, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { McpSettings } from "./McpSettings";
import { clearMcpSettingsCache } from "../model/mcpSettingsCache";

const invoke = vi.fn();
const ask = vi.fn(async (..._args: unknown[]) => true);
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invoke(...args),
}));
vi.mock("@tauri-apps/plugin-dialog", () => ({
  ask: (...args: unknown[]) => ask(...args),
}));

let container: HTMLDivElement;
let root: Root;

const sentry = {
  provider: "claude",
  name: "sentry",
  scope: "user",
  configPath: "/home/.claude.json",
  transport: "http",
};
const codexDocs = {
  provider: "codex",
  name: "docs",
  scope: "user",
  configPath: "/home/.codex/config.toml",
  transport: "http",
};

beforeEach(() => {
  clearMcpSettingsCache();
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  invoke.mockReset();
  ask.mockClear();
  ask.mockImplementation(async () => true);
  invoke.mockImplementation(async (command: string) =>
    command === "mcp_discover"
      ? [sentry, codexDocs]
      : command === "claude_mcp_list"
        ? "sentry: https://mcp.example.com - ! Needs authentication"
        : undefined,
  );
});

afterEach(async () => {
  vi.useRealTimers();
  await act(async () => root.unmount());
  clearMcpSettingsCache();
  container.remove();
  vi.unstubAllGlobals();
});

/** Discovery and Claude health reads: what a page load or a refresh costs. */
function loadCalls(): number {
  return invoke.mock.calls.filter(
    ([command]) => command === "mcp_discover" || command === "claude_mcp_list",
  ).length;
}

function lastLoadCall(): unknown[] | undefined {
  return invoke.mock.calls
    .filter(
      ([command]) =>
        command === "mcp_discover" || command === "claude_mcp_list",
    )
    .at(-1);
}

function renderPage(
  props: { cwd: string; recents?: { path: string; openedAt: number }[] } = {
    cwd: "/repo",
  },
) {
  return act(async () => root.render(createElement(McpSettings, props)));
}

function button(text: string): HTMLButtonElement {
  return [...container.querySelectorAll("button")].find(
    (candidate) => candidate.textContent === text,
  )!;
}

function groupRow(name: string): HTMLElement {
  return container.querySelector<HTMLElement>(`[data-mcp-name="${name}"]`)!;
}

function groupSwitch(name: string): HTMLButtonElement {
  return groupRow(name).querySelector<HTMLButtonElement>('[role="switch"]')!;
}

async function selectProject(path: string) {
  await act(async () =>
    container
      .querySelector<HTMLButtonElement>('[aria-label^="Switch project"]')!
      .click(),
  );
  expect(
    document.querySelector('input[placeholder="Search projects..."]'),
  ).not.toBeNull();
  await act(async () =>
    document
      .querySelector<HTMLButtonElement>(
        `[role="dialog"] button[title="${path}"]`,
      )!
      .click(),
  );
}

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

const playwright = {
  provider: "claude",
  name: "playwright",
  scope: "user",
  configPath: "/home/.claude.json",
  transport: "stdio",
  enabled: true,
};

function playwrightRow(): HTMLElement {
  return groupRow("playwright");
}

function playwrightSwitch(): HTMLButtonElement {
  return groupSwitch("playwright");
}

function respondWith(
  rows: unknown[] | (() => unknown[]),
  extra: (command: string, args: Record<string, unknown>) => unknown = () =>
    undefined,
) {
  invoke.mockImplementation(
    async (command: string, args: Record<string, unknown>) => {
      if (command === "mcp_discover")
        return typeof rows === "function" ? rows() : rows;
      if (command === "claude_mcp_list") return "";
      return extra(command, args);
    },
  );
}

it("shows one row per server name with a badge for each provider", async () => {
  respondWith([
    sentry,
    { ...codexDocs, name: "sentry", transport: "http" },
    codexDocs,
  ]);
  await renderPage();
  expect(container.querySelectorAll('[data-mcp-name="sentry"]')).toHaveLength(1);
  expect(container.querySelectorAll("[data-mcp-name]")).toHaveLength(2);
  const row = groupRow("sentry");
  expect(row.textContent).toContain("Claude Code");
  expect(row.textContent).toContain("Codex");
  expect(
    row.querySelector('[aria-label="Copy sentry to OpenCode"]'),
  ).not.toBeNull();
  expect(
    row.querySelector('[aria-label="Copy sentry to Antigravity"]'),
  ).not.toBeNull();
  expect(row.querySelector('[aria-label="Copy sentry to Codex"]')).toBeNull();
});

it("shows a sign-in badge for Claude's status and routes sign in through MCP login", async () => {
  await renderPage();
  expect(container.textContent).toContain("sentry");
  const signIn = groupRow("sentry").querySelector<HTMLButtonElement>(
    '[aria-label="Sign in to sentry (Claude Code)"]',
  )!;
  expect(signIn.textContent).toBe("Sign in");
  expect(
    groupRow("docs").querySelector('[aria-label^="Sign in to"]'),
  ).toBeNull();
  await act(async () => signIn.click());
  expect(invoke).toHaveBeenCalledWith("mcp_provider_login", {
    cwd: "/repo",
    provider: "claude",
    name: "sentry",
  });
});

it("copies a server to another provider and then offers sign in for a remote one", async () => {
  let codexHasSentry = false;
  respondWith(
    () => [
      { ...sentry, transport: "http" },
      ...(codexHasSentry
        ? [{ ...codexDocs, name: "sentry", configPath: "/home/.codex/config.toml" }]
        : []),
    ],
    (command) => {
      if (command === "mcp_copy_to") {
        codexHasSentry = true;
        return undefined;
      }
      return undefined;
    },
  );
  await renderPage();
  await act(async () =>
    groupRow("sentry")
      .querySelector<HTMLButtonElement>('[aria-label="Copy sentry to Codex"]')!
      .click(),
  );
  expect(invoke).toHaveBeenCalledWith("mcp_copy_to", {
    cwd: "/repo",
    fromProvider: "claude",
    fromConfigPath: "/home/.claude.json",
    name: "sentry",
    toProvider: "codex",
  });
  expect(container.textContent).toContain("Copied sentry to Codex.");
  const signIn = groupRow("sentry").querySelector<HTMLButtonElement>(
    '[aria-label="Sign in to sentry (Codex)"]',
  )!;
  await act(async () => signIn.click());
  expect(invoke).toHaveBeenCalledWith("mcp_provider_login", {
    cwd: "/repo",
    provider: "codex",
    name: "sentry",
  });
});

it("shows the backend's exact error when a copy is refused and changes nothing", async () => {
  respondWith([{ ...sentry, transport: "stdio" }], (command) => {
    if (command === "mcp_copy_to")
      throw new Error("A server named sentry already exists in Codex");
    return undefined;
  });
  await renderPage();
  await act(async () =>
    groupRow("sentry")
      .querySelector<HTMLButtonElement>('[aria-label="Copy sentry to Codex"]')!
      .click(),
  );
  expect(groupRow("sentry").querySelector('[role="alert"]')?.textContent).toContain(
    "A server named sentry already exists in Codex",
  );
  expect(container.textContent).not.toContain("Copied sentry");
});

it("toggles every row of a server by its full identity", async () => {
  const userServer = {
    provider: "claude",
    name: "docs",
    scope: "user",
    configPath: "/home/.claude.json",
    transport: "stdio",
    enabled: true,
  };
  const projectServer = {
    provider: "claude",
    name: "docs",
    scope: "project",
    configPath: "/repo/.mcp.json",
    transport: "stdio",
    enabled: false,
  };
  let configured = [userServer, projectServer];
  respondWith(
    () => configured,
    (command, args) => {
      if (command === "mcp_set_enabled") {
        configured = configured.map((server) =>
          server.scope === args.scope && server.configPath === args.configPath
            ? { ...server, enabled: args.enabled as boolean }
            : server,
        );
      }
      return undefined;
    },
  );
  await renderPage();
  expect(container.querySelectorAll('[data-mcp-name="docs"]')).toHaveLength(1);
  expect(groupSwitch("docs").getAttribute("aria-checked")).toBe("true");
  await act(async () => groupSwitch("docs").click());
  expect(invoke).toHaveBeenCalledWith("mcp_set_enabled", {
    cwd: "/repo",
    provider: "claude",
    scope: "user",
    configPath: "/home/.claude.json",
    name: "docs",
    enabled: false,
  });
  expect(invoke).toHaveBeenCalledWith("mcp_set_enabled", {
    cwd: "/repo",
    provider: "claude",
    scope: "project",
    configPath: "/repo/.mcp.json",
    name: "docs",
    enabled: false,
  });
  expect(groupSwitch("docs").getAttribute("aria-checked")).toBe("false");
  expect(groupRow("docs").dataset.mcpEnabled).toBe("false");
});

it("keeps a failed server toggle on its own row", async () => {
  respondWith(
    [
      { ...codexDocs, transport: "stdio", enabled: true },
      { ...playwright, enabled: true },
    ],
    (command) => {
      if (command === "mcp_set_enabled") throw new Error("Config is read-only");
      return undefined;
    },
  );
  await renderPage();
  await act(async () => groupSwitch("docs").click());
  const alerts = [...container.querySelectorAll<HTMLElement>('[role="alert"]')];
  expect(alerts).toHaveLength(1);
  expect(alerts[0].textContent).toContain("Config is read-only");
  expect(groupRow("docs").contains(alerts[0])).toBe(true);
  expect(groupRow("playwright").querySelector('[role="alert"]')).toBeNull();
  expect(groupSwitch("docs").getAttribute("aria-checked")).toBe("true");
});

it("labels each switch by its state and mutes disabled servers", async () => {
  respondWith([playwright, { ...playwright, name: "docs", enabled: false }]);
  await renderPage();
  const rows = [
    ...container.querySelectorAll<HTMLElement>("[data-mcp-enabled]"),
  ];
  const on = rows.find((row) => row.dataset.mcpEnabled === "true")!;
  const off = rows.find((row) => row.dataset.mcpEnabled === "false")!;
  expect(on.textContent).toContain("playwright");
  expect(on.textContent).toContain("On");
  expect(on.textContent).not.toContain("Off");
  expect(
    on.querySelector('[role="switch"]')!.getAttribute("aria-label"),
  ).toBe("Disable playwright for this project");
  expect(
    on.querySelector('[role="switch"]')!.getAttribute("aria-checked"),
  ).toBe("true");
  expect(off.textContent).toContain("Off");
  expect(
    off.querySelector('[role="switch"]')!.getAttribute("aria-label"),
  ).toBe("Enable docs for this project");
  expect(off.querySelector(".text-content\\/45")?.textContent).toBe("docs");
  expect(on.querySelector(".text-content\\/45")?.textContent).not.toBe(
    "playwright",
  );
});

it("flips a switch in place without replacing the list or showing the loading state", async () => {
  let enabled = true;
  const write = deferred();
  const rediscover = deferred();
  let discoveries = 0;
  invoke.mockImplementation(async (command: string) => {
    if (command === "mcp_discover") {
      discoveries += 1;
      if (discoveries > 1) await rediscover.promise;
      return [{ ...playwright, enabled }];
    }
    if (command === "mcp_set_enabled") {
      await write.promise;
      enabled = false;
      return undefined;
    }
    return command === "claude_mcp_list" ? "" : undefined;
  });
  await renderPage();
  const row = playwrightRow();
  await act(async () => playwrightSwitch().click());
  // Requested state and a per-row pending marker, never the page loading state.
  expect(container.textContent).not.toContain("Checking servers");
  expect(playwrightRow()).toBe(row);
  expect(row.dataset.mcpEnabled).toBe("false");
  expect(row.textContent).toContain("Saving…");
  await act(async () => write.resolve());
  // The background refresh is still running: the row keeps the new state.
  expect(container.textContent).not.toContain("Checking servers");
  expect(playwrightRow()).toBe(row);
  expect(row.dataset.mcpEnabled).toBe("false");
  expect(row.textContent).toContain("Off");
  await act(async () => rediscover.resolve());
  expect(container.textContent).not.toContain("Checking servers");
  expect(playwrightRow()).toBe(row);
  expect(row.dataset.mcpEnabled).toBe("false");
  expect(playwrightSwitch().getAttribute("aria-label")).toBe(
    "Enable playwright for this project",
  );
  expect(row.textContent).not.toContain("Saving…");
});

it("lets the last click win when a switch is flipped twice quickly", async () => {
  let enabled = true;
  const first = deferred();
  const writes: boolean[] = [];
  invoke.mockImplementation(
    async (command: string, args: { enabled?: boolean }) => {
      if (command === "mcp_discover") return [{ ...playwright, enabled }];
      if (command === "mcp_set_enabled") {
        writes.push(args.enabled as boolean);
        if (writes.length === 1) await first.promise;
        enabled = args.enabled as boolean;
        return undefined;
      }
      return command === "claude_mcp_list" ? "" : undefined;
    },
  );
  await renderPage();
  await act(async () => playwrightSwitch().click());
  expect(playwrightRow().dataset.mcpEnabled).toBe("false");
  await act(async () => playwrightSwitch().click());
  expect(playwrightRow().dataset.mcpEnabled).toBe("true");
  await act(async () => first.resolve());
  expect(writes).toEqual([false, true]);
  expect(playwrightRow().dataset.mcpEnabled).toBe("true");
  expect(playwrightSwitch().getAttribute("aria-checked")).toBe("true");
  expect(container.textContent).not.toContain("Saving…");
});

it("reverts only that row and shows its error when the change fails", async () => {
  const write = deferred();
  invoke.mockImplementation(async (command: string) => {
    if (command === "mcp_discover") return [playwright];
    if (command === "mcp_set_enabled") return write.promise;
    return command === "claude_mcp_list" ? "" : undefined;
  });
  await renderPage();
  const row = playwrightRow();
  await act(async () => playwrightSwitch().click());
  expect(row.dataset.mcpEnabled).toBe("false");
  await act(async () => write.reject(new Error("Config is read-only")));
  expect(container.textContent).not.toContain("Checking servers");
  expect(playwrightRow()).toBe(row);
  expect(row.dataset.mcpEnabled).toBe("true");
  expect(row.textContent).toContain("On");
  expect(row.querySelector('[role="alert"]')?.textContent).toContain(
    "Config is read-only",
  );
  expect(playwrightSwitch().getAttribute("aria-checked")).toBe("true");
  expect(playwrightSwitch().disabled).toBe(false);
});

it("refreshes user-scope enablement when switching to another project", async () => {
  let enabled = true;
  respondWith(
    () => [{ ...codexDocs, transport: "stdio", enabled }],
    (command) => {
      if (command === "mcp_set_enabled") enabled = false;
      return undefined;
    },
  );
  await renderPage({ cwd: "/repo", recents: [{ path: "/other", openedAt: 1 }] });
  expect(groupSwitch("docs").getAttribute("aria-checked")).toBe("true");
  await act(async () => groupSwitch("docs").click());
  expect(groupSwitch("docs").getAttribute("aria-checked")).toBe("false");
  await selectProject("/other");
  expect(groupSwitch("docs").getAttribute("aria-checked")).toBe("false");
  expect(invoke).toHaveBeenCalledWith("mcp_discover", { cwd: "/other" });
});

it("shows unavailable controls without implying support for Claude Desktop or Cursor", async () => {
  respondWith([
    {
      provider: "claude_desktop",
      name: "desktop-docs",
      scope: "user",
      configPath: "/home/Claude/claude_desktop_config.json",
      transport: "stdio",
      enabled: true,
    },
    {
      provider: "cursor",
      name: "cursor-docs",
      scope: "project",
      configPath: "/repo/.cursor/mcp.json",
      transport: "stdio",
      enabled: true,
    },
  ]);
  await renderPage();
  expect(container.querySelectorAll('[role="switch"]')).toHaveLength(0);
  expect(groupRow("desktop-docs").textContent).toContain(
    "No switch for these providers.",
  );
  expect(groupRow("cursor-docs").textContent).toContain(
    "No switch for these providers.",
  );
});

it("searches by name and by provider", async () => {
  await renderPage();
  const search = container.querySelector<HTMLInputElement>(
    '[aria-label="Search MCP servers"]',
  )!;
  const type = (value: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(search, value);
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
  await type("codex");
  expect(container.textContent).toContain("docs");
  expect(container.querySelector('[data-mcp-name="sentry"]')).toBeNull();
  await type("SENT");
  expect(container.querySelector('[data-mcp-name="sentry"]')).not.toBeNull();
  expect(container.querySelector('[data-mcp-name="docs"]')).toBeNull();
  await type("nothing-like-this");
  expect(container.textContent).toContain("No servers match this filter.");
});

it("filters by state with counts", async () => {
  invoke.mockImplementation(async (command: string) =>
    command === "mcp_discover"
      ? [playwright, { ...playwright, name: "docs", enabled: false }, sentry]
      : command === "claude_mcp_list"
        ? "sentry: https://mcp.example.com - ! Needs authentication"
        : undefined,
  );
  await renderPage();
  const filter = container.querySelector('[aria-label="Filter MCP servers"]')!;
  const tab = (name: string) =>
    [...filter.querySelectorAll<HTMLButtonElement>("button")].find((candidate) =>
      candidate.textContent?.startsWith(name),
    )!;
  expect(tab("All").textContent).toContain("3");
  expect(tab("On here").textContent).toContain("2");
  expect(tab("Needs sign-in").textContent).toContain("1");
  expect(tab("Off").textContent).toContain("1");
  await act(async () => tab("Off").click());
  expect(container.querySelectorAll("[data-mcp-name]")).toHaveLength(1);
  expect(container.querySelector('[data-mcp-name="docs"]')).not.toBeNull();
  await act(async () => tab("Needs sign-in").click());
  expect(container.querySelector('[data-mcp-name="sentry"]')).not.toBeNull();
  expect(container.querySelectorAll("[data-mcp-name]")).toHaveLength(1);
});

it("shows configured rows while Claude health is still pending", async () => {
  let resolveHealth!: (output: string) => void;
  const discovery = invoke.getMockImplementation()!;
  invoke.mockImplementation((command: string, args: unknown) =>
    command === "claude_mcp_list"
      ? new Promise((resolve) => {
          resolveHealth = resolve;
        })
      : discovery(command, args),
  );
  await renderPage();
  expect(container.textContent).toContain("docs");
  expect(container.textContent).toContain("sentry");
  expect(container.textContent).not.toContain("Checking servers…");
  expect(container.querySelector('[aria-label^="Sign in to"]')).toBeNull();
  await act(async () =>
    resolveHealth("sentry: https://example.com - Needs authentication"),
  );
  expect(
    container.querySelector('[aria-label="Sign in to sentry (Claude Code)"]'),
  ).not.toBeNull();
});

it("adds a standard mcpServers entry to the selected provider and project", async () => {
  await renderPage({ cwd: "/repo", recents: [{ path: "/other", openedAt: 1 }] });
  await selectProject("/other");
  await act(async () =>
    container
      .querySelector<HTMLButtonElement>('[aria-label="Add MCP server"]')!
      .click(),
  );
  expect(document.body.textContent).toContain("Add MCP server");
  const provider = document.body.querySelector<HTMLButtonElement>(
    '[aria-label="Provider: Claude Code"]',
  )!;
  await act(async () => provider.click());
  const cursor = [
    ...document.body.querySelectorAll<HTMLButtonElement>('[role="option"]'),
  ].find((candidate) => candidate.textContent === "Cursor")!;
  await act(async () => cursor.click());
  const config = document.body.querySelector<HTMLTextAreaElement>("textarea")!;
  const json =
    '{"mcpServers":{"new-server":{"command":"npx","args":["example"]}}}';
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value",
    )!.set!.call(config, json);
    config.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () =>
    document.body
      .querySelector("form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
  );
  expect(invoke).toHaveBeenCalledWith("mcp_add", {
    cwd: "/other",
    provider: "cursor",
    name: "",
    config: json,
    scope: "project",
  });
  expect(lastLoadCall()).toEqual(["claude_mcp_list", { cwd: "/other" }]);
});

it("opens the same add modal from Paste JSON", async () => {
  await renderPage();
  await act(async () => button("Paste JSON").click());
  expect(document.body.textContent).toContain("Add MCP server");
  expect(document.body.querySelector("textarea")).not.toBeNull();
});

it("offers Antigravity when adding a server", async () => {
  await renderPage({ cwd: "/repo", recents: [] });
  await act(async () =>
    container
      .querySelector<HTMLButtonElement>('[aria-label="Add MCP server"]')!
      .click(),
  );
  await act(async () =>
    document.body
      .querySelector<HTMLButtonElement>('[aria-label="Provider: Claude Code"]')!
      .click(),
  );
  const antigravity = [
    ...document.body.querySelectorAll<HTMLButtonElement>('[role="option"]'),
  ].find((candidate) => candidate.textContent === "Antigravity");
  expect(antigravity).toBeDefined();
  await act(async () => antigravity!.click());
  expect(
    document.body.querySelector('[aria-label="Scope: Project"]'),
  ).not.toBeNull();
});

it("navigates provider choices with arrow keys", async () => {
  await renderPage();
  await act(async () =>
    container
      .querySelector<HTMLButtonElement>('[aria-label="Add MCP server"]')!
      .click(),
  );
  await act(async () =>
    document.body
      .querySelector<HTMLButtonElement>('[aria-label="Provider: Claude Code"]')!
      .click(),
  );
  const list = document.body.querySelector<HTMLElement>(
    '[role="listbox"][aria-label="Provider"]',
  )!;
  const options = list.querySelectorAll<HTMLButtonElement>('[role="option"]');
  await act(async () =>
    list.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
    ),
  );
  expect(document.activeElement).toBe(options[0]);
  await act(async () =>
    options[0].dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }),
    ),
  );
  expect(document.activeElement).toBe(options[options.length - 1]);
});

it("hides Sign in when a server has no known transport", async () => {
  respondWith([
    {
      provider: "claude",
      name: "unknown",
      scope: "local",
      configPath: "",
      transport: "",
    },
  ]);
  await renderPage();
  expect(container.textContent).toContain("unknown");
  expect(
    [...container.querySelectorAll("button")].some(
      (candidate) => candidate.textContent === "Sign in",
    ),
  ).toBe(false);
});

it("explains that OpenCode and Antigravity switch in every project", async () => {
  respondWith([
    {
      provider: "opencode",
      name: "oc-docs",
      scope: "user",
      configPath: "/home/.config/opencode/opencode.json",
      transport: "stdio",
      enabled: true,
    },
  ]);
  await renderPage();
  expect(
    groupRow("oc-docs").querySelector(
      '[title="OpenCode: on or off in every project"]',
    ),
  ).not.toBeNull();
  await act(async () => groupSwitch("oc-docs").click());
  expect(invoke).toHaveBeenCalledWith("mcp_set_enabled", {
    cwd: "/repo",
    provider: "opencode",
    scope: "user",
    configPath: "/home/.config/opencode/opencode.json",
    name: "oc-docs",
    enabled: false,
  });
});

it("ignores discovery from a previous project after cwd changes", async () => {
  let resolveOld!: (connections: unknown[]) => void;
  invoke.mockImplementation((command: string, args: { cwd: string }) => {
    if (command === "claude_mcp_list") return Promise.resolve("");
    if (command !== "mcp_discover") return Promise.resolve(undefined);
    if (args.cwd === "/old")
      return new Promise((resolve) => {
        resolveOld = resolve;
      });
    return Promise.resolve([
      {
        provider: "cursor",
        name: "new-project",
        scope: "project",
        configPath: "/new/.cursor/mcp.json",
        transport: "stdio",
      },
    ]);
  });
  await renderPage({ cwd: "/old" });
  await renderPage({ cwd: "/new" });
  expect(container.textContent).toContain("new-project");
  await act(async () =>
    resolveOld([
      {
        provider: "cursor",
        name: "old-project",
        scope: "project",
        configPath: "/old/.cursor/mcp.json",
        transport: "stdio",
      },
    ]),
  );
  expect(container.textContent).toContain("new-project");
  expect(container.textContent).not.toContain("old-project");
});

it("reuses the loaded list when returning to the page and reloads on Refresh", async () => {
  await renderPage();
  expect(loadCalls()).toBe(2);
  await act(async () => root.render(null));
  await renderPage();
  expect(container.textContent).toContain("sentry");
  expect(container.textContent).not.toContain("Checking servers…");
  expect(loadCalls()).toBe(2);

  respondWith([
    {
      provider: "cursor",
      name: "updated",
      scope: "project",
      configPath: "/repo/.cursor/mcp.json",
      transport: "stdio",
    },
  ]);
  await act(async () => button("Refresh").click());
  expect(loadCalls()).toBe(4);
  expect(container.textContent).toContain("updated");
  expect(container.textContent).not.toContain("sentry");

  await act(async () => root.render(null));
  await renderPage();
  expect(container.textContent).toContain("updated");
  expect(container.textContent).not.toContain("Checking servers…");
  expect(loadCalls()).toBe(4);
});

it("shares the first request across StrictMode and navigation while loading", async () => {
  let resolveDiscovery!: (connections: unknown[]) => void;
  let resolveHealth!: (output: string) => void;
  invoke.mockImplementation((command: string) =>
    command === "mcp_discover"
      ? new Promise((resolve) => {
          resolveDiscovery = resolve;
        })
      : command === "claude_mcp_list"
        ? new Promise((resolve) => {
            resolveHealth = resolve;
          })
        : Promise.resolve(undefined),
  );
  const page = () =>
    createElement(
      StrictMode,
      null,
      createElement(McpSettings, { cwd: "/repo" }),
    );
  await act(async () => root.render(page()));
  expect(loadCalls()).toBe(1);
  await act(async () => root.render(null));
  await act(async () => root.render(page()));
  expect(loadCalls()).toBe(1);
  await act(async () => resolveDiscovery([]));
  expect(loadCalls()).toBe(2);
  await act(async () => root.render(null));
  await act(async () => root.render(page()));
  expect(loadCalls()).toBe(2);
  await act(async () =>
    resolveHealth("remote: https://mcp.example.com - Connected"),
  );
  expect(container.textContent).toContain("remote");
  expect(container.textContent).not.toContain("Checking servers…");
});

it("caches an empty list until manually refreshed", async () => {
  respondWith([]);
  await renderPage();
  await act(async () => root.render(null));
  await renderPage();
  expect(container.textContent).toContain(
    "No MCP servers yet. Add one or paste its JSON.",
  );
  expect(container.textContent).not.toContain("Checking servers…");
  expect(loadCalls()).toBe(2);
});

it("keeps the list on Refresh and spins for a moment even when the reload is instant", async () => {
  await renderPage();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    await act(async () => button("Refresh").click());
    expect(container.textContent).toContain("sentry");
    expect(container.textContent).not.toContain("Checking servers…");
    const busy = button("Refreshing…");
    expect(busy.disabled).toBe(true);
    expect(busy.querySelector("svg")?.getAttribute("class")).toContain("animate-spin");
    await act(async () => vi.advanceTimersByTime(600));
    expect(button("Refresh").disabled).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

it("caches discovery failures and lets Refresh retry", async () => {
  invoke.mockRejectedValueOnce(new Error("Discovery failed"));
  await renderPage();
  await act(async () => root.render(null));
  await renderPage();
  expect(container.textContent).toContain("Discovery failed");
  expect(loadCalls()).toBe(1);
  await act(async () => button("Refresh").click());
  expect(container.textContent).toContain("sentry");
  expect(container.textContent).not.toContain("Discovery failed");
  expect(loadCalls()).toBe(3);
});

it("uses the shared project picker and caches each project's list", async () => {
  invoke.mockImplementation(
    async (command: string, args: { cwd: string }) =>
      command === "mcp_discover"
        ? [
            {
              provider: "cursor",
              name: `${args.cwd.slice(1)}-server`,
              scope: "project",
              configPath: `${args.cwd}/.cursor/mcp.json`,
              transport: "stdio",
            },
          ]
        : command === "claude_mcp_list"
          ? ""
          : undefined,
  );
  await renderPage({ cwd: "/repo", recents: [{ path: "/other", openedAt: 1 }] });
  expect(container.textContent).toContain("repo-server");
  await selectProject("/other");
  expect(container.textContent).toContain("other-server");
  expect(container.textContent).not.toContain("repo-server");
  expect(invoke).toHaveBeenCalledWith("mcp_discover", { cwd: "/other" });
  expect(invoke).toHaveBeenCalledWith("claude_mcp_list", { cwd: "/other" });
  expect(loadCalls()).toBe(4);
  await selectProject("/repo");
  expect(container.textContent).toContain("repo-server");
  expect(container.textContent).not.toContain("Checking servers…");
  expect(loadCalls()).toBe(4);
  await selectProject("/other");
  await act(async () => button("Refresh").click());
  expect(loadCalls()).toBe(6);
  expect(lastLoadCall()).toEqual(["claude_mcp_list", { cwd: "/other" }]);
});

it("shows Antigravity configured servers and uses its native switch without claiming connection", async () => {
  respondWith([
    {
      provider: "antigravity-cli",
      name: "agy-docs",
      scope: "project",
      configPath: "/repo/.agents/mcp_config.json",
      transport: "http",
      enabled: true,
    },
  ]);
  await renderPage();
  expect(groupRow("agy-docs").textContent).toContain("Antigravity");
  expect(container.textContent).not.toContain("Connected");
  expect(button("Sign in")).toBeUndefined();
  const toggle = container.querySelector<HTMLButtonElement>(
    '[role="switch"][aria-label="Disable agy-docs for this project"]',
  );
  expect(toggle).not.toBeNull();
  expect(
    groupRow("agy-docs").querySelector(
      '[title="Antigravity: on or off in every project"]',
    ),
  ).not.toBeNull();
  await act(async () => toggle!.click());
  expect(invoke).toHaveBeenCalledWith("mcp_set_enabled", {
    cwd: "/repo",
    provider: "antigravity-cli",
    scope: "project",
    configPath: "/repo/.agents/mcp_config.json",
    name: "agy-docs",
    enabled: false,
  });
});

it("opens a side panel with masked config and reveals secrets for ten seconds", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  respondWith([{ ...playwright, transport: "stdio" }], (command, args) =>
    command === "mcp_server_config"
      ? args.reveal
        ? '{"env":{"API_KEY":"abc123"}}'
        : '{"env":{"API_KEY":"••••••"}}'
      : undefined,
  );
  await renderPage();
  await act(async () =>
    groupRow("playwright")
      .querySelector<HTMLButtonElement>('[aria-label="Open playwright"]')!
      .click(),
  );
  const panel = container.querySelector<HTMLElement>(
    '[aria-label="playwright details"]',
  )!;
  expect(panel).not.toBeNull();
  await act(async () =>
    [...panel.querySelectorAll<HTMLButtonElement>('[role="tab"], button')]
      .find((candidate) => candidate.textContent === "Config")!
      .click(),
  );
  const config = () =>
    panel.querySelector<HTMLElement>('[aria-label="playwright config"]')!
      .textContent;
  expect(config()).toContain("••••••");
  expect(config()).not.toContain("abc123");
  await act(async () =>
    panel
      .querySelector<HTMLButtonElement>('[aria-label="Show secrets for 10 seconds"]')!
      .click(),
  );
  expect(config()).toContain("abc123");
  await act(async () => {
    await vi.advanceTimersByTimeAsync(9_000);
  });
  expect(config()).toContain("abc123");
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1_500);
  });
  expect(config()).toContain("••••••");
  expect(config()).not.toContain("abc123");
});

it("never shows secrets from a slow reveal reply that lands after hide", async () => {
  let finishReveal: (value: string) => void = () => undefined;
  respondWith([{ ...playwright, transport: "stdio" }], (command, args) =>
    command === "mcp_server_config"
      ? args.reveal
        ? new Promise<string>((resolve) => {
            finishReveal = resolve;
          })
        : '{"env":{"API_KEY":"••••••"}}'
      : undefined,
  );
  await renderPage();
  await act(async () =>
    groupRow("playwright")
      .querySelector<HTMLButtonElement>('[aria-label="Open playwright"]')!
      .click(),
  );
  const panel = container.querySelector<HTMLElement>(
    '[aria-label="playwright details"]',
  )!;
  await act(async () =>
    [...panel.querySelectorAll<HTMLButtonElement>('[role="tab"], button')]
      .find((candidate) => candidate.textContent === "Config")!
      .click(),
  );
  expect(invoke).toHaveBeenCalledWith(
    "mcp_server_config",
    expect.objectContaining({ cwd: "/repo", name: "playwright", reveal: false }),
  );
  const config = () =>
    panel.querySelector<HTMLElement>('[aria-label="playwright config"]')!
      .textContent;
  await act(async () =>
    panel
      .querySelector<HTMLButtonElement>('[aria-label="Show secrets for 10 seconds"]')!
      .click(),
  );
  await act(async () =>
    panel.querySelector<HTMLButtonElement>('[aria-label="Hide secrets"]')!.click(),
  );
  expect(config()).toContain("••••••");
  await act(async () => finishReveal('{"env":{"API_KEY":"abc123"}}'));
  expect(config()).not.toContain("abc123");
  expect(config()).toContain("••••••");
});

it("applies a preset after one confirmation that counts what changes", async () => {
  invoke.mockImplementation(async (command: string) => {
    if (command === "mcp_discover") return [playwright, { ...playwright, name: "docs", enabled: false }];
    if (command === "claude_mcp_list") return "";
    if (command === "mcp_presets_get")
      return { presets: [{ name: "Docs only", servers: ["docs"] }] };
    return undefined;
  });
  await renderPage();
  const chip = [...container.querySelectorAll("button")].find((candidate) =>
    candidate.textContent?.startsWith("Docs only"),
  )!;
  ask.mockImplementationOnce(async () => false);
  await act(async () => chip.click());
  expect(ask).toHaveBeenCalledWith(
    "Switch on 1 and off 1 servers for repo?",
    expect.objectContaining({ title: "Preset Docs only" }),
  );
  expect(
    invoke.mock.calls.some(([command]) => command === "mcp_set_enabled"),
  ).toBe(false);
  await act(async () => chip.click());
  const writes = invoke.mock.calls
    .filter(([command]) => command === "mcp_set_enabled")
    .map(([, args]) => [args.name, args.enabled]);
  expect(writes).toEqual(
    expect.arrayContaining([
      ["docs", true],
      ["playwright", false],
    ]),
  );
  expect(writes).toHaveLength(2);
});

it("saves the servers that are on as a preset", async () => {
  respondWith([playwright, { ...playwright, name: "docs", enabled: false }]);
  await renderPage();
  await act(async () => button("Save current as preset").click());
  const input = container.querySelector<HTMLInputElement>(
    '[aria-label="Preset name"]',
  )!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(input, "Browser");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () =>
    container
      .querySelector("form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
  );
  expect(invoke).toHaveBeenCalledWith("mcp_presets_set", {
    presets: { presets: [{ name: "Browser", servers: ["playwright"] }] },
  });
  expect(container.textContent).toContain("Browser");
});

it("sums the context of the servers that are on in the footer", async () => {
  invoke.mockImplementation(
    async (command: string, args: { targets?: unknown[] }) => {
      if (command === "mcp_discover")
        return [playwright, { ...playwright, name: "docs", enabled: true }];
      if (command === "claude_mcp_list") return "";
      if (command === "mcp_probe_cached")
        return (args.targets ?? []).map((_, index) =>
          index === 0
            ? { tools: [{ name: "a", description: "" }], toolsChars: 12_000, millis: 5 }
            : null,
        );
      return undefined;
    },
  );
  await renderPage();
  expect(container.textContent).toContain(
    "On in this project: 2 servers · ~3 k context before your first message",
  );
  expect(groupRow("playwright").textContent).toContain("1 tools · ~3 k context");
});
