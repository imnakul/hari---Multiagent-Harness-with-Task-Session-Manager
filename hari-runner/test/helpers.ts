import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { onTestFinished, vi } from "vitest";
import { configSchema, type RunnerConfig } from "../src/config.js";
import { JobEngine } from "../src/jobs/engine.js";
import { JobStore } from "../src/jobs/store.js";
import { silentLogger } from "../src/logger.js";
import type { Provider, ProviderOutput, ProviderRequest } from "../src/providers/types.js";

export const START = Date.parse("2026-01-05T08:00:00Z"); // a Monday
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;

export function tempFolder(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "hari-runner-test-"));
  onTestFinished(() => {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    } catch {
      // A new Codex folder starts a background download that can still be writing for a moment.
    }
  });
  return dir;
}

type Answer = (request: ProviderRequest, signal: AbortSignal) => Promise<ProviderOutput> | ProviderOutput;

export type FakeProvider = Provider & { calls: ProviderRequest[]; answer: Answer };

export const say = (text: string): ProviderOutput => ({ text, warnings: [] });

export function fakeProvider(id: string, answer: Answer = () => say(`${id} answer`)): FakeProvider {
  const provider: FakeProvider = {
    id,
    label: id,
    calls: [],
    answer,
    check: () => Promise.resolve({ id, label: id, auth: "plan", installed: true, login: "signed-in", warnings: [] }),
    generate: async (request, signal) => {
      provider.calls.push(request);
      return provider.answer(request, signal);
    },
    loginCommand: () => undefined,
  };
  return provider;
}

/** An answer that never comes, until it is aborted. */
export const hang: Answer = (_request, signal) =>
  new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => { reject(signal.reason instanceof Error ? signal.reason : new Error("aborted")); });
  });

export type Harness = {
  engine: JobEngine;
  store: JobStore;
  clock: { now: number };
  /** Move time forward and let the engine react. */
  advance: (ms: number) => Promise<void>;
  settle: () => Promise<void>;
};

/** An engine with a hand-driven clock. */
export function harness(
  providers: Provider[],
  options: { config?: Partial<RunnerConfig>; database?: string; clock?: { now: number } } = {},
): Harness {
  const clock = options.clock ?? { now: START };
  const store = new JobStore(options.database ?? ":memory:");
  const engine = new JobEngine({
    store,
    providers,
    config: { ...configSchema.parse({ defaultProvider: providers[0]?.id }), ...options.config },
    logger: silentLogger,
    now: () => clock.now,
    retryDelaysMs: [1_000, 1_000],
  });
  const settle = async (): Promise<void> => {
    for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
    await new Promise((resolve) => setImmediate(resolve));
  };
  return {
    engine,
    store,
    clock,
    settle,
    advance: async (ms) => {
      clock.now += ms;
      engine.tick();
      await settle();
    },
  };
}

export function setEnv(values: Record<string, string>): void {
  for (const [name, value] of Object.entries(values)) vi.stubEnv(name, value);
  onTestFinished(() => { vi.unstubAllEnvs(); });
}
