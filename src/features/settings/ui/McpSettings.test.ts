// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { McpSettings } from "./McpSettings";
import { clearMcpSettingsCache } from "../model/mcpSettingsCache";

const invoke = vi.fn();
const ask = vi.fn(async (..._args: unknown[]) => true);
const applyMcpChange = vi.fn(async (..._args: unknown[]) => undefined);
const openPath = vi.fn(async (..._args: unknown[]) => undefined);
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invoke(...args),
}));
vi.mock("@tauri-apps/plugin-dialog", () => ({
  ask: (...args: unknown[]) => ask(...args),
}));
vi.mock("../model/mcpApply", () => ({
  applyMcpChange: (...args: unknown[]) => applyMcpChange(...args),
  mcpApplyNote: (provider: string) =>
    provider === "antigravity-cli"
      ? "Applies to new Antigravity chats"
      : "Open chats use it from their next message",
}));
vi.mock("../../../platform/tauri/fs", () => ({
  openPathWithDefaultApp: (...args: unknown[]) => openPath(...args),
}));

let container: HTMLDivElement;
let root: Root;

type Row = {
  provider: string;
  name: string;
  scope: string;
  configPath: string;
  transport: string;
  enabled?: boolean;
  accountsDiffer?: boolean;
};

const sentry: Row = {
  provider: "claude",
  name: "sentry",
  scope: "user",
  configPath: "/home/.claude.json",
  transport: "http",
  enabled: true,
};
const codexSentry: Row = {
  provider: "codex",
  name: "sentry",
  scope: "user",
  configPath: "/home/.codex/config.toml",
  transport: "http",
  enabled: false,
};
const docs: Row = {
  provider: "codex",
  name: "docs",
  scope: "user",
  configPath: "/home/.codex/config.toml",
  transport: "stdio",
  enabled: false,
};

let rows: Row[] = [];

function respondWith(next: Row[]) {
  rows = next;
}

beforeEach(() => {
  clearMcpSettingsCache();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  invoke.mockReset();
  ask.mockClear();
  ask.mockImplementation(async () => true);
  applyMcpChange.mockClear();
  openPath.mockClear();
  rows = [sentry, codexSentry, docs];
  invoke.mockImplementation(async (command: string) =>
    command === "mcp_discover"
      ? rows
      : command === "claude_mcp_list"
        ? ""
        : command === "mcp_probe_cached"
          ? []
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

function loadCalls(): number {
  return invoke.mock.calls.filter(([command]) => command === "mcp_discover").length;
}

function renderPage(cwd = "/repo") {
  return act(async () => root.render(createElement(McpSettings, { cwd })));
}

function button(text: string): HTMLButtonElement {
  return [...container.querySelectorAll("button")].find(
    (candidate) => candidate.textContent === text,
  )!;
}

function labelled(label: string): HTMLButtonElement {
  return container.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!;
}

function listItem(name: string): HTMLButtonElement {
  return container.querySelector<HTMLButtonElement>(`[data-mcp-name="${name}"]`)!;
}

function providerRow(provider: string, scope = "user"): HTMLElement {
  return [...container.querySelectorAll<HTMLElement>("[data-mcp-row]")].find((row) =>
    row.dataset.mcpRow!.startsWith(`${provider}\u0000${scope}\u0000`),
  )!;
}

function rowSwitch(provider: string): HTMLButtonElement {
  return providerRow(provider).querySelector<HTMLButtonElement>('[role="switch"]')!;
}

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (cause: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

it("lists servers with the apps they're on in, and selects the first one", async () => {
  await renderPage();
  expect(container.textContent).toContain(
    "Switches are global: on or off in every project and every account of that app.",
  );
  expect(listItem("sentry").getAttribute("aria-current")).toBe("true");
  expect(
    listItem("sentry").querySelector('[aria-label^="On in"]')?.getAttribute("aria-label"),
  ).toBe("On in Claude Code");
  expect(listItem("docs").textContent).toContain("Off");
  // The right side: one row per managed app, missing ones offer Connect.
  expect(providerRow("claude").dataset.mcpEnabled).toBe("true");
  expect(providerRow("codex").dataset.mcpEnabled).toBe("false");
  expect(container.querySelector('[data-mcp-missing="opencode"]')?.textContent).toContain(
    "Not added",
  );
  expect(container.textContent).not.toContain("On here");
  expect(container.textContent).not.toContain("preset");
});

it("filters by On and Off with counts", async () => {
  await renderPage();
  const filter = container.querySelector('[aria-label="Filter MCP servers"]')!;
  expect(filter.textContent).toContain("All2");
  expect(filter.textContent).toContain("On1");
  expect(filter.textContent).toContain("Off1");
  await act(async () =>
    [...filter.querySelectorAll("button")]
      .find((candidate) => candidate.textContent?.startsWith("Off"))!
      .click(),
  );
  expect(listItem("docs")).not.toBeNull();
  expect(listItem("sentry")).toBeNull();
});

it("switches one app's copy globally, then tells open chats and reloads", async () => {
  await renderPage();
  const before = loadCalls();
  respondWith([sentry, { ...codexSentry, enabled: true }, docs]);
  await act(async () => rowSwitch("codex").click());
  expect(invoke).toHaveBeenCalledWith("mcp_set_enabled", {
    cwd: "/repo",
    provider: "codex",
    scope: "user",
    configPath: "/home/.codex/config.toml",
    name: "sentry",
    enabled: true,
  });
  expect(applyMcpChange).toHaveBeenCalledWith("codex", "sentry", true);
  // Write first, then apply, then the list reads the files again.
  const setOrder = invoke.mock.invocationCallOrder[
    invoke.mock.calls.findIndex(([command]) => command === "mcp_set_enabled")
  ];
  expect(applyMcpChange.mock.invocationCallOrder[0]).toBeGreaterThan(setOrder);
  expect(loadCalls()).toBe(before + 1);
  expect(providerRow("codex").dataset.mcpEnabled).toBe("true");
  expect(container.textContent).toContain("Open chats use it from their next message");
});

it("lets the last click win when a switch is flipped twice quickly", async () => {
  await renderPage();
  const first = deferred();
  const calls: boolean[] = [];
  invoke.mockImplementation(async (command: string, args?: { enabled?: boolean }) => {
    if (command === "mcp_set_enabled") {
      calls.push(args!.enabled!);
      if (calls.length === 1) await first.promise;
      return undefined;
    }
    if (command === "mcp_discover") return rows;
    if (command === "mcp_probe_cached") return [];
    return command === "claude_mcp_list" ? "" : undefined;
  });
  await act(async () => rowSwitch("claude").click());
  expect(providerRow("claude").dataset.mcpEnabled).toBe("false");
  await act(async () => rowSwitch("claude").click());
  expect(providerRow("claude").dataset.mcpEnabled).toBe("true");
  respondWith([{ ...sentry, enabled: true }, codexSentry, docs]);
  await act(async () => first.resolve());
  // Calls for one row run in order; the second waits for the first.
  expect(calls).toEqual([false, true]);
  expect(providerRow("claude").dataset.mcpEnabled).toBe("true");
});

it("reverts only that row and shows its error when the change fails", async () => {
  await renderPage();
  invoke.mockImplementation(async (command: string) => {
    if (command === "mcp_set_enabled") throw new Error("Config is locked");
    if (command === "mcp_discover") return rows;
    if (command === "mcp_probe_cached") return [];
    return command === "claude_mcp_list" ? "" : undefined;
  });
  await act(async () => rowSwitch("codex").click());
  expect(providerRow("codex").dataset.mcpEnabled).toBe("false");
  expect(providerRow("codex").querySelector('[role="alert"]')?.textContent).toContain(
    "Config is locked",
  );
  expect(providerRow("claude").querySelector('[role="alert"]')).toBeNull();
  expect(applyMcpChange).not.toHaveBeenCalled();
});

it("deletes one app's copy after a confirm that names the app and file", async () => {
  await renderPage();
  respondWith([sentry, docs]);
  await act(async () => labelled("Delete sentry from Codex").click());
  expect(ask.mock.calls[0][0]).toBe(
    "Remove sentry from Codex? This deletes its section in /home/.codex/config.toml.",
  );
  expect(invoke).toHaveBeenCalledWith("mcp_remove", {
    cwd: "/repo",
    provider: "codex",
    scope: "user",
    configPath: "/home/.codex/config.toml",
    name: "sentry",
  });
  expect(applyMcpChange).toHaveBeenCalledWith("codex", "sentry", null);
  expect(container.querySelector('[data-mcp-missing="codex"]')).not.toBeNull();
});

it("warns when deleting the only copy, and does nothing when cancelled", async () => {
  await renderPage();
  await act(async () => listItem("docs").click());
  ask.mockImplementation(async () => false);
  await act(async () => labelled("Delete docs from Codex").click());
  expect(ask.mock.calls[0][0]).toContain(
    "It's the only copy, so the server leaves this list.",
  );
  expect(invoke).not.toHaveBeenCalledWith("mcp_remove", expect.anything());
});

it("shows project-file servers as read-only with Open file", async () => {
  respondWith([
    {
      provider: "claude",
      name: "repo-tool",
      scope: "project",
      configPath: "/work/my-app/.mcp.json",
      transport: "stdio",
      enabled: true,
    },
  ]);
  await renderPage();
  const row = providerRow("claude", "project");
  expect(row.textContent).toContain("From my-app");
  expect(row.textContent).toContain("Read-only");
  expect(row.querySelector('[role="switch"]')).toBeNull();
  expect(row.textContent).not.toContain("Delete");
  await act(async () =>
    [...row.querySelectorAll("button")]
      .find((candidate) => candidate.textContent === "Open file")!
      .click(),
  );
  expect(openPath).toHaveBeenCalledWith("/work/my-app/.mcp.json");
});

it("opens the app's file from Edit", async () => {
  await renderPage();
  await act(async () => labelled("Edit sentry in Claude Code").click());
  expect(openPath).toHaveBeenCalledWith("/home/.claude.json");
});

it("offers Match accounts when an account copy differs", async () => {
  respondWith([{ ...sentry, accountsDiffer: true }]);
  await renderPage();
  expect(listItem("sentry").querySelector('[aria-label="Needs attention"]')).not.toBeNull();
  expect(providerRow("claude").textContent).toContain("Accounts differ");
  respondWith([sentry]);
  await act(async () => labelled("Match Claude Code accounts for sentry").click());
  expect(invoke).toHaveBeenCalledWith("mcp_sync_accounts", {
    provider: "claude",
    name: "sentry",
  });
  expect(providerRow("claude").textContent).not.toContain("Accounts differ");
});

it("connects a server to a missing app and blocks transports it can't take", async () => {
  respondWith([{ ...sentry, transport: "sse" }]);
  await renderPage();
  expect(labelled("Connect sentry to Codex").disabled).toBe(true);
  expect(container.querySelector('[data-mcp-missing="codex"]')?.textContent).toContain(
    "Codex doesn't support SSE servers",
  );
  await act(async () => labelled("Connect sentry to OpenCode").click());
  expect(invoke).toHaveBeenCalledWith("mcp_copy_to", {
    cwd: "/repo",
    fromProvider: "claude",
    fromConfigPath: "/home/.claude.json",
    name: "sentry",
    toProvider: "opencode",
  });
  expect(applyMcpChange).toHaveBeenCalledWith("opencode", "sentry", null);
});

it("adds a server to every app, switched off, and reports each result", async () => {
  await renderPage();
  invoke.mockImplementation(async (command: string) => {
    if (command === "mcp_add_everywhere")
      return [
        { provider: "claude", error: null },
        { provider: "codex", error: null },
        { provider: "opencode", error: null },
        { provider: "antigravity-cli", error: "Antigravity CLI not found" },
      ];
    if (command === "mcp_discover") return rows;
    if (command === "mcp_probe_cached") return [];
    return command === "claude_mcp_list" ? "" : undefined;
  });
  await act(async () => labelled("Add MCP server").click());
  expect(document.body.querySelector('[aria-label="Provider: Claude Code"]')).toBeNull();
  const config = document.body.querySelector<HTMLTextAreaElement>("textarea")!;
  const json = '{"mcpServers":{"new-server":{"type":"http","url":"https://x.dev/mcp"}}}';
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(
      config,
      json,
    );
    config.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () =>
    document.body
      .querySelector("form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
  );
  expect(invoke).toHaveBeenCalledWith("mcp_add_everywhere", {
    cwd: "/repo",
    name: "",
    config: json,
  });
  expect(container.textContent).toContain(
    "Added to Claude Code, Codex, OpenCode · Antigravity: Antigravity CLI not found. Every copy starts off.",
  );
  expect(applyMcpChange).toHaveBeenCalledTimes(3);
});

it("caches an empty list until manually refreshed", async () => {
  respondWith([]);
  await renderPage();
  await act(async () => root.render(null));
  await renderPage();
  expect(container.textContent).toContain("No MCP servers yet. Add one.");
  expect(container.textContent).not.toContain("Checking servers…");
  expect(loadCalls()).toBe(1);
  await act(async () => button("Refresh").click());
  expect(loadCalls()).toBe(2);
});
