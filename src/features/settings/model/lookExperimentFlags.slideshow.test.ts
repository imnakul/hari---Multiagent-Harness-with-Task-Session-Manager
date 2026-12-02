// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import {
  GRAIN_STRENGTH_DEFAULT,
  loadGrainStrength,
  loadSlideshowSeconds,
  loadSlideshowShuffle,
  nearestSlideshowInterval,
  saveGrainStrength,
  saveSlideshowSettings,
  SLIDESHOW_SECONDS_DEFAULT,
} from "./lookExperimentFlags";

describe("slideshow and grain settings (L-448)", () => {
  beforeEach(() => localStorage.clear());

  it("offers seconds-level intervals and maps old minute values", () => {
    expect(loadSlideshowSeconds()).toBe(SLIDESHOW_SECONDS_DEFAULT);
    saveSlideshowSettings({ seconds: 15 });
    expect(loadSlideshowSeconds()).toBe(15);
    localStorage.clear();
    localStorage.setItem("monocode.fx.slideshowMinutes", "5");
    expect(loadSlideshowSeconds()).toBe(300);
    expect(nearestSlideshowInterval(40)).toBe(45);
  });

  it("shuffles by default", () => {
    expect(loadSlideshowShuffle()).toBe(true);
    saveSlideshowSettings({ shuffle: false });
    expect(loadSlideshowShuffle()).toBe(false);
  });

  it("keeps grain strength within 0–100", () => {
    expect(loadGrainStrength()).toBe(GRAIN_STRENGTH_DEFAULT);
    saveGrainStrength(140);
    expect(loadGrainStrength()).toBe(100);
    saveGrainStrength(0);
    expect(loadGrainStrength()).toBe(0);
  });
});
