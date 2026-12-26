import {
  preferredProviderAccountId,
  providerAccountExists,
  supportsProviderAccounts,
} from "../../providers/model/providerAccounts";
import {
  mergeModelSettings,
  preferredModelId,
  preferredModelSettings,
  resolveModel,
} from "../../sessions/model/models";
import { HARNESS_TITLE, type HarnessId } from "../../sessions/model/session";

/** Who answers in Learn: one choice for feedback, discussion and new questions. */
export const LEARN_PROVIDERS = ["claude", "codex", "antigravity-cli"] as const;
export type LearnProvider = (typeof LEARN_PROVIDERS)[number];

export type LearnAgent = {
  provider: LearnProvider;
  model: string;
  settings: Record<string, string>;
  /** Claude and Codex only. */
  accountId?: string;
};

const AGENT_KEY = "monocode.learn.agent";
const DRAFTS_KEY = "monocode.learn.drafts";

export function isLearnProvider(value: unknown): value is LearnProvider {
  return LEARN_PROVIDERS.some((provider) => provider === value);
}

function readObject(key: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function writeObject(key: string, value: object): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // private mode / quota
  }
}

function strings(value: unknown): Record<string, string> {
  if (typeof value !== "object" || value === null) return {};
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
  );
}

export function agentFor(provider: LearnProvider, model = preferredModelId(provider)): LearnAgent {
  return {
    provider,
    model,
    settings: preferredModelSettings(resolveModel(provider, model)),
  };
}

/** A stored or sent choice, with anything the model doesn't offer put right. */
export function toLearnAgent(value: unknown): LearnAgent | null {
  if (typeof value !== "object" || value === null) return null;
  const saved = value as Record<string, unknown>;
  if (!isLearnProvider(saved.provider)) return null;
  const model = typeof saved.model === "string" && saved.model ? saved.model : preferredModelId(saved.provider);
  return {
    provider: saved.provider,
    model,
    settings: mergeModelSettings(resolveModel(saved.provider, model), strings(saved.settings)),
    ...(typeof saved.accountId === "string" ? { accountId: saved.accountId } : {}),
  };
}

export function loadLearnAgent(): LearnAgent {
  return toLearnAgent(readObject(AGENT_KEY)) ?? agentFor("claude");
}

export function saveLearnAgent(agent: LearnAgent): void {
  writeObject(AGENT_KEY, agent);
}

/** The chosen account while it exists, else the Default one from Settings. */
export function learnAccountId(agent: LearnAgent): string | undefined {
  if (!supportsProviderAccounts(agent.provider)) return undefined;
  return agent.accountId && providerAccountExists(agent.provider, agent.accountId)
    ? agent.accountId
    : preferredProviderAccountId(agent.provider);
}

export function agentLabel(agent: LearnAgent): string {
  const harness: HarnessId = agent.provider;
  return `${HARNESS_TITLE[harness]} · ${resolveModel(harness, agent.model).name}`;
}

/** Half-written answers, so leaving a question never loses one. */
export function loadDraft(questionId: string): string {
  return strings(readObject(DRAFTS_KEY))[questionId] ?? "";
}

export function saveDraft(questionId: string, text: string): void {
  const drafts = strings(readObject(DRAFTS_KEY));
  if (text.trim()) drafts[questionId] = text;
  else delete drafts[questionId];
  writeObject(DRAFTS_KEY, drafts);
}

const TERM_PLACE_KEY = "monocode.learn.termPlace";

const INCLUDE_READ_KEY = "monocode.learn.includeRead";

/** Whether Terminology also shows the cards marked as read. */
export function loadIncludeRead(): boolean {
  return readObject(INCLUDE_READ_KEY).on === true;
}

export function saveIncludeRead(on: boolean): void {
  writeObject(INCLUDE_READ_KEY, { on });
}

/** The Terminology card last read, per topic, so the feed opens there after a restart. */
export function loadTermPlace(topic: string): string | undefined {
  const id = readObject(TERM_PLACE_KEY)[topic];
  return typeof id === "string" ? id : undefined;
}

export function saveTermPlace(topic: string, id: string): void {
  try {
    localStorage.setItem(TERM_PLACE_KEY, JSON.stringify({ ...readObject(TERM_PLACE_KEY), [topic]: id }));
  } catch {
    // Without storage the feed just starts at a new card.
  }
}
