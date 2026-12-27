import { spawn as spawnNative, type ChildProcess } from "node:child_process";
import { accessSync, constants, mkdtempSync, rmSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { spawn } from "cross-spawn";
import { RunnerError } from "../errors.js";

const IS_WINDOWS = process.platform === "win32";
const KILL_GRACE_MS = 3_000;
const STDERR_TAIL_CHARS = 4_000;

/**
 * Where installers put command-line tools. Apps started from a desktop icon do not
 * get the terminal's PATH, so searching PATH alone misses them.
 * Adapted from MonoCode's `gui_search_path` (see NOTICE).
 */
function extraSearchDirs(): string[] {
  const home = homedir();
  const local = process.env["LOCALAPPDATA"];
  const roaming = process.env["APPDATA"];
  if (IS_WINDOWS) {
    return [
      path.join(home, ".local", "bin"),
      ...(roaming ? [path.join(roaming, "npm")] : []),
      ...(local ? [path.join(local, "agy", "bin"), path.join(local, "Programs", "Antigravity")] : []),
    ];
  }
  return [
    path.join(home, ".local", "bin"),
    path.join(home, ".claude", "local"),
    path.join(home, ".npm-global", "bin"),
    path.join(home, ".antigravity", "bin"),
    "/opt/homebrew/bin",
    "/usr/local/bin",
    "/usr/bin",
  ];
}

function isExecutable(file: string): boolean {
  try {
    if (!statSync(file).isFile()) return false;
    if (!IS_WINDOWS) accessSync(file, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** Find a program by name. An explicit path from the config wins, and is never silently replaced. */
export function findExecutable(names: readonly string[], override?: string): string | undefined {
  if (override !== undefined) return isExecutable(override) ? path.resolve(override) : undefined;
  const pathDirs = (process.env["PATH"] ?? "").split(path.delimiter).filter((dir) => dir !== "");
  // Prefer a real .exe over npm's .cmd wrapper, which has a much shorter argument limit.
  const suffixes = IS_WINDOWS ? [".exe", ".cmd"] : [""];
  for (const suffix of suffixes) {
    for (const dir of [...pathDirs, ...extraSearchDirs()]) {
      for (const name of names) {
        const candidate = path.join(dir, name + suffix);
        if (isExecutable(candidate)) return candidate;
      }
    }
  }
  return undefined;
}

/** Copy of this process's environment without the named variables. Windows names ignore case. */
export function environmentWithout(blocked: readonly string[]): NodeJS.ProcessEnv {
  const blockedKeys = new Set(blocked.map((name) => name.toUpperCase()));
  return Object.fromEntries(Object.entries(process.env).filter(([name]) => !blockedKeys.has(name.toUpperCase())));
}

/** Names from the list that are set to something. */
export function presentVariables(names: readonly string[]): string[] {
  return names.filter((name) => (process.env[name] ?? "").trim() !== "");
}

/** An empty folder, so the AI tool never picks up a project's files or instructions. */
export function createWorkFolder(): { dir: string; remove(): void } {
  const dir = mkdtempSync(path.join(tmpdir(), "hari-runner-"));
  return {
    dir,
    // Windows can hold a file for a moment after its process exits, hence the retries.
    remove: () => {
      try {
        rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      } catch {
        // A leftover empty temp folder is harmless, and must not turn a good answer into an error.
      }
    },
  };
}

function signalTree(child: ChildProcess, signal: NodeJS.Signals): void {
  if (child.pid === undefined) return;
  if (IS_WINDOWS) {
    spawnNative("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true }).on(
      "error",
      () => child.kill(),
    );
    return;
  }
  try {
    // A negative pid targets the whole process group, so helpers stop too.
    process.kill(-child.pid, signal);
  } catch {
    // The group has already gone.
  }
}

export type RunOptions = {
  file: string;
  args: string[];
  env: NodeJS.ProcessEnv;
  cwd: string;
  stdin?: string;
  signal: AbortSignal;
  onLine?: (line: string) => void;
};

export type RunOutcome = { exitCode: number | null; stdout: string; stderr: string };

/** Run a program to completion. Aborting stops its whole process tree and rejects with the abort reason. */
export async function runProcess(options: RunOptions): Promise<RunOutcome> {
  options.signal.throwIfAborted();
  const child = spawn(options.file, options.args, {
    cwd: options.cwd,
    env: options.env,
    stdio: ["pipe", "pipe", "pipe"],
    detached: !IS_WINDOWS,
    windowsHide: true,
  });

  return new Promise((resolve, reject) => {
    let stdout = "";
    let stderr = "";
    let killTimer: NodeJS.Timeout | undefined;

    const stop = (): void => {
      signalTree(child, "SIGTERM");
      killTimer = setTimeout(() => { signalTree(child, "SIGKILL"); }, KILL_GRACE_MS);
    };
    options.signal.addEventListener("abort", stop, { once: true });

    const finish = (): void => {
      clearTimeout(killTimer);
      options.signal.removeEventListener("abort", stop);
    };

    child.on("error", (error) => {
      finish();
      reject(new RunnerError("provider_error", `Could not start ${path.basename(options.file)}: ${error.message}`, { cause: error }));
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      stderr = (stderr + chunk).slice(-STDERR_TAIL_CHARS);
    });
    createInterface({ input: child.stdout, crlfDelay: Infinity }).on("line", (line) => {
      if (options.onLine) options.onLine(line);
      else stdout += `${line}\n`;
    });
    child.on("close", (exitCode) => {
      finish();
      if (options.signal.aborted) {
        const reason: unknown = options.signal.reason;
        reject(reason instanceof Error ? reason : new RunnerError("cancelled", "Stopped."));
        return;
      }
      resolve({ exitCode, stdout, stderr });
    });
    // The program may exit before reading its input. Its exit code tells the real story.
    child.stdin.on("error", () => undefined);
    child.stdin.end(options.stdin ?? "");
  });
}
