// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import {
  forgetVisualContext,
  loadVisualDefault,
  recordVisualContext,
  saveVisualDefault,
  visualContextDue,
  visualContextReceipt,
  visualModeContext,
  type VisualMode,
} from "./visualAnswers";

const due = (mode: VisualMode, provider?: string): string | null =>
  visualContextDue(mode, visualContextReceipt("s1"), provider);

describe("visual answers context", () => {
  beforeEach(() => localStorage.clear());

  it("is due until a turn carries it, then not due in the same native session", () => {
    expect(due("auto")).toBe(visualModeContext("auto"));
    recordVisualContext("s1", undefined, "auto");
    expect(due("auto", "native-1")).toBeNull();
    recordVisualContext("s1", "native-1", "auto");
    expect(due("auto", "native-1")).toBeNull();
  });

  it("is due again in full after a new native session or a compaction", () => {
    recordVisualContext("s1", "native-1", "on");
    expect(due("on", "native-2")).toBe(visualModeContext("on"));
    forgetVisualContext("s1");
    expect(due("on", "native-1")).toBe(visualModeContext("on"));
  });

  it("tells a mode change in a line, without the whole guide again", () => {
    recordVisualContext("s1", "native-1", "auto");
    const off = due("off", "native-1");
    expect(off).toContain("turned visual answers off");
    expect(due("on", "native-1")).toContain("generously");
    expect(due("on", "native-1")).not.toContain("Components:");
    recordVisualContext("s1", "native-1", "off");
    expect(due("off", "native-1")).toBeNull();
  });

  it("says nothing when off and the agent was never told", () => {
    expect(due("off")).toBeNull();
    recordVisualContext("s1", "native-1", "on");
    expect(due("off", "native-2")).toBeNull();
  });

  it("reads receipts from before there were modes as on", () => {
    localStorage.setItem("monocode.visualContext", '{"s1":{"provider":"native-1"}}');
    expect(due("on", "native-1")).toBeNull();
  });

  it("ignores a damaged store", () => {
    localStorage.setItem("monocode.visualContext", "[1,2]");
    expect(visualContextReceipt("s1")).toBeUndefined();
  });

  it("starts new chats on Auto until the setting changes", () => {
    expect(loadVisualDefault()).toBe("auto");
    saveVisualDefault("off");
    expect(loadVisualDefault()).toBe("off");
  });

  it("stays short, since it rides along with a user turn", () => {
    // About 650 tokens today, sent once per native session.
    expect(visualModeContext("on").length).toBeLessThan(2800);
    expect(visualModeContext("auto").length).toBeLessThan(2800);
  });
});
