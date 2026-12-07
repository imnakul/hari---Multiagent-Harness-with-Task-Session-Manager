// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import {
  areaField,
  GLASS_POINTS_FOLLOW,
  GLASS_SCREEN_PRESETS,
  glassLevels,
  glassMaskAlphas,
  loadGlassMode,
  loadGlassPoints,
  matchGlassScreenPreset,
  normalizeGlassPoints,
  saveGlassMode,
  saveGlassPoints,
  screenField,
  subscribeGlassChange,
} from "./glassField";

const at = (field: ReturnType<typeof screenField>, col: number, row: number) =>
  field.values[row * field.cols + col];

describe("glass field (L-483)", () => {
  afterEach(() => localStorage.clear());

  it("stores the mode and points, and forgets points when all follow", () => {
    expect(loadGlassMode()).toBe("area");
    let calls = 0;
    const stop = subscribeGlassChange(() => (calls += 1));
    saveGlassMode("screen");
    saveGlassPoints(GLASS_SCREEN_PRESETS["frosted-top"]);
    stop();
    expect(calls).toBe(2);
    expect(loadGlassMode()).toBe("screen");
    expect(matchGlassScreenPreset(loadGlassPoints())).toBe("frosted-top");
    saveGlassPoints(GLASS_POINTS_FOLLOW);
    expect(localStorage.getItem("monocode.windowGlassPoints.v1")).toBeNull();
    expect(normalizeGlassPoints({ topLeft: 300, topMiddle: "x" }).topLeft).toBe(100);
  });

  it("hits each point exactly and blends smoothly between them", () => {
    const points = {
      topLeft: 80,
      topMiddle: 20,
      topRight: 80,
      bottomLeft: 0,
      bottomMiddle: 0,
      bottomRight: 0,
    };
    const field = screenField(points, 9, 5);
    expect(at(field, 0, 0)).toBeCloseTo(80);
    expect(at(field, 4, 0)).toBeCloseTo(20);
    expect(at(field, 8, 4)).toBeCloseTo(0);
    // Halfway down, halfway between top-left and bottom-left.
    expect(at(field, 0, 2)).toBeCloseTo(40);
    // Monotonic from the top-left corner to the top middle: no steps back.
    for (let col = 1; col <= 4; col += 1) {
      expect(at(field, col, 0)).toBeLessThanOrEqual(at(field, col - 1, 0));
    }
  });

  it("fades an area's edge into its neighbour instead of a straight cut", () => {
    // Sidebar on the left fifth at 80 over a background of 0.
    const field = areaField(
      0,
      [{ box: { left: 0, top: 0, right: 0.2, bottom: 1 }, strength: 80 }],
      51,
      11,
      0.1,
      0.6,
    );
    const row = 5;
    expect(at(field, 0, row)).toBeCloseTo(80); // deep inside
    expect(at(field, 50, row)).toBeCloseTo(0); // far outside
    expect(at(field, 10, row)).toBeCloseTo(40, 0); // on the edge: halfway
    const inFade = [8, 9, 11, 12].map((col) => at(field, col, row));
    for (const value of inFade) {
      expect(value).toBeGreaterThan(0.5);
      expect(value).toBeLessThan(79.5);
    }
  });

  it("crossfades the blurred copies across the strength range", () => {
    const field = { cols: 3, rows: 1, values: new Float32Array([10, 40, 70]) };
    const levels = glassLevels(field);
    expect(levels).toEqual({ low: 10, mid: 40, high: 70 });
    const alphas = glassMaskAlphas(field, levels);
    expect(Array.from(alphas.mid)).toEqual([0, 1, 1]);
    expect(Array.from(alphas.high)).toEqual([0, 0, 1]);
    expect(alphas.tint[2]).toBeCloseTo(0.21);
  });
});
