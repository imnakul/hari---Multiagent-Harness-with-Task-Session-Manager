import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useRef, useState, type ReactElement } from "react";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { CircleAlert, Loader, Pencil, Plus, Trash2 } from "../../../shared/ui/icons";
import { SettingsToggle as Toggle } from "./SettingsToggle";
import { ProviderIcon } from "./McpAddServerModal";
import { MCP_PROVIDER_LABELS, type McpConnection } from "../model/mcp";
import { mcpApplyNote } from "../model/mcpApply";
import {
  COPY_TARGETS,
  cannotTake,
  copySource,
  formatContext,
  isReadOnly,
  projectFolder,
  providerRows,
  type CopyTarget,
  type McpLibraryRow,
  type McpServerGroup,
} from "../model/mcpLibrary";
import { parseProbe, type McpProbeResult } from "../model/mcpProbe";

type Provider = McpConnection["provider"];

export type ProbeState =
  | { kind: "idle" }
  | { kind: "probing" }
  | { kind: "ok"; result: McpProbeResult; cached: boolean }
  | { kind: "failed"; message: string };

/** Identifies one config row: an app, its scope and its file. */
export function mcpRowKey(row: McpLibraryRow): string {
  return `${row.provider}\u0000${row.scope}\u0000${row.configPath}`;
}

const OTHER_APPS: readonly Provider[] = ["cursor", "claude_desktop"];

/**
 * Fork (L-517): right side of Settings → MCP. One row per app with a global
 * switch, Edit, Delete, Connect and Sign in; project files are read-only.
 */
export function McpServerDetail({
  group,
  cwd,
  cachedProbe,
  shownOn,
  pending,
  errors,
  busy,
  onToggle,
  onEdit,
  onDelete,
  onConnect,
  onSync,
  onSignIn,
  onProbed,
  onNeedsSignIn,
}: {
  group: McpServerGroup;
  cwd: string;
  cachedProbe: McpProbeResult | null;
  /** The switch state to show per row key while a change is saving. */
  shownOn: (row: McpLibraryRow) => boolean;
  pending: ReadonlySet<string>;
  errors: Readonly<Record<string, string>>;
  busy: string | null;
  onToggle: (row: McpLibraryRow, enabled: boolean) => void;
  onEdit: (row: McpLibraryRow) => void;
  onDelete: (row: McpLibraryRow) => void;
  onConnect: (target: CopyTarget) => void;
  onSync: (provider: Provider) => void;
  onSignIn: (provider: Provider) => void;
  onProbed: (name: string, probe: McpProbeResult) => void;
  onNeedsSignIn: (provider: Provider, name: string) => void;
}) {
  const source = copySource(group);
  const [probe, setProbe] = useState<ProbeState>(
    cachedProbe ? { kind: "ok", result: cachedProbe, cached: true } : { kind: "idle" },
  );
  const probeRun = useRef(0);

  const runProbe = useCallback(async () => {
    if (!source) {
      setProbe({ kind: "failed", message: "This server has no config file to start it from." });
      return;
    }
    const run = ++probeRun.current;
    setProbe({ kind: "probing" });
    try {
      const result = parseProbe(
        await invoke("mcp_probe", {
          cwd,
          provider: source.provider,
          configPath: source.configPath,
          name: group.name,
        }),
      );
      if (run !== probeRun.current) return;
      if (!result) throw new Error("The probe returned nothing readable");
      setProbe({ kind: "ok", result, cached: false });
      onProbed(group.name, result);
    } catch (cause) {
      if (run !== probeRun.current) return;
      const message = String(cause).replace(/^Error: /, "");
      if (/needs sign in/i.test(message)) onNeedsSignIn(source.provider, group.name);
      setProbe({ kind: "failed", message });
    }
  }, [cwd, group.name, onNeedsSignIn, onProbed, source]);

  // Leaving this server stops a probe that is still running.
  const sourceRef = useRef(source);
  sourceRef.current = source;
  useEffect(() => {
    const run = probeRun;
    const name = group.name;
    return () => {
      run.current += 1;
      const target = sourceRef.current;
      if (!target) return;
      void Promise.resolve(
        invoke("mcp_probe_cancel", {
          provider: target.provider,
          configPath: target.configPath,
          name,
        }),
      ).catch(() => undefined);
    };
  }, [group.name]);

  function toggle(row: McpLibraryRow, enabled: boolean): void {
    onToggle(row, enabled);
    // Switching on with nothing saved checks the server once.
    if (enabled && probe.kind === "idle") void runProbe();
  }

  const detail = [
    group.transport || "MCP",
    probe.kind === "ok" ? `${probe.result.tools.length} tools` : null,
    group.contextChars !== undefined ? formatContext(group.contextChars) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const others = OTHER_APPS.flatMap((provider) => providerRows(group, provider));
  // Fork (L-545): the header switch covers every app copy that can be switched.
  const switchable = [
    ...COPY_TARGETS.flatMap((target) => providerRows(group, target)),
    ...others,
  ].filter((row) => !isReadOnly(row));
  const allOn = switchable.length > 0 && switchable.every(shownOn);
  const switching = switchable.some((row) => pending.has(mcpRowKey(row)));

  function toggleAll(enabled: boolean): void {
    for (const row of switchable) if (shownOn(row) !== enabled) toggle(row, enabled);
  }

  function statusLine(row: McpLibraryRow, on: boolean): ReactElement {
    if (!on) return <span className="text-content/45">Off</span>;
    if (group.badges[row.provider as CopyTarget] === "signIn") {
      return (
        <span className="inline-flex items-center gap-2 text-amber-300/90">
          Needs sign-in
          <SecondaryButton
            disabled={busy !== null}
            onClick={() => onSignIn(row.provider)}
            aria-label={`Sign in to ${group.name} (${MCP_PROVIDER_LABELS[row.provider]})`}
          >
            Sign in
          </SecondaryButton>
        </span>
      );
    }
    if (probe.kind === "probing") return <span className="text-content/55">Checking…</span>;
    if (probe.kind === "ok")
      return (
        <span className="text-content/70">Ready · {probe.result.tools.length} tools</span>
      );
    if (probe.kind === "failed") return <span className="text-red-400">{probe.message}</span>;
    return <span className="text-content/70">On</span>;
  }

  function presentRow(row: McpLibraryRow): ReactElement {
    const label = MCP_PROVIDER_LABELS[row.provider];
    const key = mcpRowKey(row);
    const account = /provider-accounts/i.test(row.configPath);
    if (isReadOnly(row)) {
      return (
        <div
          key={key}
          data-mcp-row={key}
          className="flex flex-wrap items-center gap-3 border-b border-content/5 px-4 py-3 last:border-b-0"
        >
          <ProviderIcon provider={row.provider} />
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-medium text-content">
              {label}
              <span className="ml-2 text-[12px] font-normal text-content/45">
                {row.configPath
                  ? `From ${projectFolder(row.configPath)}`
                  : "From the app's own list"}
              </span>
            </div>
            <div className="mt-0.5 text-[12px] text-content/45">
              Read-only{row.status && row.status !== "Configured" ? ` · ${row.status}` : ""}
            </div>
          </div>
          {row.configPath ? (
            <SecondaryButton onClick={() => onEdit(row)} title={row.configPath}>
              Open file
            </SecondaryButton>
          ) : null}
        </div>
      );
    }
    const on = shownOn(row);
    const saving = pending.has(key);
    const note = mcpApplyNote(row.provider);
    return (
      <div
        key={key}
        data-mcp-row={key}
        data-mcp-enabled={String(on)}
        className="flex flex-wrap items-center gap-3 border-b border-content/5 px-4 py-3 last:border-b-0"
      >
        <ProviderIcon provider={row.provider} />
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-content" title={row.configPath}>
            {label}
            {account ? (
              <span className="ml-2 text-[12px] font-normal text-content/45">
                MonoCode account
              </span>
            ) : row.scope === "local" ? (
              <span className="ml-2 text-[12px] font-normal text-content/45">Local</span>
            ) : null}
          </div>
          <div aria-live="polite" className="mt-0.5 text-[12px]">
            {saving ? <span className="text-content/55">Saving…</span> : statusLine(row, on)}
          </div>
          {note ? <div className="mt-0.5 text-[11px] text-content/40">{note}</div> : null}
          {row.accountsDiffer ? (
            <div className="mt-1 flex items-center gap-2 text-[12px] text-amber-300/90">
              <CircleAlert className="size-3.5" />
              Accounts differ
              <SecondaryButton
                disabled={busy !== null}
                onClick={() => onSync(row.provider)}
                aria-label={`Match ${label} accounts for ${group.name}`}
              >
                Match accounts
              </SecondaryButton>
            </div>
          ) : null}
        </div>
        <Toggle
          label={`${on ? "Turn off" : "Turn on"} ${group.name} in ${label}`}
          on={on}
          onChange={(enabled) => toggle(row, enabled)}
        />
        <SecondaryButton
          aria-label={`Edit ${group.name} in ${label}`}
          title={`Edit · ${row.configPath}`}
          onClick={() => onEdit(row)}
        >
          <Pencil className="size-3.5" />
        </SecondaryButton>
        <SecondaryButton
          danger
          disabled={busy !== null}
          aria-label={`Delete ${group.name} from ${label}`}
          title={`Delete from ${label}`}
          onClick={() => onDelete(row)}
        >
          <Trash2 className="size-3.5" />
        </SecondaryButton>
        {errors[key] ? (
          <div role="alert" className="basis-full text-[11px] text-red-400">
            {errors[key]}
          </div>
        ) : null}
      </div>
    );
  }

  function missingRow(target: CopyTarget): ReactElement {
    const label = MCP_PROVIDER_LABELS[target];
    const reason = !source
      ? "No config file to copy from"
      : cannotTake(target, group.transport);
    const copyingKey = `copy\u0000${group.name}\u0000${target}`;
    return (
      <div
        key={target}
        data-mcp-missing={target}
        className="flex flex-wrap items-center gap-3 border-b border-content/5 px-4 py-3 last:border-b-0"
      >
        <span className="opacity-45">
          <ProviderIcon provider={target} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-content/60">{label}</div>
          <div className="mt-0.5 text-[12px] text-content/45">{reason ?? "Not added"}</div>
        </div>
        <SecondaryButton
          disabled={reason !== null || busy !== null}
          title={reason ?? `Copy to ${label}, switched off`}
          aria-label={`Connect ${group.name} to ${label}`}
          onClick={() => onConnect(target)}
        >
          {busy === copyingKey ? (
            <Loader className="size-3.5 animate-spin" />
          ) : (
            <Plus className="size-3.5" />
          )}
          Connect
        </SecondaryButton>
        {errors[copyingKey] ? (
          <div role="alert" className="basis-full text-[11px] text-red-400">
            {errors[copyingKey]}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <section
      aria-label={`${group.name} details`}
      className="min-w-0 flex-1 space-y-4"
    >
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[15px] font-semibold">{group.name}</h3>
          <div className="mt-0.5 truncate text-[12px] text-content/45">{detail}</div>
        </div>
        <SecondaryButton
          disabled={probe.kind === "probing"}
          title={
            source
              ? `Start the server from ${MCP_PROVIDER_LABELS[source.provider]}'s config and list its tools`
              : undefined
          }
          onClick={() => void runProbe()}
        >
          {probe.kind === "probing" ? "Testing…" : "Test"}
        </SecondaryButton>
        {switchable.length > 0 ? (
          <div className="flex items-center gap-2" data-mcp-all={String(allOn)}>
            <span aria-live="polite" className="grid size-3.5 place-items-center">
              {switching ? (
                <Loader aria-label="Saving" className="size-3.5 animate-spin text-content/55" />
              ) : null}
            </span>
            <Toggle
              label={`${allOn ? "Turn off" : "Turn on"} ${group.name} in every app`}
              on={allOn}
              disabled={switching}
              onChange={toggleAll}
            />
          </div>
        ) : null}
      </div>
      <div className="overflow-hidden rounded-xl border border-content/10 bg-content/3">
        {COPY_TARGETS.flatMap((target) => {
          const rows = providerRows(group, target);
          return rows.length === 0 ? [missingRow(target)] : rows.map(presentRow);
        })}
        {others.map(presentRow)}
      </div>
      <ToolsList probe={probe} />
    </section>
  );
}

function ToolsList({ probe }: { probe: ProbeState }) {
  if (probe.kind === "idle") {
    return (
      <p className="text-xs text-content/45">Test the server to list its tools.</p>
    );
  }
  if (probe.kind === "probing") {
    return (
      <div role="status" aria-busy="true" className="space-y-2">
        <p className="text-xs text-content/55">Connecting…</p>
        {[0, 1, 2].map((index) => (
          <div key={index} className="h-9 animate-pulse rounded-md bg-content/6" />
        ))}
      </div>
    );
  }
  if (probe.kind === "failed") {
    return (
      <p role="alert" className="text-xs text-red-400">
        Couldn't connect: {probe.message}
      </p>
    );
  }
  const { result } = probe;
  return (
    <div className="space-y-2">
      <p className="text-[11px] text-content/50">
        {result.tools.length} tools · {formatContext(result.toolsChars)}
        {probe.cached ? " · saved result" : ` · connected in ${result.millis} ms`}
      </p>
      {result.tools.length === 0 ? (
        <p className="text-xs text-content/55">This server lists no tools.</p>
      ) : (
        <ul role="list" className="space-y-1">
          {result.tools.map((tool) => (
            <li key={tool.name} className="rounded-md bg-content/4 px-2.5 py-1.5">
              <div className="font-mono text-[12px] text-content">{tool.name}</div>
              {tool.description ? (
                <div className="mt-0.5 line-clamp-3 text-[11px] text-content/55">
                  {tool.description}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
