// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import {
  forgetVisualContext,
  recordVisualContext,
  visualContextDue,
  visualContextReceipt,
  visualModeContext,
} from "./visualAnswers";

describe("visual answers context", () => {
  beforeEach(() => localStorage.clear());

  it("is due until a turn carries it, then not due in the same native session", () => {
    expect(visualContextDue(visualContextReceipt("s1"), undefined)).toBe(true);
    recordVisualContext("s1", undefined);
    expect(visualContextDue(visualContextReceipt("s1"), "native-1")).toBe(false);
    recordVisualContext("s1", "native-1");
    expect(visualContextDue(visualContextReceipt("s1"), "native-1")).toBe(false);
  });

  it("is due again after a new native session, a compaction or switching on", () => {
    recordVisualContext("s1", "native-1");
    expect(visualContextDue(visualContextReceipt("s1"), "native-2")).toBe(true);
    forgetVisualContext("s1");
    expect(visualContextDue(visualContextReceipt("s1"), "native-1")).toBe(true);
  });

  it("ignores a damaged store", () => {
    localStorage.setItem("monocode.visualContext", "[1,2]");
    expect(visualContextReceipt("s1")).toBeUndefined();
  });

  it("stays short, since it rides along with a user turn", () => {
    // About 550 tokens today, sent once per native session.
    expect(visualModeContext().length).toBeLessThan(2600);
  });
});
