import type { RunnerConfig } from "../config.js";
import { AntigravityProvider } from "./antigravity.js";
import { ClaudeProvider } from "./claude/provider.js";
import { CodexProvider } from "./codex/provider.js";
import type { Provider } from "./types.js";

/** acpx logs an agent in with any `ACPX_AUTH_*` key it finds, even when the plan should be used. */
function removeInheritedKeyGrants(): void {
  for (const name of Object.keys(process.env)) {
    if (name.toUpperCase().startsWith("ACPX_AUTH_")) Reflect.deleteProperty(process.env, name);
  }
}

/** The built-in providers that are switched on in the config. */
export function createProviders(config: RunnerConfig, home: string): Provider[] {
  removeInheritedKeyGrants();
  const { claude, codex, antigravity } = config.providers;
  return [
    ...(claude.enabled ? [new ClaudeProvider(claude)] : []),
    ...(codex.enabled ? [new CodexProvider(codex, home)] : []),
    ...(antigravity.enabled ? [new AntigravityProvider(antigravity, home)] : []),
  ];
}
