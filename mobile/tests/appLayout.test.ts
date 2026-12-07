import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("expo-sqlite/kv-store", () => ({
  default: { getItemSync: vi.fn(() => null), setItem: vi.fn(() => Promise.resolve()) },
}));

import {
  resolveLayout,
  resolveRecentCount,
  resolveRecentHidden,
  resolveTabBarStyle,
} from "@/features/settings/appLayout";
import { changeLayout } from "@/features/settings/sakhaOnly";

describe("resolveLayout (AC-1)", () => {
  it("is classic with nothing stored", () => {
    expect(resolveLayout(null, null)).toBe("classic");
  });
  it("carries the old Sakhas only switch over", () => {
    expect(resolveLayout(null, "true")).toBe("sakhas");
    expect(resolveLayout(null, "false")).toBe("classic");
  });
  it("reads layout.app when set, over the old switch", () => {
    expect(resolveLayout("tabs", null)).toBe("tabs");
    expect(resolveLayout("tabs", "true")).toBe("tabs");
    expect(resolveLayout("sakhas", null)).toBe("sakhas");
    expect(resolveLayout("classic", "true")).toBe("classic");
  });
  it("reads any other value as classic", () => {
    expect(resolveLayout("garbage", null)).toBe("classic");
    expect(resolveLayout("garbage", "true")).toBe("classic");
  });
});

describe("resolveTabBarStyle (AC-8)", () => {
  it("defaults to floating", () => {
    expect(resolveTabBarStyle(null)).toBe("floating");
    expect(resolveTabBarStyle("other")).toBe("floating");
    expect(resolveTabBarStyle("fixed")).toBe("fixed");
  });
});

describe("resolveRecentCount (L-427)", () => {
  it("is 5 until one of 3, 5, 7 or 10 is chosen", () => {
    expect(resolveRecentCount(null)).toBe(5);
    expect(resolveRecentCount("4")).toBe(5);
    expect(resolveRecentCount("junk")).toBe(5);
    expect(resolveRecentCount("10")).toBe(10);
    expect(resolveRecentCount("3")).toBe(3);
  });
});

describe("changeLayout order (AC-2)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("closes, resets, then sets, and ignores a second switch while changing", () => {
    const calls: string[] = [];
    const actions = { close: () => calls.push("close"), reset: () => calls.push("reset") };
    const set = (next: string) => calls.push(`set:${next}`);
    changeLayout("tabs", actions, set);
    changeLayout("sakhas", actions, set);
    expect(calls).toEqual(["close"]);
    vi.advanceTimersByTime(500);
    expect(calls).toEqual(["close", "reset", "set:tabs"]);
    vi.advanceTimersByTime(400);
    changeLayout("classic", actions, set);
    expect(calls.slice(3)).toEqual(["close"]);
    vi.advanceTimersByTime(1000);
  });
});

describe("resolveRecentHidden (L-479)", () => {
  it("reads a stored list of project ids, once each", () => {
    expect(resolveRecentHidden(JSON.stringify(["p1", "p2", "p1"]))).toEqual(["p1", "p2"]);
  });
  it("hides nothing for no value, a damaged one, or the wrong shape", () => {
    expect(resolveRecentHidden(null)).toEqual([]);
    expect(resolveRecentHidden("{not json")).toEqual([]);
    expect(resolveRecentHidden(JSON.stringify({ p1: true }))).toEqual([]);
    expect(resolveRecentHidden(JSON.stringify(["p1", 2, ""]))).toEqual(["p1"]);
  });
});
