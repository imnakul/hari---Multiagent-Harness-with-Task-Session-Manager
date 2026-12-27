import { randomBytes } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { z } from "zod";
import { errorMessage } from "./errors.js";
import { describeIssues, providerIdSchema } from "./schemas.js";

const providerConfigSchema = z.strictObject({
  enabled: z.boolean().default(true),
  /** `plan` uses your subscription login. `api-key` uses the provider's key from the environment. */
  auth: z.enum(["plan", "api-key"]).default("plan"),
  /** Full path to the provider's program, if the runner cannot find it. */
  path: z.string().min(1).optional(),
  /** Default model for this provider. */
  model: z.string().min(1).optional(),
});

export type ProviderConfig = z.infer<typeof providerConfigSchema>;

const defaultProviderConfig = (): ProviderConfig => ({ enabled: true, auth: "plan" });

export const configSchema = z.strictObject({
  port: z.number().int().min(1024).max(65_535).default(4777),
  defaultProvider: providerIdSchema.default("claude"),
  /** Used when a request does not list its own fallback. Empty means never switch. */
  fallback: z.array(providerIdSchema).default([]),
  /** Web pages allowed to call the runner, such as `http://localhost:3000`. */
  allowedOrigins: z.array(z.url()).default([]),
  /** Jobs at once across all providers. Each provider always runs one at a time. */
  maxConcurrent: z.number().int().min(1).max(3).default(2),
  /** Finished jobs are deleted after this many days. */
  keepJobsForDays: z.number().int().min(1).max(3650).default(30),
  providers: z
    .strictObject({
      claude: providerConfigSchema.default(defaultProviderConfig),
      codex: providerConfigSchema.default(defaultProviderConfig),
      antigravity: providerConfigSchema.default(defaultProviderConfig),
    })
    .default(() => ({
      claude: defaultProviderConfig(),
      codex: defaultProviderConfig(),
      antigravity: defaultProviderConfig(),
    })),
});

export type RunnerConfig = z.infer<typeof configSchema>;

export type RunnerPaths = { home: string; config: string; token: string; database: string };

/** `HARI_RUNNER_HOME` moves everything, which is also how the tests stay isolated. */
export function runnerPaths(home = process.env["HARI_RUNNER_HOME"]): RunnerPaths {
  const root = path.resolve(home ?? path.join(homedir(), ".hari-runner"));
  return {
    home: root,
    config: path.join(root, "config.json"),
    token: path.join(root, "token"),
    database: path.join(root, "jobs.db"),
  };
}

function readIfExists(file: string): string | undefined {
  try {
    return readFileSync(file, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  }
}

/** Only this user may read the folder: it holds the token, prompts and answers. */
export function ensureHome(paths: RunnerPaths): void {
  mkdirSync(paths.home, { recursive: true, mode: 0o700 });
  chmodSync(paths.home, 0o700);
}

export function loadConfig(paths: RunnerPaths): RunnerConfig {
  const raw = readIfExists(paths.config);
  if (raw === undefined) return configSchema.parse({});
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch (error) {
    throw new Error(`${paths.config} is not valid JSON: ${errorMessage(error)}`, { cause: error });
  }
  const parsed = configSchema.safeParse(data);
  if (!parsed.success) throw new Error(`${paths.config} has a problem: ${describeIssues(parsed.error)}`);
  return parsed.data;
}

/** Create the config and token on first run. Existing files are never overwritten. */
export function initialise(paths: RunnerPaths): { config: RunnerConfig; token: string; created: boolean } {
  ensureHome(paths);
  const created = readIfExists(paths.config) === undefined;
  if (created) {
    writeFileSync(paths.config, `${JSON.stringify(configSchema.parse({}), null, 2)}\n`, { mode: 0o600 });
  }
  let token = readIfExists(paths.token)?.trim();
  if (!token) {
    token = randomBytes(32).toString("base64url");
    writeFileSync(paths.token, `${token}\n`, { mode: 0o600 });
  }
  return { config: loadConfig(paths), token, created };
}
