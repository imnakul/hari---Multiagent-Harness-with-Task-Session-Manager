import Storage from "expo-sqlite/kv-store";
import { useSyncExternalStore } from "react";

/** Fork (Hari, L-565): who answers in Learn when this phone asks. */
export const LEARN_PROVIDERS = ["claude", "codex", "antigravity-cli"] as const;
export type LearnProvider = (typeof LEARN_PROVIDERS)[number];

export type LearnAgent = {
  provider: LearnProvider;
  model: string;
  settings: Record<string, string>;
  /** Claude and Codex only; without one, the computer's default account answers. */
  accountId?: string;
  /** For the phone's own labels: "Opus 5.6 · High". */
  label: string;
};

const KEY = "hari.learn.agent";
const listeners = new Set<() => void>();
/** Undefined until read; null is "the same as on the computer". */
let agent: LearnAgent | null | undefined;

export function isLearnProvider(value: unknown): value is LearnProvider {
  return LEARN_PROVIDERS.some((provider) => provider === value);
}

function read(): LearnAgent | null {
  try {
    const saved = JSON.parse(Storage.getItemSync(KEY) ?? "null") as Partial<LearnAgent> | null;
    if (!saved || !isLearnProvider(saved.provider) || typeof saved.model !== "string") return null;
    return {
      provider: saved.provider,
      model: saved.model,
      settings: typeof saved.settings === "object" && saved.settings ? saved.settings : {},
      ...(typeof saved.accountId === "string" ? { accountId: saved.accountId } : {}),
      label: typeof saved.label === "string" ? saved.label : saved.model,
    };
  } catch {
    return null;
  }
}

export function learnAgent(): LearnAgent | null {
  if (agent === undefined) agent = read();
  return agent;
}

export function setLearnAgent(next: LearnAgent | null): void {
  agent = next;
  for (const listener of listeners) listener();
  void (next ? Storage.setItem(KEY, JSON.stringify(next)) : Storage.removeItem(KEY)).catch(
    (reason: unknown) => console.warn("Learn: could not keep the model choice", reason),
  );
}

export function useLearnAgent(): LearnAgent | null {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, learnAgent);
}
