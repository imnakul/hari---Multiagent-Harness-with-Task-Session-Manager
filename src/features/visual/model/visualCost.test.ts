// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import type { Block } from "../../sessions/model/session";
import { readVisualCost, recordVisualCost, visualCostSummary, visualTurnCost } from "./visualCost";

const VISUAL = '```openui\nroot = Stack([Stat("Tests", "412")])\n```';
const user = (over: Partial<Block> = {}): Block => ({
  id: crypto.randomUUID(),
  role: "user",
  text: "hi",
  startedAt: 1,
  ...over,
});
const reply = (text: string): Block => ({ id: crypto.randomUUID(), role: "assistant", text });
const tool = (): Block => ({ id: crypto.randomUUID(), role: "tool", text: "" });
const turn = (blocks: Block[], sent: string | null = null, told = false) =>
  visualTurnCost({ blocks, harness: "claude", model: "claude-sonnet", sent, told });

describe("visual cost", () => {
  beforeEach(() => localStorage.clear());

  it("splits a reply into visuals and text", () => {
    const cost = turn([user(), reply(`Done.\n${VISUAL}\nAll pass.\n${VISUAL}`)]);
    expect(cost?.visuals).toBe(2);
    expect(cost?.visualTokens).toBeGreaterThan(cost?.textTokens ?? 0);
    expect(cost?.usd).toBeGreaterThan(0);
  });

  it("counts the latest turn from its first message, not from a steer", () => {
    const cost = turn([user(), reply("old"), user(), reply(VISUAL), user({ startedAt: undefined, sentAt: 2 }), reply(VISUAL)]);
    expect(cost?.visuals).toBe(2);
    expect(cost?.textTokens).toBe(0);
  });

  it("adds the instructions, and re-reads them with every request", () => {
    const none = turn([user(), reply("ok")]);
    const sent = turn([user(), reply("ok")], "x".repeat(2000));
    const carried = turn([user(), tool(), tool(), reply("ok")], null, true);
    const once = turn([user(), reply("ok")], null, true);
    expect(none?.usd).toBe(0);
    expect(sent?.usd).toBeGreaterThan(0);
    expect(carried?.contextTokens).toBe((once?.contextTokens ?? 0) * 3);
  });

  it("sums the days of a period and gives shares", () => {
    const usage = { total: 100_000, input: 90_000, output: 10_000 };
    const cost = turn([user({ turnUsage: usage }), reply(`Text here\n${VISUAL}`)]);
    if (!cost) throw new Error("no cost");
    recordVisualCost(cost, new Date(2026, 11, 26));
    recordVisualCost(cost, new Date(2026, 11, 26));
    recordVisualCost(cost, new Date(2026, 10, 1));
    const now = new Date(2026, 11, 26);
    const week = visualCostSummary(readVisualCost(), 7, now);
    expect(week.replies).toBe(2);
    expect(visualCostSummary(readVisualCost(), null, now).replies).toBe(3);
    expect(week.writtenShare).toBeCloseTo(cost.visualTokens / (cost.visualTokens + cost.textTokens));
    expect(week.costShare).toBeGreaterThan(0);
    expect(week.costShare).toBeLessThan(0.01);
  });

  it("has no shares without data and ignores a damaged store", () => {
    localStorage.setItem("monocode.visualCost", '{"2026-12-26":{"replies":"x","visuals":-4},"bad":{}}');
    const total = visualCostSummary(readVisualCost(), null);
    expect(total.replies).toBe(0);
    expect(total.costShare).toBeNull();
    expect(total.writtenShare).toBeNull();
  });
});
