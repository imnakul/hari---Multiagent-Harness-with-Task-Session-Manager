import type { ProviderStatus } from "../schemas.js";

export type ProviderRequest = {
  prompt: string;
  system?: string;
  model?: string;
  schema?: Record<string, unknown>;
};

export type ProviderOutput = {
  text: string;
  /** Set when the provider returned structured data itself. The engine validates it either way. */
  json?: unknown;
  model?: string;
  warnings: string[];
};

export type ProviderCheck = Omit<ProviderStatus, "onHold">;

/** A command to run in the user's own terminal, where the provider handles sign-in itself. */
export type LoginCommand = { file: string; args: string[]; env: NodeJS.ProcessEnv };

/**
 * The seam between hari-runner and any AI tool. To add a provider, implement this
 * and pass it to `startRunner`.
 *
 * Rules every provider follows:
 * - run the provider's own unmodified program, and never read its login files;
 * - return text only, with the tool's file, shell and web access switched off;
 * - throw `RunnerError`, so the engine knows whether to wait, retry or stop.
 */
export type Provider = {
  readonly id: string;
  readonly label: string;
  check(): Promise<ProviderCheck>;
  /** Must stop its child processes and reject with `signal.reason` when aborted. */
  generate(request: ProviderRequest, signal: AbortSignal): Promise<ProviderOutput>;
  /** `undefined` when the program is not installed. */
  loginCommand(): LoginCommand | undefined;
};
