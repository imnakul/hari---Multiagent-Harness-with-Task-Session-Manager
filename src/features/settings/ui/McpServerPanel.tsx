import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { openPathWithDefaultApp } from "../../../platform/tauri/fs";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { SegmentedSwitch } from "../../../shared/ui/SegmentedSwitch";
import { Eye, X } from "../../../shared/ui/icons";
import { MCP_PROVIDER_LABELS } from "../model/mcp";
import {
  copySource,
  formatContext,
  type McpLibraryRow,
  type McpServerGroup,
} from "../model/mcpLibrary";

export type McpProbeResult = {
  tools: { name: string; description: string }[];
  toolsChars: number;
  millis: number;
};

/** Narrows what `mcp_probe` and `mcp_probe_cached` return. */
export function parseProbe(value: unknown): McpProbeResult | null {
  if (!value || typeof value !== "object") return null;
  const { tools, toolsChars, millis } = value as Record<string, unknown>;
  if (!Array.isArray(tools) || typeof toolsChars !== "number") return null;
  return {
    tools: tools.flatMap((tool: unknown) => {
      if (!tool || typeof tool !== "object") return [];
      const { name, description } = tool as Record<string, unknown>;
      return typeof name === "string"
        ? [{ name, description: typeof description === "string" ? description : "" }]
        : [];
    }),
    toolsChars,
    millis: typeof millis === "number" ? millis : 0,
  };
}

type Tab = "tools" | "config" | "health";
type ProbeState =
  | { kind: "idle" }
  | { kind: "probing" }
  | { kind: "ok"; result: McpProbeResult; cached: boolean }
  | { kind: "failed"; message: string };

const REVEAL_MS = 10_000;

function rowLabel(row: McpLibraryRow): string {
  return `${MCP_PROVIDER_LABELS[row.provider]} · ${row.scope}`;
}

/**
 * Side panel for one server: its tools, its config (secrets masked, shown for
 * 10 s on request) and a connection test. Opening Tools starts the server once
 * unless a saved result exists.
 */
export function McpServerPanel({
  group,
  cwd,
  cachedProbe,
  onClose,
  onProbed,
  onNeedsSignIn,
  onRemove,
  onError,
}: {
  group: McpServerGroup;
  cwd: string;
  cachedProbe: McpProbeResult | null;
  onClose: () => void;
  onProbed: (name: string, toolsChars: number) => void;
  onNeedsSignIn: (provider: McpLibraryRow["provider"], name: string) => void;
  onRemove: (row: McpLibraryRow) => void;
  onError: (message: string) => void;
}) {
  const [tab, setTab] = useState<Tab>("tools");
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
      onProbed(group.name, result.toolsChars);
    } catch (cause) {
      if (run !== probeRun.current) return;
      const message = String(cause).replace(/^Error: /, "");
      if (/needs sign in/i.test(message)) onNeedsSignIn(source.provider, group.name);
      setProbe({ kind: "failed", message });
    }
  }, [cwd, group.name, onNeedsSignIn, onProbed, source]);

  // Opening Tools with nothing saved starts the server once.
  useEffect(() => {
    if (tab === "tools" && probe.kind === "idle") void runProbe();
  }, [tab, probe.kind, runProbe]);

  // Closing the panel stops a probe that is still running.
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

  return (
    <aside
      aria-label={`${group.name} details`}
      className="flex h-full min-h-0 w-[380px] max-w-full flex-col overflow-hidden rounded-xl border border-content/10 bg-content/4 backdrop-blur-xl"
    >
      <div className="flex items-center gap-2 border-b border-content/8 px-3 py-2.5">
        <h3 className="min-w-0 flex-1 truncate text-[13px] font-semibold">
          {group.name}
        </h3>
        <button
          type="button"
          aria-label="Close details"
          onClick={onClose}
          className="grid size-7 place-items-center rounded-md text-content/55 transition-colors hover:bg-content/8 hover:text-content active:scale-96"
        >
          <X className="size-3.5" />
        </button>
      </div>
      <div className="border-b border-content/8 px-3 py-2">
        <SegmentedSwitch
          ariaLabel="Server details"
          value={tab}
          onChange={setTab}
          options={[
            { id: "tools", label: "Tools" },
            { id: "config", label: "Config" },
            { id: "health", label: "Health" },
          ]}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {tab === "tools" ? <ToolsTab probe={probe} onRetry={() => void runProbe()} /> : null}
        {tab === "config" ? (
          <ConfigTab group={group} cwd={cwd} onRemove={onRemove} onError={onError} />
        ) : null}
        {tab === "health" ? (
          <HealthTab
            group={group}
            probe={probe}
            onTest={() => void runProbe()}
          />
        ) : null}
      </div>
    </aside>
  );
}

function ToolsTab({
  probe,
  onRetry,
}: {
  probe: ProbeState;
  onRetry: () => void;
}) {
  if (probe.kind === "idle" || probe.kind === "probing") {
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
      <div role="alert" className="space-y-2 text-xs">
        <p className="text-red-400">Couldn't connect: {probe.message}</p>
        <SecondaryButton onClick={onRetry}>Retry</SecondaryButton>
      </div>
    );
  }
  const { result } = probe;
  return (
    <div className="space-y-2">
      <p className="text-[11px] text-content/50">
        {result.tools.length} tools · {formatContext(result.toolsChars)}
        {probe.cached ? " · saved result" : ""}
      </p>
      {result.tools.length === 0 ? (
        <p className="text-xs text-content/55">This server lists no tools.</p>
      ) : (
        <ul role="list" className="space-y-1">
          {result.tools.map((tool) => (
            <li
              key={tool.name}
              className="rounded-md bg-content/4 px-2.5 py-1.5"
            >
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
      {probe.cached ? (
        <SecondaryButton onClick={onRetry}>Refresh tools</SecondaryButton>
      ) : null}
    </div>
  );
}

function ConfigTab({
  group,
  cwd,
  onRemove,
  onError,
}: {
  group: McpServerGroup;
  cwd: string;
  onRemove: (row: McpLibraryRow) => void;
  onError: (message: string) => void;
}) {
  const rows = group.rows.filter((row) => row.configPath.length > 0);
  const [index, setIndex] = useState(0);
  const row = rows[Math.min(index, rows.length - 1)];
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [revealed, setRevealed] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  // Only the newest request may set the text: a slow "show" reply must never
  // land after "hide" and leave secrets on screen (I4).
  const request = useRef(0);

  const load = useCallback(
    async (reveal: boolean) => {
      if (!row) return;
      const id = ++request.current;
      try {
        const value = await invoke<string>("mcp_server_config", {
          cwd,
          provider: row.provider,
          configPath: row.configPath,
          name: row.name,
          reveal,
        });
        if (id !== request.current) return;
        setText(typeof value === "string" ? value : "");
        setError("");
      } catch (cause) {
        if (id !== request.current) return;
        setText(null);
        setError(String(cause));
      }
    },
    [cwd, row],
  );

  function hide(): void {
    window.clearTimeout(timer.current);
    setRevealed(false);
    // Drop the revealed text at once; the masked copy replaces it.
    setText(null);
    void load(false);
  }

  useEffect(() => {
    hide();
    return () => {
      window.clearTimeout(timer.current);
      request.current += 1;
    };
    // hide() only uses load and stable setters.
  }, [load]);

  function toggleReveal(): void {
    if (revealed) {
      hide();
      return;
    }
    window.clearTimeout(timer.current);
    setRevealed(true);
    void load(true);
    timer.current = window.setTimeout(hide, REVEAL_MS);
  }

  if (!row) {
    return (
      <p className="text-xs text-content/55">
        This server comes from the provider's own CLI; it has no config file here.
      </p>
    );
  }
  return (
    <div className="space-y-3">
      {rows.length > 1 ? (
        <SegmentedSwitch<string>
          ariaLabel="Config file"
          value={String(Math.min(index, rows.length - 1))}
          onChange={(value) => setIndex(Number(value))}
          options={rows.map((candidate, position) => ({
            id: String(position),
            label: rowLabel(candidate),
          }))}
        />
      ) : null}
      <div className="truncate text-[11px] text-content/40" title={row.configPath}>
        {row.configPath}
      </div>
      {error ? (
        <p role="alert" className="text-xs text-red-400">
          {error}
        </p>
      ) : (
        <div className="relative">
          <pre
            aria-label={`${row.name} config`}
            className="max-h-72 overflow-auto rounded-md bg-content/5 p-2.5 pr-9 font-mono text-[11px] leading-relaxed text-content/80"
          >
            {text ?? "Loading…"}
          </pre>
          <button
            type="button"
            aria-label={revealed ? "Hide secrets" : "Show secrets for 10 seconds"}
            aria-pressed={revealed}
            onClick={toggleReveal}
            className={`absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-md transition-colors hover:bg-content/10 active:scale-96 ${revealed ? "text-content" : "text-content/50"}`}
          >
            <Eye className="size-3.5" />
          </button>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <SecondaryButton
          onClick={() =>
            void openPathWithDefaultApp(row.configPath).catch((cause) =>
              onError(String(cause)),
            )
          }
        >
          Open config file
        </SecondaryButton>
        {row.provider === "claude" ? (
          <SecondaryButton danger onClick={() => onRemove(row)}>
            Remove
          </SecondaryButton>
        ) : null}
      </div>
    </div>
  );
}

function HealthTab({
  group,
  probe,
  onTest,
}: {
  group: McpServerGroup;
  probe: ProbeState;
  onTest: () => void;
}) {
  const claudeRows = group.rows.filter((row) => row.provider === "claude");
  return (
    <div className="space-y-3 text-xs">
      <SecondaryButton disabled={probe.kind === "probing"} onClick={onTest}>
        {probe.kind === "probing" ? "Testing…" : "Test connection"}
      </SecondaryButton>
      <div role="status" aria-live="polite">
        {probe.kind === "ok" ? (
          <p className="text-content/80">
            {probe.cached ? "Last result: " : ""}Connected in {probe.result.millis} ms
          </p>
        ) : null}
        {probe.kind === "failed" ? (
          <p className="text-red-400">{probe.message}</p>
        ) : null}
      </div>
      {claudeRows.length > 0 ? (
        <dl className="space-y-1">
          {claudeRows.map((row) => (
            <div key={`${row.scope}${row.configPath}`} className="flex gap-2">
              <dt className="text-content/45">Claude Code · {row.scope}</dt>
              <dd className="text-content/80">{row.status ?? "Configured"}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}
