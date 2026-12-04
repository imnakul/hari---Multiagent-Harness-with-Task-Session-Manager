import { describe, expect, it, vi } from "vitest";

import { formatCountdown, formatShort, parseIdleHibernate, secondsLeft } from "@/features/pc/idleHibernate";

vi.mock("@/features/link/linkStream", () => ({ onLinkSignal: () => () => undefined }));

describe("parseIdleHibernate (L-468)", () => {
  it("reads a countdown", () => {
    expect(
      parseIdleHibernate({ on: true, idleMinutes: 15, countdownSeconds: 60, phase: "countdown", endsAt: 5000 }),
    ).toEqual({ on: true, idleMinutes: 15, countdownSeconds: 60, phase: { kind: "countdown", endsAt: 5000 } });
  });

  it("understands a computer from before L-468", () => {
    expect(parseIdleHibernate({ armed: true })).toMatchObject({ on: true, phase: { kind: "waiting" } });
    expect(parseIdleHibernate({ armed: false }).on).toBe(false);
  });

  it("is off when off, and treats junk as off", () => {
    expect(parseIdleHibernate({ on: false, phase: "countdown", endsAt: 5 }).phase).toEqual({ kind: "off" });
    expect(parseIdleHibernate(null)).toMatchObject({ on: false, idleMinutes: 10, countdownSeconds: 60 });
  });

  it("formats the countdown and times", () => {
    expect(secondsLeft(10_000, 9_001)).toBe(1);
    expect(secondsLeft(10_000, 12_000)).toBe(0);
    expect(formatCountdown(45)).toBe("0:45");
    expect(formatShort(600)).toBe("10 min");
    expect(formatShort(30)).toBe("30 s");
  });
});
