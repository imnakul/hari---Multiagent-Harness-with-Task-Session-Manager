/**
 * Fork (L-576): what Visual answers add to the bill, kept per day so it can be
 * looked up later in Settings > Chat. Providers only report totals for a turn,
 * so these are estimates: characters turned into tokens, at API prices.
 */
import type { Block } from "../../sessions/model/session";
import {
  calculateUsageCost,
  estimateTokens,
  resolveModelPricing,
} from "../../sessions/model/tokenCosting";
import { visualModeContext } from "./visualAnswers";

export type VisualCostDay = {
  /** Finished turns in chats where Visual answers was on or automatic. */
  replies: number;
  /** Blocks drawn. */
  visuals: number;
  /** Tokens the agent wrote as visuals, and as everything else in its replies. */
  visualTokens: number;
  textTokens: number;
  /** Instructions sent, plus instructions and past visuals re-read from the cache. */
  contextTokens: number;
  usd: number;
  /** The part of `usd` from turns whose whole cost is known, and that whole cost. */
  measuredUsd: number;
  turnUsd: number;
};

const EMPTY: VisualCostDay = {
  replies: 0,
  visuals: 0,
  visualTokens: 0,
  textTokens: 0,
  contextTokens: 0,
  usd: 0,
  measuredUsd: 0,
  turnUsd: 0,
};
const FIELDS = Object.keys(EMPTY) as (keyof VisualCostDay)[];

const VISUAL_BLOCK = /```openui(?:-lang)?[^\n]*\n[\s\S]*?(?:```|$)/g;

function written(blocks: readonly Block[]): {
  visuals: number;
  visualTokens: number;
  textTokens: number;
} {
  let visuals = 0;
  let drawn = "";
  let text = "";
  for (const block of blocks) {
    if (block.role !== "assistant") continue;
    text += block.text.replace(VISUAL_BLOCK, (source) => {
      visuals += 1;
      drawn += source;
      return "";
    });
  }
  return {
    visuals,
    visualTokens: estimateTokens(drawn),
    textTokens: estimateTokens(text.trim()),
  };
}

/**
 * The latest finished turn's share for visuals. `sent` is the instruction text
 * this turn carried; `told` whether an earlier turn already carried it, so every
 * request of this turn re-read it.
 */
export function visualTurnCost(input: {
  blocks: readonly Block[];
  harness: string;
  model: string;
  sent: string | null;
  told: boolean;
}): VisualCostDay | null {
  const { blocks, sent, told } = input;
  let start = blocks.length - 1;
  // A message that steered a running turn has `sentAt`; the turn began before it.
  while (
    start >= 0 &&
    !(blocks[start]?.role === "user" && blocks[start]?.startedAt != null && blocks[start]?.sentAt == null)
  )
    start -= 1;
  const user = blocks[start];
  if (!user) return null;
  const turn = blocks.slice(start + 1);
  const now = written(turn);
  const before = written(blocks.slice(0, start));
  const pricing = resolveModelPricing(input.model, input.harness);
  // Each tool call sends the conversation to the model once more.
  const requests = 1 + turn.filter((block) => block.role === "tool").length;
  const sentTokens = sent ? estimateTokens(sent) : 0;
  const carried = (told ? estimateTokens(visualModeContext()) : 0) + before.visualTokens;
  const reread = carried * requests + sentTokens * (requests - 1);
  const usd =
    (now.visualTokens * pricing.outputPer1M +
      sentTokens * pricing.cacheWritePer1M +
      reread * pricing.cachedInputPer1M) /
    1_000_000;
  const turnUsd = calculateUsageCost(user.turnUsage, pricing).totalCost;
  return {
    replies: 1,
    ...now,
    contextTokens: sentTokens + reread,
    usd,
    measuredUsd: turnUsd > 0 ? Math.min(usd, turnUsd) : 0,
    turnUsd,
  };
}

export const VISUAL_COST_KEY = "monocode.visualCost";
export const VISUAL_COST_EVENT = "monocode:visualcostchange";
const KEEP_DAYS = 730;

function dayKey(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function daysAgo(now: Date, days: number): string {
  return dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days));
}

function add(a: VisualCostDay, b: VisualCostDay): VisualCostDay {
  const sum = { ...a };
  for (const field of FIELDS) sum[field] += b[field];
  return sum;
}

export function readVisualCost(): Record<string, VisualCostDay> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(VISUAL_COST_KEY) ?? "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const days: Record<string, VisualCostDay> = {};
    for (const [day, value] of Object.entries(parsed)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !value || typeof value !== "object") continue;
      const saved = value as Partial<Record<keyof VisualCostDay, unknown>>;
      const entry = { ...EMPTY };
      for (const field of FIELDS) {
        const amount = saved[field];
        if (typeof amount === "number" && Number.isFinite(amount) && amount > 0)
          entry[field] = amount;
      }
      days[day] = entry;
    }
    return days;
  } catch {
    return {};
  }
}

export function recordVisualCost(turn: VisualCostDay, now: Date = new Date()): void {
  const oldest = daysAgo(now, KEEP_DAYS);
  const today = dayKey(now);
  const days = Object.fromEntries(
    Object.entries(readVisualCost()).filter(([day]) => day >= oldest),
  );
  days[today] = add(days[today] ?? EMPTY, turn);
  try {
    localStorage.setItem(VISUAL_COST_KEY, JSON.stringify(days));
  } catch {
    return; // Figures only; a full store must not affect the chat.
  }
  window.dispatchEvent(new Event(VISUAL_COST_EVENT));
}

export type VisualCostSummary = VisualCostDay & {
  /** Visuals as a share (0-1) of what the agent wrote; null with nothing written. */
  writtenShare: number | null;
  /** Visuals as a share (0-1) of the whole cost, over turns that report it. */
  costShare: number | null;
};

/** The figures of the last `period` days including today, or of all days. */
export function visualCostSummary(
  days: Record<string, VisualCostDay>,
  period: number | null,
  now: Date = new Date(),
): VisualCostSummary {
  const from = period === null ? "" : daysAgo(now, period - 1);
  let total = EMPTY;
  for (const [day, entry] of Object.entries(days))
    if (day >= from) total = add(total, entry);
  const all = total.visualTokens + total.textTokens;
  return {
    ...total,
    writtenShare: all > 0 ? total.visualTokens / all : null,
    costShare: total.turnUsd > 0 ? total.measuredUsd / total.turnUsd : null,
  };
}
