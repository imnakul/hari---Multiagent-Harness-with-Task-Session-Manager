import { invoke } from "@tauri-apps/api/core";
import { ask } from "@tauri-apps/plugin-dialog";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { openPathWithDefaultApp } from "../../../platform/tauri/fs";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { SegmentedSwitch } from "../../../shared/ui/SegmentedSwitch";
import { Plus, RefreshCw, Search } from "../../../shared/ui/icons";
import {
  AddServerModal,
  ProviderIcon,
  describeAddResults,
  type McpAddResult,
} from "./McpAddServerModal";
import { McpServerDetail, mcpRowKey } from "./McpServerDetail";
import { MCP_PROVIDER_LABELS, type McpConnection } from "../model/mcp";
import { applyMcpChange } from "../model/mcpApply";
import { parseProbe, type McpProbeResult } from "../model/mcpProbe";
import {
  copySource,
  groupMcpConnections,
  matchesFilter,
  matchesSearch,
  signInKey,
  type CopyTarget,
  type McpFilter,
  type McpLibraryRow,
  type McpServerGroup,
} from "../model/mcpLibrary";
import {
  clearMcpSettingsCache,
  getCachedMcpSettings,
  loadMcpSettings,
  subscribeMcpSettings,
  type McpServerRow,
  type McpSettingsSnapshot,
} from "../model/mcpSettingsCache";

type Provider = McpConnection["provider"];

const REFRESH_MIN_MS = 600;

/** A switch the user flipped: the requested state, until the refresh lands. */
type RowToggle = { enabled: boolean; pending: boolean };

/**
 * Fork (L-517): Settings → MCP. Every switch edits the app's global config, so
 * a server is on or off in every project and every MonoCode account of that
 * app. Left: the server list; right: one row per app.
 */
export function McpSettings({ cwd }: { cwd: string }) {
  const cached = getCachedMcpSettings(cwd);
  const [servers, setServers] = useState<McpServerRow[]>(cached?.servers ?? []);
  const [filter, setFilter] = useState<McpFilter>("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(!cached);
  const [busy, setBusy] = useState<string | null>(null);
  const [toggles, setToggles] = useState<Record<string, RowToggle>>({});
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [error, setError] = useState(cached?.error ?? "");
  const [claudeError, setClaudeError] = useState(cached?.claudeError ?? "");
  const [addOpen, setAddOpen] = useState(false);
  const [signIn, setSignIn] = useState<ReadonlySet<string>>(new Set());
  const [probes, setProbes] = useState<ReadonlyMap<string, McpProbeResult>>(
    new Map(),
  );
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const refreshGeneration = useRef(0);
  const toggleGeneration = useRef(new Map<string, number>());
  const toggleChain = useRef(new Map<string, Promise<void>>());

  const applySnapshot = useCallback((snapshot: McpSettingsSnapshot) => {
    setServers(snapshot.servers);
    setError(snapshot.error);
    setClaudeError(snapshot.claudeError);
    setLoading(false);
  }, []);

  useEffect(
    () => subscribeMcpSettings(cwd, applySnapshot),
    [cwd, applySnapshot],
  );

  const refresh = useCallback(
    async (force = true, quiet = false) => {
      const generation = ++refreshGeneration.current;
      const previous = getCachedMcpSettings(cwd);
      if (!force) {
        setServers(previous?.servers ?? []);
        setError(previous?.error ?? "");
        setClaudeError(previous?.claudeError ?? "");
      }
      // A quiet refresh never swaps the list for the loading message.
      if (!quiet) setLoading(force || !previous);
      const snapshot = await loadMcpSettings(cwd, force);
      if (generation === refreshGeneration.current) {
        applySnapshot(getCachedMcpSettings(cwd) ?? snapshot);
      }
    },
    [cwd, applySnapshot],
  );

  // Refresh keeps the list on screen, spins its icon and dims the rows; the
  // spin lasts at least REFRESH_MIN_MS so a fast reload still reads as one.
  async function refreshNow() {
    setRefreshing(true);
    const started = Date.now();
    try {
      await refresh(true, true);
    } finally {
      const left = REFRESH_MIN_MS - (Date.now() - started);
      if (left > 0) await new Promise((done) => setTimeout(done, left));
      setRefreshing(false);
    }
  }

  useEffect(() => {
    void refresh(false);
    return () => {
      refreshGeneration.current += 1;
    };
  }, [refresh]);

  // A switch the user flipped shows its requested state until the list catches up.
  const rows = useMemo<McpLibraryRow[]>(
    () =>
      servers.map((row) => {
        const toggle = toggles[mcpRowKey(row)];
        return toggle ? { ...row, enabled: toggle.enabled } : row;
      }),
    [servers, toggles],
  );
  const baseGroups = useMemo(
    () => groupMcpConnections(rows, signIn),
    [rows, signIn],
  );

  // Saved tool measurements give each server its context cost without starting it.
  const probeKey = useMemo(
    () =>
      baseGroups
        .map((group) => {
          const source = copySource(group);
          return source ? `${group.name}\u0000${source.provider}\u0000${source.configPath}` : "";
        })
        .join("\u0001"),
    [baseGroups],
  );
  useEffect(() => {
    const targets = baseGroups.flatMap((group) => {
      const source = copySource(group);
      return source
        ? [{ provider: source.provider, configPath: source.configPath, name: group.name }]
        : [];
    });
    if (targets.length === 0) return;
    let cancelled = false;
    void Promise.resolve(invoke<unknown>("mcp_probe_cached", { targets }))
      .then((value) => {
        if (cancelled || !Array.isArray(value)) return;
        setProbes((current) => {
          const next = new Map(current);
          value.forEach((entry, index) => {
            const probe = parseProbe(entry);
            if (probe) next.set(targets[index].name, probe);
          });
          return next;
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // The target list is fully described by probeKey.
  }, [probeKey]);

  const groups = useMemo<McpServerGroup[]>(
    () =>
      baseGroups.map((group) => ({
        ...group,
        contextChars: probes.get(group.name)?.toolsChars,
      })),
    [baseGroups, probes],
  );

  const counts = useMemo(
    () => ({
      all: groups.length,
      on: groups.filter((group) => matchesFilter(group, "on")).length,
      off: groups.filter((group) => matchesFilter(group, "off")).length,
    }),
    [groups],
  );
  const visible = useMemo(
    () =>
      groups.filter(
        (group) =>
          matchesFilter(group, filter) &&
          matchesSearch(group, search, (provider) => MCP_PROVIDER_LABELS[provider]),
      ),
    [groups, filter, search],
  );
  const selected =
    visible.find((group) => group.name === selectedName) ?? visible[0] ?? null;
  const pending = useMemo(
    () =>
      new Set(
        Object.entries(toggles)
          .filter(([, toggle]) => toggle.pending)
          .map(([key]) => key),
      ),
    [toggles],
  );

  /** Switches one app's copy everywhere. The last click wins; calls for one row run in order. */
  const setRowEnabled = useCallback(
    (row: McpLibraryRow, enabled: boolean): Promise<void> => {
      const key = mcpRowKey(row);
      const generation = (toggleGeneration.current.get(key) ?? 0) + 1;
      toggleGeneration.current.set(key, generation);
      setToggles((current) => ({ ...current, [key]: { enabled, pending: true } }));
      setRowErrors((current) => ({ ...current, [key]: "" }));
      const run = async (): Promise<void> => {
        const isLatest = (): boolean =>
          toggleGeneration.current.get(key) === generation;
        const settle = (): void => {
          if (isLatest()) setToggles(({ [key]: _settled, ...rest }) => rest);
        };
        try {
          await invoke("mcp_set_enabled", {
            cwd,
            provider: row.provider,
            scope: row.scope,
            configPath: row.configPath,
            name: row.name,
            enabled,
          });
        } catch (cause) {
          if (isLatest()) {
            setToggles(({ [key]: _failed, ...rest }) => rest);
            setRowErrors((current) => ({ ...current, [key]: String(cause) }));
          }
          return;
        }
        // Saved: open chats pick it up; then the list reads the files again.
        await applyMcpChange(row.provider, row.name, enabled);
        clearMcpSettingsCache();
        if (!isLatest()) return;
        setToggles((current) => ({ ...current, [key]: { enabled, pending: false } }));
        await refresh(true, true).finally(settle);
      };
      const chained = (toggleChain.current.get(key) ?? Promise.resolve()).then(run);
      toggleChain.current.set(key, chained);
      return chained;
    },
    [cwd, refresh],
  );

  /** Runs one write, then tells open chats and reloads the list. */
  async function change(
    busyKey: string,
    errorKey: string | null,
    write: () => Promise<unknown>,
    after: () => Promise<void>,
  ): Promise<boolean> {
    setBusy(busyKey);
    setError("");
    if (errorKey) setRowErrors((current) => ({ ...current, [errorKey]: "" }));
    try {
      await write();
      await after();
      clearMcpSettingsCache();
      await refresh(true, true);
      return true;
    } catch (cause) {
      if (errorKey) setRowErrors((current) => ({ ...current, [errorKey]: String(cause) }));
      else setError(String(cause));
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function login(provider: Provider, name: string) {
    const done = await change(
      `${provider}\u0000${name}`,
      null,
      () => invoke("mcp_provider_login", { cwd, provider, name }),
      async () => undefined,
    );
    if (done) {
      setSignIn((current) => {
        const next = new Set(current);
        next.delete(signInKey(provider, name));
        return next;
      });
    }
  }

  async function connect(group: McpServerGroup, target: CopyTarget) {
    const source = copySource(group);
    if (!source) return;
    const key = `copy\u0000${group.name}\u0000${target}`;
    const done = await change(
      key,
      key,
      () =>
        invoke("mcp_copy_to", {
          cwd,
          fromProvider: source.provider,
          fromConfigPath: source.configPath,
          name: group.name,
          toProvider: target,
        }),
      () => applyMcpChange(target, group.name, null),
    );
    if (!done) return;
    // OAuth state of the copy can't be read; a remote server is assumed to need it.
    if (group.transport === "http" || group.transport === "sse") {
      setSignIn((current) => new Set(current).add(signInKey(target, group.name)));
    }
    setNotice(`Connected ${group.name} to ${MCP_PROVIDER_LABELS[target]}.`);
  }

  async function remove(group: McpServerGroup, row: McpLibraryRow) {
    const label = MCP_PROVIDER_LABELS[row.provider];
    const only = group.rows.length === 1;
    const message =
      `Remove ${row.name} from ${label}? This deletes its section in ${row.configPath}.` +
      (only ? " It's the only copy, so the server leaves this list." : "");
    if (!(await ask(message, { title: "Remove MCP server", kind: "warning" }))) return;
    const done = await change(
      `delete\u0000${mcpRowKey(row)}`,
      mcpRowKey(row),
      () =>
        invoke("mcp_remove", {
          cwd,
          provider: row.provider,
          scope: row.scope,
          configPath: row.configPath,
          name: row.name,
        }),
      () => applyMcpChange(row.provider, row.name, null),
    );
    if (done) setNotice(`Removed ${row.name} from ${label}.`);
  }

  async function syncAccounts(provider: Provider, name: string) {
    const done = await change(
      `sync\u0000${provider}\u0000${name}`,
      null,
      () => invoke("mcp_sync_accounts", { provider, name }),
      () => applyMcpChange(provider, name, null),
    );
    if (done) setNotice(`${MCP_PROVIDER_LABELS[provider]} accounts now match for ${name}.`);
  }

  async function added(name: string, results: McpAddResult[]) {
    for (const result of results) {
      if (result.error === null) await applyMcpChange(result.provider, name, null);
    }
    setNotice(`${describeAddResults(results)}. Every copy starts off.`);
    setSelectedName(name);
    clearMcpSettingsCache();
    await refresh(true, true);
  }

  return (
    <div
      id="setting-mcp-servers"
      data-setting-id="mcp-servers"
      className="space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">MCP servers</h2>
          <p className="mt-1 text-xs text-content/55">
            Switches are global: on or off in every project and every account
            of that app.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <SecondaryButton
            onClick={() => void refreshNow()}
            disabled={loading || refreshing || busy !== null}
            aria-busy={refreshing || undefined}
          >
            <RefreshCw
              className={`size-3.5 ${refreshing ? "animate-spin motion-reduce:animate-none" : ""}`}
            />
            {refreshing ? "Refreshing…" : "Refresh"}
          </SecondaryButton>
          <SecondaryButton
            aria-label="Add MCP server"
            onClick={() => setAddOpen(true)}
          >
            <Plus className="size-3.5" />
            Add
          </SecondaryButton>
        </div>
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-md border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-400"
        >
          {error}
        </p>
      ) : null}
      {claudeError ? (
        <p className="text-xs text-content/55">
          Claude connection status unavailable: {claudeError}
        </p>
      ) : null}
      <p role="status" aria-live="polite" className="text-xs text-content/55 empty:sr-only">
        {notice}
      </p>

      <div
        aria-busy={refreshing || undefined}
        className={`flex items-start gap-4 transition-opacity duration-200 ${refreshing ? "opacity-50" : ""}`}
      >
        <div className="w-64 shrink-0 space-y-3 rounded-xl border border-content/10 bg-content/3 p-3">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-content/45" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Search MCP servers"
              placeholder="Search by name or app"
              className="h-7.5 w-full rounded-md border border-content/10 bg-content/5 pl-8 pr-2 text-[13px] outline-none focus-visible:border-content/30"
            />
          </label>
          <SegmentedSwitch<McpFilter>
            ariaLabel="Filter MCP servers"
            value={filter}
            onChange={setFilter}
            options={[
              { id: "all", label: "All", count: counts.all },
              { id: "on", label: "On", count: counts.on },
              { id: "off", label: "Off", count: counts.off },
            ]}
          />
          {loading ? (
            <p className="px-1 text-sm text-content/55">Checking servers…</p>
          ) : groups.length === 0 ? (
            <p className="px-1 text-sm text-content/55">No MCP servers yet. Add one.</p>
          ) : visible.length === 0 ? (
            <p className="px-1 text-sm text-content/55">No servers match.</p>
          ) : (
            <ul role="list" aria-label="MCP servers" className="-mx-1 space-y-0.5">
              {visible.map((group) => {
                const active = selected?.name === group.name;
                return (
                  <li key={group.name}>
                    <button
                      type="button"
                      data-mcp-name={group.name}
                      aria-current={active || undefined}
                      onClick={() => setSelectedName(group.name)}
                      className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-accent ${
                        active ? "bg-content/8" : "hover:bg-content/5"
                      }`}
                    >
                      <span
                        className={`min-w-0 flex-1 truncate text-[13px] ${
                          group.onIn.length > 0 ? "text-content" : "text-content/55"
                        }`}
                      >
                        {group.name}
                      </span>
                      {group.warn ? (
                        <span
                          aria-label="Needs attention"
                          title="Accounts differ or sign-in needed"
                          className="size-1.5 shrink-0 rounded-full bg-amber-400"
                        />
                      ) : null}
                      {group.onIn.length > 0 ? (
                        <span
                          className="flex shrink-0 items-center gap-1"
                          aria-label={`On in ${group.onIn.map((provider) => MCP_PROVIDER_LABELS[provider]).join(", ")}`}
                        >
                          {group.onIn.map((provider) => (
                            <ProviderIcon key={provider} provider={provider} />
                          ))}
                        </span>
                      ) : (
                        <span className="shrink-0 text-[11px] text-content/40">Off</span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {selected ? (
          <McpServerDetail
            key={selected.name}
            group={selected}
            cwd={cwd}
            cachedProbe={probes.get(selected.name) ?? null}
            shownOn={(row) => row.enabled !== false}
            pending={pending}
            errors={rowErrors}
            busy={busy}
            onToggle={(row, enabled) => void setRowEnabled(row, enabled)}
            onEdit={(row) =>
              void openPathWithDefaultApp(row.configPath).catch((cause) =>
                setError(String(cause)),
              )
            }
            onDelete={(row) => void remove(selected, row)}
            onConnect={(target) => void connect(selected, target)}
            onSync={(provider) => void syncAccounts(provider, selected.name)}
            onSignIn={(provider) => void login(provider, selected.name)}
            onProbed={(name, probe) =>
              setProbes((current) => new Map(current).set(name, probe))
            }
            onNeedsSignIn={(provider, name) =>
              setSignIn((current) => new Set(current).add(signInKey(provider, name)))
            }
          />
        ) : null}
      </div>

      {addOpen ? (
        <AddServerModal
          cwd={cwd}
          onClose={() => setAddOpen(false)}
          onAdded={added}
        />
      ) : null}
    </div>
  );
}
