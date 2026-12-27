import type { ProviderRequest } from "../types.js";

/** Set by some users for other tools. Each would bill something other than the Claude plan. */
export const CLAUDE_BILLING_VARIABLES = [
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "ANTHROPIC_BASE_URL",
  "CLAUDE_CODE_USE_BEDROCK",
  "CLAUDE_CODE_USE_VERTEX",
  "CLAUDE_CODE_USE_FOUNDRY",
] as const;

/** The only `CLAUDE*` variables passed on: where the user's login is, and what Windows and company networks need. */
const KEPT_VARIABLES = new Set([
  "CLAUDE_CONFIG_DIR",
  "CLAUDE_CODE_OAUTH_TOKEN",
  "CLAUDE_CODE_GIT_BASH_PATH",
  "CLAUDE_CODE_CERT_STORE",
  "CLAUDE_CODE_CLIENT_CERT",
  "CLAUDE_CODE_CLIENT_KEY",
]);

/**
 * Environment for Claude Code. An allowlist, because a runner started from inside a Claude Code
 * session inherits dozens of variables that change how the new process signs in and behaves.
 * In plan mode every `ANTHROPIC_*` variable goes too, as those redirect requests or billing.
 */
export function claudeEnvironment(auth: "plan" | "api-key"): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(process.env).filter(([name]) => {
      const key = name.toUpperCase();
      if (key.startsWith("CLAUDE")) return KEPT_VARIABLES.has(key);
      return auth === "api-key" || !key.startsWith("ANTHROPIC_");
    }),
  );
}

/**
 * Arguments for one text-only answer: no tools, no MCP servers, no saved session,
 * and none of the user's hooks, settings or CLAUDE.md.
 * Based on MonoCode's `buildClaudeSpawnArgs` (see NOTICE).
 */
export function buildClaudeArgs(request: ProviderRequest, systemPromptFile: string): string[] {
  return [
    "--print",
    "--output-format", "stream-json",
    "--verbose",
    "--tools", "",
    "--strict-mcp-config",
    "--mcp-config", JSON.stringify({ mcpServers: {} }),
    "--setting-sources", "",
    "--settings", JSON.stringify({ disableAllHooks: true }),
    "--disable-slash-commands",
    "--no-session-persistence",
    "--system-prompt-file", systemPromptFile,
    ...(request.model === undefined ? [] : ["--model", request.model]),
    ...(request.schema === undefined ? [] : ["--json-schema", JSON.stringify(request.schema)]),
  ];
}
