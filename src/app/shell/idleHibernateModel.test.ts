import { describe, expect, it } from "vitest";
import {
  COUNTDOWN_SECONDS_MAX,
  IDLE_HIBERNATE_OFF,
  IDLE_MINUTES_MIN,
  formatCountdown,
  formatDuration,
  parseIdleHibernateState,
  secondsLeft,
} from "./idleHibernateModel";

describe("parseIdleHibernateState", () => {
  it("reads a countdown", () => {
    expect(
      parseIdleHibernateState({ on: true, idleMinutes: 15, countdownSeconds: 60, phase: "countdown", endsAt: 5000 }),
    ).toEqual({ on: true, idleMinutes: 15, countdownSeconds: 60, phase: { kind: "countdown", endsAt: 5000 } });
  });

  it("is waiting when on without a usable end time", () => {
    expect(parseIdleHibernateState({ on: true, phase: "countdown", endsAt: null }).phase).toEqual({ kind: "waiting" });
  });

  it("is off when off, whatever the phase says", () => {
    expect(parseIdleHibernateState({ on: false, phase: "countdown", endsAt: 5 }).phase).toEqual({ kind: "off" });
  });

  it("treats junk as off and keeps times in range", () => {
    expect(parseIdleHibernateState(null)).toEqual(IDLE_HIBERNATE_OFF);
    const wild = parseIdleHibernateState({ on: true, idleMinutes: 0, countdownSeconds: 99_999 });
    expect(wild.idleMinutes).toBe(IDLE_MINUTES_MIN);
    expect(wild.countdownSeconds).toBe(COUNTDOWN_SECONDS_MAX);
  });
});

describe("countdown text", () => {
  it("counts whole seconds up and never goes negative", () => {
    expect(secondsLeft(10_000, 9_001)).toBe(1);
    expect(secondsLeft(10_000, 11_000)).toBe(0);
  });

  it("formats minutes and seconds", () => {
    expect(formatCountdown(45)).toBe("0:45");
    expect(formatCountdown(120)).toBe("2:00");
    expect(formatDuration(60)).toBe("1 minute");
    expect(formatDuration(600)).toBe("10 minutes");
    expect(formatDuration(30)).toBe("30 seconds");
  });
});
