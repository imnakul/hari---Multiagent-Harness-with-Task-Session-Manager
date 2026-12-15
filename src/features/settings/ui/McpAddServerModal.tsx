import { invoke } from "@tauri-apps/api/core";
import { useState, type FormEvent } from "react";
import { HarnessIcon } from "../../sessions/ui/HarnessIcon";
import { Modal } from "../../../shared/ui/Modal";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { MCP_PROVIDER_LABELS, type McpConnection } from "../model/mcp";

export type Provider = McpConnection["provider"];

export function ProviderIcon({ provider }: { provider: Provider }) {
  return (
    <HarnessIcon
      harness={provider === "claude_desktop" ? "claude" : provider}
      className="size-3.5 shrink-0"
    />
  );
}

/** One app's result from `mcp_add_everywhere`. */
export type McpAddResult = { provider: Provider; error: string | null };

function parseResults(value: unknown): McpAddResult[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: unknown) => {
    if (!entry || typeof entry !== "object") return [];
    const { provider, error } = entry as Record<string, unknown>;
    if (typeof provider !== "string" || !(provider in MCP_PROVIDER_LABELS)) return [];
    return [
      {
        provider: provider as Provider,
        error: typeof error === "string" && error ? error : null,
      },
    ];
  });
}

/** "Added to Claude Code, Codex · Antigravity: <reason>". */
export function describeAddResults(results: readonly McpAddResult[]): string {
  const added = results
    .filter((result) => result.error === null)
    .map((result) => MCP_PROVIDER_LABELS[result.provider]);
  const failed = results
    .filter((result) => result.error !== null)
    .map((result) => `${MCP_PROVIDER_LABELS[result.provider]}: ${result.error}`);
  return [added.length > 0 ? `Added to ${added.join(", ")}` : "", ...failed]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Fork (L-517): adds one server to every app MonoCode manages, switched off
 * in each. The page's switches turn it on where it's wanted.
 */
export function AddServerModal({
  cwd,
  onClose,
  onAdded,
}: {
  cwd: string;
  onClose: () => void;
  onAdded: (name: string, results: McpAddResult[]) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [config, setConfig] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const parsed: unknown = JSON.parse(config);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Configuration must be a JSON object");
      }
      setBusy(true);
      setError("");
      const results = parseResults(
        await invoke("mcp_add_everywhere", { cwd, name: name.trim(), config }),
      );
      if (results.length > 0 && results.every((result) => result.error !== null)) {
        throw new Error(describeAddResults(results));
      }
      const added = name.trim() || mcpServersName(parsed) || "server";
      await onAdded(added, results);
      onClose();
    } catch (cause) {
      setError(String(cause).replace(/^Error: /, ""));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Add MCP server"
      description="Adds it to Claude Code, Codex, OpenCode and Antigravity, switched off in each."
      onClose={onClose}
      fitViewport
      glass="composer"
    >
      <form onSubmit={(event) => void add(event)} className="space-y-4 p-4">
        <label className="block text-xs text-content/65">
          Name{" "}
          <span className="text-content/40">
            (optional for an mcpServers block)
          </span>
          <input
            value={name}
            pattern="[A-Za-z0-9_-]*"
            onChange={(event) => setName(event.target.value)}
            className="mt-1 block w-full rounded-md border border-stroke bg-content/4 px-2 py-1.5 text-sm text-content"
            placeholder="my-server"
          />
        </label>
        <label className="block text-xs text-content/65">
          JSON configuration
          <textarea
            required
            value={config}
            onChange={(event) => setConfig(event.target.value)}
            rows={7}
            spellCheck={false}
            className="mt-1 block w-full rounded-md border border-stroke bg-content/4 px-2 py-1.5 font-mono text-xs text-content"
            placeholder={
              '{"mcpServers":{"my-server":{"command":"npx","args":["-y","example-mcp"]}}}'
            }
          />
        </label>
        <p className="text-xs text-content/45">
          Paste one entry from an mcpServers block, or a single server object
          with a name above.
        </p>
        {error ? (
          <p
            role="alert"
            className="rounded-md border border-red-500/30 bg-red-500/10 p-2 text-xs text-red-400"
          >
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <SecondaryButton onClick={onClose}>Cancel</SecondaryButton>
          <button
            type="submit"
            disabled={busy}
            className="primary-action flex shrink-0 items-center rounded-md border border-transparent px-2.5 py-1 text-[12px] focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-default"
          >
            {busy ? "Adding…" : "Add server"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** The single name in an `{"mcpServers": {...}}` block, for the result line. */
function mcpServersName(parsed: object): string | null {
  const block = (parsed as { mcpServers?: unknown }).mcpServers;
  if (!block || typeof block !== "object") return null;
  const names = Object.keys(block);
  return names.length === 1 ? names[0] : null;
}
