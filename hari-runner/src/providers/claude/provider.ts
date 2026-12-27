import { writeFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { ProviderConfig } from "../../config.js";
import { RunnerError } from "../../errors.js";
import { createWorkFolder, findExecutable, presentVariables, runProcess } from "../process.js";
import { describeSchema } from "../prompt.js";
import type { LoginCommand, Provider, ProviderCheck, ProviderOutput, ProviderRequest } from "../types.js";
import { buildClaudeArgs, CLAUDE_BILLING_VARIABLES, claudeEnvironment } from "./args.js";
import { ClaudeOutputReader } from "./protocol.js";

const CHECK_TIMEOUT_MS = 20_000;
const DEFAULT_SYSTEM_PROMPT = "You are a writing assistant. Reply with only the requested text.";
const INSTALL_HELP = "Install Claude Code from https://claude.com/product/claude-code, then run `hari-runner login claude`.";

/** Only these two fields are kept. The command may also print account details, which are dropped here. */
const authStatusSchema = z.object({ loggedIn: z.boolean(), authMethod: z.string().optional() });

/** Runs the user's own installed Claude Code. */
export class ClaudeProvider implements Provider {
  readonly id = "claude";
  readonly label = "Claude";
  private readonly config: ProviderConfig;

  constructor(config: ProviderConfig) {
    this.config = config;
  }

  async check(): Promise<ProviderCheck> {
    const base = { id: this.id, label: this.label, auth: this.config.auth };
    const file = this.findBinary();
    if (file === undefined) {
      return { ...base, installed: false, login: "unknown", help: INSTALL_HELP, warnings: [] };
    }
    const [version, status] = await Promise.all([this.query(file, ["--version"]), this.query(file, ["auth", "status"])]);
    const auth = parseAuthStatus(status);
    const login = auth === undefined ? "unknown" : auth.loggedIn ? "signed-in" : "signed-out";
    const warnings: string[] = [];
    if (this.config.auth === "plan") {
      const ignored = presentVariables(CLAUDE_BILLING_VARIABLES);
      if (ignored.length > 0) warnings.push(`${ignored.join(", ")} is set on this computer. The runner ignores it and uses your Claude plan.`);
      if (auth?.authMethod === "api_key") warnings.push("Claude Code is signed in with an API key, not a plan. Jobs will be stopped so they are not billed to the key.");
    } else if (presentVariables(["ANTHROPIC_API_KEY"]).length === 0) {
      warnings.push('Claude is set to "api-key", but ANTHROPIC_API_KEY is not set.');
    }
    const number = /\d+\.\d+\.\d+/.exec(version)?.[0];
    return {
      ...base,
      installed: true,
      login,
      ...(number === undefined ? {} : { version: number }),
      ...(login === "signed-out" ? { help: "Run `hari-runner login claude`." } : {}),
      warnings,
    };
  }

  async generate(request: ProviderRequest, signal: AbortSignal): Promise<ProviderOutput> {
    const file = this.findBinary();
    if (file === undefined) throw new RunnerError("not_installed", `Claude Code was not found. ${INSTALL_HELP}`, { provider: this.id });

    const { prompt, schema, ...rest } = request;
    // Windows reads special characters such as & again inside npm's claude.cmd, so the schema
    // travels in the prompt there. Everything else passed as an argument is plain text.
    const schemaInPrompt = schema !== undefined && /\.cmd$/i.test(file);
    const folder = createWorkFolder();
    const stop = new AbortController();
    const reader = new ClaudeOutputReader(this.config.auth);
    try {
      const systemPromptFile = path.join(folder.dir, "system.txt");
      const cwd = path.join(folder.dir, "work");
      writeFileSync(systemPromptFile, request.system ?? DEFAULT_SYSTEM_PROMPT, { mode: 0o600 });
      await mkdir(cwd);
      const outcome = await runProcess({
        file,
        args: buildClaudeArgs(
          { prompt, ...rest, ...this.modelFor(request), ...(schema === undefined || schemaInPrompt ? {} : { schema }) },
          systemPromptFile,
        ),
        env: claudeEnvironment(this.config.auth),
        cwd,
        stdin: schemaInPrompt ? `${prompt}\n\n${describeSchema(schema)}` : prompt,
        signal: AbortSignal.any([signal, stop.signal]),
        onLine: (line) => {
          const problem = reader.read(line);
          if (problem) stop.abort(problem);
        },
      });
      return reader.finish(outcome.exitCode, outcome.stderr);
    } finally {
      folder.remove();
    }
  }

  loginCommand(): LoginCommand | undefined {
    const file = this.findBinary();
    return file === undefined ? undefined : { file, args: ["auth", "login"], env: claudeEnvironment(this.config.auth) };
  }

  private findBinary(): string | undefined {
    return findExecutable(["claude"], this.config.path);
  }

  private modelFor(request: ProviderRequest): { model?: string } {
    const model = request.model ?? this.config.model;
    return model === undefined ? {} : { model };
  }

  private async query(file: string, args: string[]): Promise<string> {
    const folder = createWorkFolder();
    try {
      const outcome = await runProcess({
        file,
        args,
        env: claudeEnvironment(this.config.auth),
        cwd: folder.dir,
        signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
      });
      return outcome.stdout;
    } catch {
      return "";
    } finally {
      folder.remove();
    }
  }
}

function parseAuthStatus(output: string): z.infer<typeof authStatusSchema> | undefined {
  try {
    return authStatusSchema.safeParse(JSON.parse(output)).data;
  } catch {
    return undefined;
  }
}
