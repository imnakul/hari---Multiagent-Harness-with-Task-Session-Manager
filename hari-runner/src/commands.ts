import { spawn } from "cross-spawn";
import { parseArgs } from "node:util";
import { createClient, HariRunnerError, type HariRunnerClient } from "./client.js";
import { initialise, loadConfig, runnerPaths } from "./config.js";
import { errorMessage } from "./errors.js";
import { createProviders } from "./providers/index.js";
import type { Provider, ProviderCheck } from "./providers/types.js";
import { startRunner } from "./runner.js";
import { VERSION } from "./version.js";

const TEST_TIMEOUT_MS = 120_000;

const HELP = `hari-runner ${VERSION}
Run AI writing jobs on your own Claude, Codex or Antigravity plan.

  hari-runner setup              Create the config and check your providers
  hari-runner login <provider>   Sign in with the provider's own login page
  hari-runner doctor [--test]    Check everything. --test sends one short prompt to each provider
  hari-runner start              Start the runner. Keep it open while jobs should run
  hari-runner ask "<prompt>"     Try a prompt. Options: --provider <id> --model <name>
  hari-runner token              Print the token your app needs

Providers: claude, codex, antigravity
Settings:  ${runnerPaths().config}`;

const print = (text: string): void => { process.stdout.write(`${text}\n`); };
const printError = (text: string): void => { process.stderr.write(`${text}\n`); };

/** Runs one command and returns the exit code. */
export async function main(argv: string[]): Promise<number> {
  try {
    const { positionals, values } = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" },
        test: { type: "boolean" },
        provider: { type: "string", short: "p" },
        model: { type: "string", short: "m" },
      },
    });
    if (values.version) { print(VERSION); return 0; }
    const [command, argument] = positionals;
    if (values.help || command === undefined) { print(HELP); return 0; }
    switch (command) {
      case "setup": return await setup();
      case "doctor": return await doctor(values.test === true);
      case "login": return await login(argument);
      case "start": return await start();
      case "ask": return await ask(argument, values);
      case "token": print(initialise(runnerPaths()).token); return 0;
      default: printError(`Unknown command "${command}".\n\n${HELP}`); return 2;
    }
  } catch (error) {
    printError(`Error: ${errorMessage(error)}`);
    return 1;
  }
}

function loadProviders(): Provider[] {
  const paths = runnerPaths();
  return createProviders(initialise(paths).config, paths.home);
}

function connect(): HariRunnerClient {
  const paths = runnerPaths();
  return createClient({ token: initialise(paths).token, url: `http://127.0.0.1:${loadConfig(paths).port}` });
}

async function setup(): Promise<number> {
  const paths = runnerPaths();
  const { created } = initialise(paths);
  print(created ? `Created ${paths.config}` : `Using ${paths.config}`);
  return doctor(false);
}

function describe(check: ProviderCheck): string {
  const ready = check.installed && check.login === "signed-in";
  const state = !check.installed ? "not installed" : check.login === "signed-in" ? "ready" : check.login === "signed-out" ? "not signed in" : "sign-in unknown";
  const version = check.version === undefined ? "" : ` ${check.version}`;
  return [
    `${ready ? "OK " : "-- "} ${check.label}${version}: ${state} (${check.auth === "plan" ? "uses your plan" : "uses an API key"})`,
    ...(check.help === undefined ? [] : [`     ${check.help}`]),
    ...check.warnings.map((warning) => `     Note: ${warning}`),
  ].join("\n");
}

/** Exit code 0 means at least one provider can be used. */
async function doctor(test: boolean): Promise<number> {
  const providers = loadProviders();
  const checks = await Promise.all(providers.map(async (provider) => ({ provider, check: await provider.check() })));
  checks.forEach(({ check }) => { print(describe(check)); });
  const ready = checks.filter(({ check }) => check.installed && check.login === "signed-in");
  if (ready.length === 0) {
    print("\nNo provider is ready yet. Follow one of the steps above, then run `hari-runner doctor`.");
    return 1;
  }
  if (!test) {
    print("\nNext: `hari-runner doctor --test` sends one short prompt to each ready provider.");
    return 0;
  }
  print("\nSending one short prompt to each ready provider...");
  const outcomes = await Promise.all(
    ready.map(async ({ provider }) => {
      const started = Date.now();
      try {
        const { text } = await provider.generate({ prompt: "Reply with the single word: ready" }, AbortSignal.timeout(TEST_TIMEOUT_MS));
        print(`OK  ${provider.label} answered "${text.slice(0, 60)}" in ${((Date.now() - started) / 1000).toFixed(1)}s`);
        return true;
      } catch (error) {
        print(`--  ${provider.label} failed: ${errorMessage(error)}`);
        return false;
      }
    }),
  );
  return outcomes.every(Boolean) ? 0 : 1;
}

async function login(id: string | undefined): Promise<number> {
  const providers = loadProviders();
  const provider = providers.find((candidate) => candidate.id === id);
  if (provider === undefined) {
    printError(`Say which provider: ${providers.map((candidate) => candidate.id).join(", ")}`);
    return 2;
  }
  const command = provider.loginCommand();
  if (command === undefined) {
    printError((await provider.check()).help ?? `${provider.label} is not installed.`);
    return 1;
  }
  print(`Opening ${provider.label}'s own sign-in. hari-runner never sees your password or login token.\n`);
  const exitCode = await new Promise<number>((resolve, reject) => {
    const child = spawn(command.file, command.args, { env: command.env, stdio: "inherit" });
    child.on("error", reject);
    child.on("close", (code) => { resolve(code ?? 1); });
  });
  if (exitCode !== 0) return exitCode;
  try {
    await connect().resumeProvider(provider.id);
    print("Waiting jobs for this provider will now continue.");
  } catch (error) {
    // The usual case during setup: the runner has not been started yet.
    if (!(error instanceof HariRunnerError && error.code === "unreachable")) throw error;
  }
  return 0;
}

async function start(): Promise<number> {
  const runner = await startRunner();
  print(`hari-runner is ready at ${runner.url}\nKeep this window open. Press Ctrl+C to stop.`);
  await new Promise<void>((resolve) => {
    process.once("SIGINT", () => { resolve(); });
    process.once("SIGTERM", () => { resolve(); });
  });
  print("Stopping. Unfinished jobs will continue next time.");
  await runner.stop();
  return 0;
}

async function ask(prompt: string | undefined, options: { provider?: string | undefined; model?: string | undefined }): Promise<number> {
  if (prompt === undefined) {
    printError('Add a prompt: hari-runner ask "Write a caption about chai"');
    return 2;
  }
  const { text, warnings } = await connect().generate({
    prompt,
    ...(options.provider === undefined ? {} : { provider: options.provider }),
    ...(options.model === undefined ? {} : { model: options.model }),
  });
  print(text);
  warnings.forEach((warning) => { printError(`Note: ${warning}`); });
  return 0;
}
