import { noteClaudeMcpChanged } from "../../../integrations/harness/providers/claude/claude";
import { reloadCodexMcpServers } from "../../../integrations/harness/providers/codex/codex";
import { setOpenCodeMcpConnected } from "../../../integrations/harness/providers/opencode/opencode";

/**
 * Fork (L-517): after Settings → MCP writes an app's config, make open chats
 * use the change without a new session or an app restart. `enabled` is the
 * new switch state; `null` means the server was added or deleted.
 * Never throws: the file is already saved, and every app reads it at its next
 * start anyway.
 */
export async function applyMcpChange(
  provider: string,
  name: string,
  enabled: boolean | null,
): Promise<void> {
  try {
    if (provider === "claude") {
      noteClaudeMcpChanged();
    } else if (provider === "codex") {
      await reloadCodexMcpServers();
    } else if (provider === "opencode" && enabled !== null) {
      await setOpenCodeMcpConnected(name, enabled);
    } else if (provider === "opencode") {
      // A deleted server should stop now; an added one starts off.
      await setOpenCodeMcpConnected(name, false);
    }
  } catch {
    // Best effort: see above.
  }
}

/** The muted note under a provider row: when a change reaches open chats. */
export function mcpApplyNote(provider: string): string {
  if (provider === "antigravity-cli") return "Applies to new Antigravity chats";
  if (provider === "claude" || provider === "codex" || provider === "opencode")
    return "Open chats use it from their next message";
  return "";
}
