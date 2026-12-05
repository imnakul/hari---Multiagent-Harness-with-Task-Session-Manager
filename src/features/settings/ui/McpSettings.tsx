import { invoke } from "@tauri-apps/api/core";
import { ask } from "@tauri-apps/plugin-dialog";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { forgetClaudeOffServers } from "../../../integrations/harness/providers/claude/claude";
import { forgetMcpOffLists } from "../../../integrations/harness/providers/codex/codex";
import { SearchableProjectPicker } from "../../projects/ui/SearchableProjectPicker";
import type { RecentProject } from "../../projects/model/recents";
import { SearchableSelect } from "../../../shared/ui/SearchableSelect";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { SegmentedSwitch } from "../../../shared/ui/SegmentedSwitch";
import { SlidePanel } from "../../../shared/ui/SlidePanel";
import {
  Bookmark,
  Check,
  CircleAlert,
  Loader,
  Plus,
  RefreshCw,
  Search,
} from "../../../shared/ui/icons";
import { SettingsToggle as Toggle } from "./SettingsToggle";
import { AddServerModal, ProviderIcon } from "./McpAddServerModal";
import {
  McpServerPanel,
  parseProbe,
  type McpProbeResult,
} from "./McpServerPanel";
import { MCP_PROVIDER_LABELS } from "../model/mcp";
import {
  COPY_TARGETS,
  GLOBAL_SWITCH_PROVIDERS,
  copySource,
  formatContext,
  groupMcpConnections,
  isSwitchable,
  matchesFilter,
  matchesSearch,
  presetChanges,
  signInKey,
  summarizeOnHere,
  type CopyTarget,
  type McpFilter,
  type McpLibraryRow,
  type McpPreset,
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

type Scope = McpServerRow["scope"];

const REFRESH_MIN_MS = 600;

const SCOPE_OPTIONS = [
  { value: "local", label: "Local" },
  { value: "project", label: "Project" },
  { value: "user", label: "User" },
];

/** A switch the user flipped: the requested state, until the refresh lands. */
type GroupToggle = { enabled: boolean; pending: boolean };

function projectName(cwd: string): string {
  return cwd.split(/[\\/]/).filter(Boolean).pop() ?? cwd;
}

/** Narrows `mcp_presets_get`: a bad file reads as no presets. */
function parsePresets(value: unknown): McpPreset[] {
  if (!value || typeof value !== "object") return [];
  const list = (value as { presets?: unknown }).presets;
  if (!Array.isArray(list)) return [];
  return list.flatMap((preset: unknown) => {
    if (!preset || typeof preset !== "object") return [];
    const { name, servers } = preset as Record<string, unknown>;
    if (typeof name !== "string" || !Array.isArray(servers)) return [];
    return [
      {
        name,
        servers: servers.filter(
          (server): server is string => typeof server === "string",
        ),
      },
    ];
  });
}

/** One tooltip for the providers whose switch edits their file (T3). */
function globalSwitchNote(group: McpServerGroup): string | undefined {
  const providers = [
    ...new Set(
      group.rows
        .filter((row) => isSwitchable(row) && GLOBAL_SWITCH_PROVIDERS.has(row.provider))
        .map((row) => MCP_PROVIDER_LABELS[row.provider]),
    ),
  ];
  return providers.length === 0
    ? undefined
    : providers.map((label) => `${label}: on or off in every project`).join(" · ");
}

export function McpSettings({
  cwd,
  recents = [],
}: {
  cwd: string;
  recents?: RecentProject[];
}) {
  const [selection, setSelection] = useState({ initialCwd: cwd, project: cwd });
  const project = selection.initialCwd === cwd ? selection.project : cwd;
  return (
    <McpConnections
      key={project}
      cwd={project}
      projectPicker={
        <SearchableProjectPicker
          cwd={project}
          railCwd={cwd}
          recents={recents}
          className="w-fit max-w-full shrink-0"
          buttonClassName="h-7.5 max-w-full gap-2 bg-content/5 px-2.5 text-[13px] hover:bg-content/12 active:scale-[0.98]"
          onSelectProject={(path) =>
            setSelection({ initialCwd: cwd, project: path })
          }
        />
      }
    />
  );
}

function McpConnections({
  cwd,
  projectPicker,
}: {
  cwd: string;
  projectPicker: ReactNode;
}) {
  const cached = getCachedMcpSettings(cwd);
  const [servers, setServers] = useState<McpServerRow[]>(cached?.servers ?? []);
  const [filter, setFilter] = useState<McpFilter>("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(!cached);
  const [busy, setBusy] = useState<string | null>(null);
  const [toggles, setToggles] = useState<Record<string, GroupToggle>>({});
  const [toggleErrors, setToggleErrors] = useState<Record<string, string>>({});
  const [copying, setCopying] = useState<string | null>(null);
  const [copyErrors, setCopyErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [error, setError] = useState(cached?.error ?? "");
  const [claudeError, setClaudeError] = useState(cached?.claudeError ?? "");
  const [addOpen, setAddOpen] = useState(false);
  const [removeScopes, setRemoveScopes] = useState<Record<string, Scope>>({});
  const [signIn, setSignIn] = useState<ReadonlySet<string>>(new Set());
  const [probes, setProbes] = useState<ReadonlyMap<string, McpProbeResult>>(
    new Map(),
  );
  const [presets, setPresets] = useState<McpPreset[]>([]);
  const [savingPreset, setSavingPreset] = useState(false);
  const [presetName, setPresetName] = useState("");
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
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

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve(invoke<unknown>("mcp_presets_get"))
      .then((value) => {
        if (!cancelled) setPresets(parsePresets(value));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const baseGroups = useMemo(
    () => groupMcpConnections(servers, signIn),
    [servers, signIn],
  );

  // Saved tool measurements give each row its context cost without starting servers.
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
      baseGroups.map((group) => {
        const toggle = toggles[group.name];
        return {
          ...group,
          enabledHere: toggle ? toggle.enabled : group.enabledHere,
          contextChars: probes.get(group.name)?.toolsChars,
        };
      }),
    [baseGroups, toggles, probes],
  );

  const counts = useMemo(
    () => ({
      all: groups.length,
      on: groups.filter((group) => matchesFilter(group, "on")).length,
      signIn: groups.filter((group) => matchesFilter(group, "signIn")).length,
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
  const footer = summarizeOnHere(groups);
  const selected = groups.find((group) => group.name === selectedName) ?? null;

  const afterChange = useCallback(() => {
    clearMcpSettingsCache();
    forgetClaudeOffServers();
    forgetMcpOffLists();
  }, []);

  /** Switches one server for this project. The last click wins; calls for one name run in order. */
  const setGroupEnabled = useCallback(
    (group: McpServerGroup, enabled: boolean): Promise<void> => {
      const name = group.name;
      const generation = (toggleGeneration.current.get(name) ?? 0) + 1;
      toggleGeneration.current.set(name, generation);
      setToggles((current) => ({
        ...current,
        [name]: { enabled, pending: true },
      }));
      setToggleErrors((current) => ({ ...current, [name]: "" }));
      const run = async (): Promise<void> => {
        const isLatest = (): boolean =>
          toggleGeneration.current.get(name) === generation;
        const settle = (): void => {
          if (isLatest()) setToggles(({ [name]: _settled, ...rest }) => rest);
        };
        try {
          for (const row of group.rows.filter(isSwitchable)) {
            await invoke("mcp_set_enabled", {
              cwd,
              provider: row.provider,
              scope: row.scope,
              configPath: row.configPath,
              name,
              enabled,
            });
          }
        } catch (cause) {
          if (isLatest()) {
            setToggles(({ [name]: _failed, ...rest }) => rest);
            setToggleErrors((current) => ({ ...current, [name]: String(cause) }));
          }
          return;
        }
        afterChange();
        if (!isLatest()) return;
        setToggles((current) => ({
          ...current,
          [name]: { enabled, pending: false },
        }));
        // Keep showing the requested state until the discovered one arrives.
        await refresh(true, true).finally(settle);
      };
      const chained = (toggleChain.current.get(name) ?? Promise.resolve()).then(run);
      toggleChain.current.set(name, chained);
      return chained;
    },
    [cwd, refresh, afterChange],
  );

  async function login(provider: McpLibraryRow["provider"], name: string) {
    setBusy(`${provider}\u0000${name}`);
    setError("");
    try {
      await invoke("mcp_provider_login", { cwd, provider, name });
      setSignIn((current) => {
        const next = new Set(current);
        next.delete(signInKey(provider, name));
        return next;
      });
      await refresh();
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBusy(null);
    }
  }

  async function copyTo(group: McpServerGroup, target: CopyTarget) {
    const source = copySource(group);
    if (!source) return;
    const key = `${group.name}\u0000${target}`;
    setCopying(key);
    setCopyErrors((current) => ({ ...current, [key]: "" }));
    try {
      await invoke("mcp_copy_to", {
        cwd,
        fromProvider: source.provider,
        fromConfigPath: source.configPath,
        name: group.name,
        toProvider: target,
      });
      // OAuth state of the copy can't be read; a remote server is assumed to need it.
      if (group.transport === "http" || group.transport === "sse") {
        setSignIn((current) => new Set(current).add(signInKey(target, group.name)));
      }
      afterChange();
      setNotice(`Copied ${group.name} to ${MCP_PROVIDER_LABELS[target]}.`);
      await refresh(true, true);
    } catch (cause) {
      setCopyErrors((current) => ({ ...current, [key]: String(cause) }));
    } finally {
      setCopying(null);
    }
  }

  async function remove(row: McpLibraryRow) {
    const selectedScope = row.configPath
      ? row.scope
      : (removeScopes[row.name] ?? "local");
    if (
      !(await ask(`Remove ${row.name} from ${selectedScope} scope?`, {
        title: "Remove MCP server",
      }))
    )
      return;
    setBusy(`${row.provider}\u0000${row.name}`);
    setError("");
    try {
      await invoke("claude_mcp_remove", {
        cwd,
        name: row.name,
        scope: selectedScope,
        // Fork (L-272): the backend removes a MonoCode account's row from that account.
        configPath: row.configPath || null,
      });
      await refresh();
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBusy(null);
    }
  }

  async function applyPreset(preset: McpPreset) {
    const { turnOn, turnOff } = presetChanges(groups, preset);
    if (turnOn.length === 0 && turnOff.length === 0) {
      setNotice(`${preset.name} already matches this project.`);
      return;
    }
    if (
      !(await ask(
        `Switch on ${turnOn.length} and off ${turnOff.length} servers for ${projectName(cwd)}?`,
        { title: `Preset ${preset.name}` },
      ))
    )
      return;
    await Promise.all([
      ...turnOn.map((group) => setGroupEnabled(group, true)),
      ...turnOff.map((group) => setGroupEnabled(group, false)),
    ]);
  }

  async function savePreset() {
    const name = presetName.trim();
    if (!name) return;
    const next = [
      ...presets.filter((preset) => preset.name !== name),
      {
        name,
        servers: groups.filter((group) => group.enabledHere).map((group) => group.name),
      },
    ];
    try {
      await invoke("mcp_presets_set", { presets: { presets: next } });
      setPresets(next);
      setPresetName("");
      setSavingPreset(false);
      setNotice(`Saved preset ${name}.`);
    } catch (cause) {
      setError(String(cause));
    }
  }


  return (
    <div
      id="setting-mcp-servers"
      data-setting-id="mcp-servers"
      className="space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-sm font-semibold">MCP servers</h2>
            {projectPicker}
          </div>
          <p className="mt-1 text-xs text-content/55">
            One row per server. Badges show which providers have it. The switch
            turns it on for this project.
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
          <SecondaryButton onClick={() => setAddOpen(true)}>
            Paste JSON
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

      <div className="flex flex-wrap items-center gap-3">
        <SegmentedSwitch<McpFilter>
          ariaLabel="Filter MCP servers"
          value={filter}
          onChange={setFilter}
          options={[
            { id: "all", label: "All", count: counts.all },
            { id: "on", label: "On here", count: counts.on },
            { id: "signIn", label: "Needs sign-in", count: counts.signIn },
            { id: "off", label: "Off", count: counts.off },
          ]}
        />
        <label className="relative min-w-40 max-w-72 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-content/45" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label="Search MCP servers"
            placeholder="Search by name or provider"
            className="h-7.5 w-full rounded-md border border-content/10 bg-content/5 pl-8 pr-2 text-[13px] outline-none focus-visible:border-content/30"
          />
        </label>
        <div className="ml-auto flex items-center">
          {savingPreset ? (
            <form
              className="flex items-center gap-1.5"
              onSubmit={(event) => {
                event.preventDefault();
                void savePreset();
              }}
            >
              <input
                value={presetName}
                onChange={(event) => setPresetName(event.target.value)}
                aria-label="Preset name"
                placeholder="Preset name"
                maxLength={80}
                // The name is the only field; focusing it is the point of opening the form.
                autoFocus
                className="h-7 w-40 rounded-md border border-content/10 bg-content/5 px-2 text-[12px] outline-none focus-visible:border-content/30"
              />
              <button
                type="submit"
                disabled={!presetName.trim()}
                className="primary-action flex shrink-0 items-center rounded-md border border-transparent px-2.5 py-1 text-[12px] focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-default"
              >
                Save
              </button>
              <SecondaryButton
                onClick={() => {
                  setSavingPreset(false);
                  setPresetName("");
                }}
              >
                Cancel
              </SecondaryButton>
            </form>
          ) : (
            <SecondaryButton onClick={() => setSavingPreset(true)}>
              <Plus className="size-3.5" />
              Save current as preset
            </SecondaryButton>
          )}
        </div>
      </div>

      {presets.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2" aria-label="Presets" role="group">
          {presets.map((preset) => (
            <SecondaryButton
              key={preset.name}
              onClick={() => void applyPreset(preset)}
              title={preset.servers.join(", ")}
            >
              <Bookmark className="size-3.5" />
              {preset.name}
              <span className="opacity-55">{preset.servers.length}</span>
            </SecondaryButton>
          ))}
        </div>
      ) : null}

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

      <div className="flex items-stretch gap-4">
        <div
          aria-busy={refreshing || undefined}
          className={`min-w-0 flex-1 transition-opacity duration-200 ${refreshing ? "opacity-50" : ""}`}
        >
          {loading ? (
            <p className="text-sm text-content/55">Checking servers…</p>
          ) : groups.length === 0 ? (
            <p className="text-sm text-content/55">
              No MCP servers yet. Add one or paste its JSON.
            </p>
          ) : visible.length === 0 ? (
            <p className="text-sm text-content/55">
              No servers match this filter.
            </p>
          ) : (
            <div className="overflow-hidden rounded-xl border border-content/10 bg-content/3">
              {visible.map((group) => {
                const toggle = toggles[group.name];
                const toggleable = group.rows.some(isSwitchable);
                const on = group.enabledHere;
                const note = globalSwitchNote(group);
                const detail = [
                  group.transport || "MCP",
                  probes.has(group.name)
                    ? `${probes.get(group.name)?.tools.length ?? 0} tools`
                    : null,
                  group.contextChars !== undefined
                    ? formatContext(group.contextChars)
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <div
                    key={group.name}
                    data-mcp-enabled={toggleable ? String(on) : undefined}
                    data-mcp-name={group.name}
                    className={`flex flex-wrap items-center gap-3 border-b border-content/5 px-4 py-3 last:border-b-0 ${
                      selectedName === group.name && panelOpen ? "bg-content/5" : ""
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedName(group.name);
                        setPanelOpen(true);
                      }}
                      aria-label={`Open ${group.name}`}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div
                        className={`truncate text-[13px] font-medium ${
                          toggleable && !on ? "text-content/45" : "text-content"
                        }`}
                      >
                        {group.name}
                      </div>
                      <div className="mt-0.5 truncate text-[12px] text-content/45">
                        {detail}
                      </div>
                    </button>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {COPY_TARGETS.map((target) => {
                        const badge = group.badges[target];
                        const label = MCP_PROVIDER_LABELS[target];
                        const key = `${group.name}\u0000${target}`;
                        if (badge === "none") return null;
                        if (badge === "add") {
                          return (
                            <SecondaryButton
                              key={target}
                              disabled={copying !== null}
                              onClick={() => void copyTo(group, target)}
                              aria-label={`Copy ${group.name} to ${label}`}
                              title={`Copy to ${label}`}
                            >
                              {copying === key ? (
                                <Loader className="size-3.5 animate-spin" />
                              ) : (
                                <Plus className="size-3.5" />
                              )}
                              {label}
                            </SecondaryButton>
                          );
                        }
                        const global = GLOBAL_SWITCH_PROVIDERS.has(target);
                        return (
                          <span key={target} className="inline-flex items-center gap-1">
                          <span
                            title={
                              global
                                ? `${label}: on or off in every project`
                                : label
                            }
                            className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] ${
                              badge === "signIn"
                                ? "bg-amber-400/10 text-content/80"
                                : "bg-content/10 text-content/60"
                            }`}
                          >
                            {badge === "signIn" ? (
                              <CircleAlert className="size-3.5" />
                            ) : (
                              <Check className="size-3.5" />
                            )}
                            <ProviderIcon provider={target} />
                            {label}
                          </span>
                            {badge === "signIn" ? (
                              <SecondaryButton
                                disabled={busy !== null}
                                onClick={() => void login(target, group.name)}
                                aria-label={`Sign in to ${group.name} (${label})`}
                              >
                                Sign in
                              </SecondaryButton>
                            ) : null}
                          </span>
                        );
                      })}
                    </div>
                    {toggleable ? (
                      <div className="flex items-center gap-2" title={note}>
                        <span
                          aria-live="polite"
                          className={`w-12 text-right text-[11px] ${
                            on ? "text-content/70" : "text-content/45"
                          }`}
                        >
                          {toggle?.pending ? "Saving…" : on ? "On" : "Off"}
                        </span>
                        <Toggle
                          label={`${on ? "Disable" : "Enable"} ${group.name} for this project`}
                          on={on}
                          onChange={(enabled) => void setGroupEnabled(group, enabled)}
                        />
                      </div>
                    ) : (
                      <span className="max-w-44 text-[11px] text-content/45">
                        No switch for these providers.
                      </span>
                    )}
                    {toggleErrors[group.name] ? (
                      <div role="alert" className="basis-full text-[11px] text-red-400">
                        {toggleErrors[group.name]}
                      </div>
                    ) : null}
                    {COPY_TARGETS.map((target) =>
                      copyErrors[`${group.name}\u0000${target}`] ? (
                        <div
                          key={target}
                          role="alert"
                          className="basis-full text-[11px] text-red-400"
                        >
                          {copyErrors[`${group.name}\u0000${target}`]}
                        </div>
                      ) : null,
                    )}
                    {!group.rows.some((row) => row.configPath) &&
                    group.rows.some((row) => row.provider === "claude") ? (
                      <div className="flex basis-full items-center gap-2 text-xs text-content/55">
                        Scope
                        <SearchableSelect
                          variant="pill"
                          searchable={false}
                          label={`Scope to remove ${group.name} from`}
                          value={removeScopes[group.name] ?? "local"}
                          options={SCOPE_OPTIONS}
                          onChange={(value) =>
                            setRemoveScopes((current) => ({
                              ...current,
                              [group.name]: value as Scope,
                            }))
                          }
                        />
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <SlidePanel
          open={panelOpen && selected !== null}
          motion="slide"
          onGone={() => setSelectedName(null)}
        >
          {selected ? (
            <McpServerPanel
              key={selected.name}
              group={selected}
              cwd={cwd}
              cachedProbe={probes.get(selected.name) ?? null}
              onClose={() => setPanelOpen(false)}
              onProbed={(name, toolsChars) =>
                setProbes((current) => {
                  const previous = current.get(name);
                  return new Map(current).set(name, {
                    tools: previous?.tools ?? [],
                    millis: previous?.millis ?? 0,
                    toolsChars,
                  });
                })
              }
              onNeedsSignIn={(provider, name) =>
                setSignIn((current) => new Set(current).add(signInKey(provider, name)))
              }
              onRemove={(row) => void remove(row)}
              onError={setError}
            />
          ) : null}
        </SlidePanel>
      </div>

      <p className="text-xs text-content/55">
        On in this project: {footer.count}{" "}
        {footer.count === 1 ? "server" : "servers"}
        {footer.contextChars !== undefined
          ? ` · ${formatContext(footer.contextChars)} before your first message`
          : ""}
      </p>
      {addOpen ? (
        <AddServerModal
          cwd={cwd}
          initialProvider="claude"
          onClose={() => setAddOpen(false)}
          onAdded={refresh}
        />
      ) : null}
    </div>
  );
}
