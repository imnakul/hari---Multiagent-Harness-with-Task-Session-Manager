import { afterEach, describe, expect, it } from "vitest";
import {
  analysisItemOf,
  analysisProgressLabel,
  analysisStatusOf,
  dropFromAnalysis,
  enqueueAnalysis,
  finishAnalysis,
  getAnalysisQueue,
  onAnalysisStop,
  resetAnalysisQueue,
  setAnalysisRun,
  stopAnalysis,
  takeNextAnalysis,
} from "./resourceAnalysis";

afterEach(() => resetAnalysisQueue());

describe("analysis queue (L-534)", () => {
  it("counts a batch as '1 of N' and moves through it", () => {
    expect(enqueueAnalysis(["a", "b", "c"])).toBe(3);
    expect(analysisProgressLabel(getAnalysisQueue())).toBe("Analysing 1 of 3");
    expect(takeNextAnalysis()).toBe("a");
    expect(analysisStatusOf("a")).toBe("running");
    expect(analysisStatusOf("b")).toBe("queued");
    // Only one at a time.
    expect(takeNextAnalysis()).toBeNull();
    finishAnalysis("a", "done");
    expect(analysisProgressLabel(getAnalysisQueue())).toBe("Analysing 2 of 3");
    takeNextAnalysis();
    finishAnalysis("b", "failed");
    expect(getAnalysisQueue().failed).toBe(1);
    takeNextAnalysis();
    finishAnalysis("c", "done");
    // The batch ends and the counter starts over.
    expect(getAnalysisQueue()).toMatchObject({ total: 0, finished: 0, currentId: null });
    expect(analysisProgressLabel(getAnalysisQueue())).toBe("");
  });

  it("skips items already queued or running, and grows a running batch", () => {
    enqueueAnalysis(["a", "b"]);
    takeNextAnalysis();
    expect(enqueueAnalysis(["a", "b", "c"])).toBe(1);
    expect(getAnalysisQueue().total).toBe(3);
  });

  it("stop empties the queue and tells the runner", () => {
    let stopped = 0;
    const off = onAnalysisStop(() => stopped++);
    enqueueAnalysis(["a", "b", "c"]);
    takeNextAnalysis();
    stopAnalysis();
    expect(stopped).toBe(1);
    expect(getAnalysisQueue()).toMatchObject({ queue: [], currentId: "a", total: 1 });
    finishAnalysis("a", "stopped");
    expect(getAnalysisQueue().total).toBe(0);
    off();
  });

  it("drops a deleted item from the queue", () => {
    enqueueAnalysis(["a", "b"]);
    dropFromAnalysis("b");
    expect(getAnalysisQueue()).toMatchObject({ queue: ["a"], total: 1 });
    dropFromAnalysis("zzz");
    expect(getAnalysisQueue().total).toBe(1);
  });

  it("ignores a finish for an item that is not running", () => {
    enqueueAnalysis(["a"]);
    finishAnalysis("a", "done");
    expect(getAnalysisQueue().queue).toEqual(["a"]);
  });

  it("lets only the hidden analysis session touch its item", () => {
    setAnalysisRun({ itemId: "a", sessionId: "s1", provider: "claude", startedAt: 1 });
    expect(analysisItemOf("s1")).toBe("a");
    expect(analysisItemOf("s2")).toBeNull();
  });
});
