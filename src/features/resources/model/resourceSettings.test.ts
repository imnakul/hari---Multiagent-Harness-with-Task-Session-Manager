import { describe, expect, it } from "vitest";
import {
  cleanPushTimes,
  cleanTime,
  DEFAULT_ANALYSIS_SETTINGS,
  DEFAULT_RESOURCE_SETTINGS,
  normalizeCaptureShortcut,
  parseAnalysisSettings,
  duePushTime,
  nextPushTime,
  parseResourceSettings,
} from "./resourceSettings";

function local(day: number, hours: number, minutes = 0): number {
  return new Date(2026, 11, day, hours, minutes).getTime();
}

describe("resource settings (L-531)", () => {
  it("cleans times", () => {
    expect(cleanTime("9:5")).toBe("09:05");
    expect(cleanTime("24:00")).toBeNull();
    expect(
      cleanPushTimes(["21:00", "9:00", "09:00", "x", "11:00", "16:00"]),
    ).toEqual(["09:00", "11:00", "16:00"]);
  });

  it("parses with defaults", () => {
    expect(parseResourceSettings(null)).toEqual(DEFAULT_RESOURCE_SETTINGS);
    expect(
      parseResourceSettings({
        layout: "list",
        pushTimes: [],
        autoCommit: false,
      }),
    ).toMatchObject({
      layout: "list",
      pushTimes: [],
      autoCommit: false,
      captureShortcut: "Control+Option+KeyL",
    });
  });
});

describe("duePushTime", () => {
  const times = ["11:00", "16:00", "21:00"];

  it("is due once a time passes since the last push", () => {
    const now = local(15, 16, 5);
    expect(duePushTime(times, local(15, 11, 1), now)).toBe(local(15, 16));
    expect(duePushTime(times, local(15, 16, 1), now)).toBeNull();
  });

  it("catches up a missed time once, not per slot", () => {
    // Off from 10:00 yesterday until 12:00 today: one push now.
    const now = local(15, 12);
    expect(duePushTime(times, local(14, 10), now)).toBe(local(15, 11));
    expect(duePushTime(times, local(15, 12), now + 60_000)).toBeNull();
  });

  it("counts yesterday's last time before today's first", () => {
    expect(duePushTime(times, local(14, 20), local(15, 8))).toBe(local(14, 21));
  });

  it("is due at first use and never without times", () => {
    expect(duePushTime(times, undefined, local(15, 12))).toBe(local(15, 11));
    expect(duePushTime([], undefined, local(15, 12))).toBeNull();
  });

  it("names the next time", () => {
    expect(nextPushTime(times, local(15, 12))).toBe(local(15, 16));
    expect(nextPushTime(times, local(15, 22))).toBe(local(16, 11));
    expect(nextPushTime([], local(15, 22))).toBeNull();
  });
});

describe("capture shortcut (L-536)", () => {
  it("turns the old spelling into the Keybindings form", () => {
    expect(normalizeCaptureShortcut("Ctrl+Alt+L")).toBe("Control+Option+KeyL");
    expect(normalizeCaptureShortcut("alt+ctrl+7")).toBe("Control+Option+Digit7");
    expect(normalizeCaptureShortcut("Control+Option+KeyL")).toBe("Control+Option+KeyL");
    expect(normalizeCaptureShortcut("L")).toBeNull();
    expect(normalizeCaptureShortcut("Hyper+L")).toBeNull();
  });
});

describe("analysis settings (L-534)", () => {
  it("falls back to manual runs with safe values", () => {
    expect(parseAnalysisSettings(undefined)).toEqual(DEFAULT_ANALYSIS_SETTINGS);
    const parsed = parseAnalysisSettings({
      harness: "Bad Name!",
      when: "sometimes",
      idleMinutes: 999,
      times: ["9:00", "x"],
      types: ["repo", 3],
      autoNew: "yes",
    });
    expect(parsed).toMatchObject({
      harness: DEFAULT_ANALYSIS_SETTINGS.harness,
      when: "manual",
      idleMinutes: 240,
      times: ["09:00"],
      types: ["repo"],
      autoNew: false,
    });
    expect(parseAnalysisSettings({ when: "idle", idleMinutes: 0 })).toMatchObject({
      when: "idle",
      idleMinutes: 10,
    });
  });
});
