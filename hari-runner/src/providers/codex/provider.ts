import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { ProviderConfig } from "../../config.js";
import { RunnerError } from "../../errors.js";
import { createWorkFolder, environmentWithout, findExecutable, presentVariables, runProcess } from "../process.js";
import { composePrompt } from "../prompt.js";
import type { LoginCommand, Provider, ProviderCheck, ProviderOutput, ProviderRequest } from "../types.js";
import { CodexOutputReader } from "./protocol.js";

const CHECK_TIMEOUT_MS = 20_000;
const API_KEY_VARIABLES = ["CODEX_API_KEY", "OPENAI_API_KEY"] as const;
const PLAN_BLOCKED_VARIABLES = [...API_KEY_VARIABLES, "CODEX_ACCESS_TOKEN", "OPENAI_BASE_URL"] as const;
const INSTALL_HELP = "Run `npm install` again in the hari-runner folder without `--omit=optional`, or install the Codex CLI yourself.";

/** Codex features that could touch the computer or the web, or use the plan for extra work. */
const DISABLED_FEATURES = [
  "apps",
  "browser_use",
  "code_mode_host",
  "computer_use",
  "goals",
  "hooks",
  "image_generation",
  "multi_agent",
  "plugins",
  "shell_tool",
  "sleep_tool",
  "tool_suggest",
  "unified_exec",
  "view_image",
] as const;

/**
 * Arguments for one text-only answer.
 *
 * This uses Codex's own `exec` mode and not its ACP adapter. The adapter asks a second model to
 * name every chat, and that request keeps shell access whatever the config says. `exec` can also
 * ignore the user's config and MCP servers, and it leaves nothing in the user's Codex history.
 * `test/codex-tools.test.ts` attacks the real Codex to check the lock.
 */
export function buildCodexArgs(model?: string): string[] {
  return [
    "exec",
    "--json",
    "--ephemeral",
    "--ignore-user-config",
    "--ignore-rules",
    "--skip-git-repo-check",
    "--sandbox", "read-only",
    "--no-subagents",
    "--web-search", "disabled",
    ...DISABLED_FEATURES.flatMap((feature) => ["--disable", feature]),
    "--config", 'approval_policy="never"',
    "--config", "project_doc_max_bytes=0",
    ...(model === undefined ? [] : ["--model", model]),
    // Read the prompt from stdin.
    "-",
  ];
}

type Command = { file: string; args: string[] };

/** Runs OpenAI's official Codex CLI, which is installed together with hari-runner. */
export class CodexProvider implements Provider {
  readonly id = "codex";
  readonly label = "Codex";
  private readonly config: ProviderConfig;
  private readonly apiKeyHome: string;

  /** `home` is the runner's own data folder. */
  constructor(config: ProviderConfig, home: string) {
    this.config = config;
    // Key mode gets its own Codex folder, so it can neither use nor replace the saved ChatGPT login.
    this.apiKeyHome = path.join(home, "codex-api-key");
  }

  async check(): Promise<ProviderCheck> {
    const base = { id: this.id, label: this.label, auth: this.config.auth };
    const codex = this.findCodex();
    if (codex === undefined) return { ...base, installed: false, login: "unknown", help: INSTALL_HELP, warnings: [] };
    const [version, login] = await Promise.all([this.query(codex, ["--version"]), this.query(codex, ["login", "status"])]);
    const number = /\d+\.\d+\.\d+/.exec(version.output)?.[0];
    const shared = { ...base, installed: true, ...(number === undefined ? {} : { version: number }) };

    if (this.config.auth === "api-key") {
      const hasKey = presentVariables(API_KEY_VARIABLES).length > 0;
      return {
        ...shared,
        login: hasKey ? "signed-in" : "signed-out",
        ...(hasKey ? {} : { help: "Set OPENAI_API_KEY, then restart the runner." }),
        warnings: [],
      };
    }
    const warnings: string[] = [];
    const ignored = presentVariables(PLAN_BLOCKED_VARIABLES);
    if (ignored.length > 0) warnings.push(`${ignored.join(", ")} is set on this computer. The runner ignores it and uses your ChatGPT plan.`);
    if (usesApiKey(login)) warnings.push("Codex is signed in with an API key, not a ChatGPT plan. Run `hari-runner login codex` to switch.");
    const signedIn = login.exitCode === 0;
    return {
      ...shared,
      login: login.exitCode === null ? "unknown" : signedIn ? "signed-in" : "signed-out",
      ...(signedIn ? {} : { help: "Run `hari-runner login codex`." }),
      warnings,
    };
  }

  async generate(request: ProviderRequest, signal: AbortSignal): Promise<ProviderOutput> {
    const codex = this.findCodex();
    if (codex === undefined) throw new RunnerError("not_installed", `Codex was not found. ${INSTALL_HELP}`, { provider: this.id });
    if (this.config.auth === "plan") await this.assertPlanLogin(codex);
    signal.throwIfAborted();

    const model = request.model ?? this.config.model;
    const folder = createWorkFolder();
    const stop = new AbortController();
    const reader = new CodexOutputReader();
    try {
      const outcome = await runProcess({
        file: codex.file,
        args: [...codex.args, ...buildCodexArgs(model)],
        env: this.environment(),
        cwd: folder.dir,
        stdin: composePrompt(request),
        signal: AbortSignal.any([signal, stop.signal]),
        onLine: (line) => {
          const problem = reader.read(line);
          if (problem) stop.abort(problem);
        },
      });
      const output = reader.finish(outcome.exitCode, outcome.stderr);
      return model === undefined ? output : { ...output, model };
    } finally {
      folder.remove();
    }
  }

  loginCommand(): LoginCommand | undefined {
    const codex = this.findCodex();
    if (codex === undefined) return undefined;
    return { file: codex.file, args: [...codex.args, "login"], env: environmentWithout(PLAN_BLOCKED_VARIABLES) };
  }

  /** A saved API-key login would be billed per use, so stop before sending anything. */
  private async assertPlanLogin(codex: Command): Promise<void> {
    const status = await this.query(codex, ["login", "status"]);
    if (status.exitCode === 1) throw new RunnerError("login_required", "Codex is not signed in.", { provider: this.id });
    if (usesApiKey(status)) {
      throw new RunnerError(
        "billing_mismatch",
        "Codex would bill an API key instead of your ChatGPT plan, so the job was stopped. Run `hari-runner login codex`.",
        { provider: this.id },
      );
    }
  }

  private environment(): NodeJS.ProcessEnv {
    if (this.config.auth === "plan") return environmentWithout(PLAN_BLOCKED_VARIABLES);
    // Codex refuses to start when CODEX_HOME points to a missing folder.
    mkdirSync(this.apiKeyHome, { recursive: true, mode: 0o700 });
    const key = process.env["CODEX_API_KEY"] ?? process.env["OPENAI_API_KEY"];
    return { ...process.env, CODEX_HOME: this.apiKeyHome, ...(key === undefined ? {} : { CODEX_API_KEY: key }) };
  }

  /** The path from the config, then the version installed with hari-runner, then the user's own. */
  private findCodex(): Command | undefined {
    if (this.config.path === undefined) {
      try {
        const packageFile = createRequire(import.meta.url).resolve("@openai/codex/package.json");
        return { file: process.execPath, args: [path.join(path.dirname(packageFile), "bin", "codex.js")] };
      } catch {
        // Installed with `--omit=optional`. Fall through to the user's own copy.
      }
    }
    const file = findExecutable(["codex"], this.config.path);
    return file === undefined ? undefined : { file, args: [] };
  }

  private async query(codex: Command, args: string[]): Promise<{ output: string; exitCode: number | null }> {
    const folder = createWorkFolder();
    try {
      const outcome = await runProcess({
        file: codex.file,
        args: [...codex.args, ...args],
        env: this.environment(),
        cwd: folder.dir,
        signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
      });
      return { output: `${outcome.stdout}\n${outcome.stderr}`, exitCode: outcome.exitCode };
    } catch {
      return { output: "", exitCode: null };
    } finally {
      folder.remove();
    }
  }
}

function usesApiKey(status: { output: string; exitCode: number | null }): boolean {
  return status.exitCode === 0 && /api key/i.test(status.output);
}
