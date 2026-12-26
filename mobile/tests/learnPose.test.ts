import { describe, expect, it } from "vitest";

import { poseAt } from "@/features/learn/poseAt";
import type { Pose } from "@/features/learn/shared/cards/scene";

const still: Pose = [9, 9, 1, 1];
const frames: Pose[] = [
  [0, 0, 1, 0],
  [10, 0, 1, 1],
];

describe("where a moving part of a picture is", () => {
  it("is between two frames", () => {
    expect(poseAt(frames, still, 0.5)).toEqual([5, 0, 1, 0.5]);
    expect(poseAt(frames, still, 1)).toEqual([10, 0, 1, 1]);
  });
  // Reading a frame that isn't there closed the app while scrolling (L-571).
  it.each([-0.01, 1.4, 99, Number.NaN, Number.POSITIVE_INFINITY])("never leaves the loop at %s", (at) => {
    expect(poseAt(frames, still, at).every(Number.isFinite)).toBe(true);
  });
  it("rests without enough frames", () => {
    expect(poseAt([], still, 0)).toEqual(still);
    expect(poseAt([frames[0]], still, 0)).toEqual(still);
  });
});
