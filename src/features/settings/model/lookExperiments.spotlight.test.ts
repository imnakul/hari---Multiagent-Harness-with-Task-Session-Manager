// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const playCue = vi.fn();
vi.mock("./sounds", () => ({ playCue: (...args: unknown[]) => playCue(...args) }));
vi.mock("./appearance", () => ({
  applyAccentColor: vi.fn(),
  applyWallpaperPath: vi.fn(),
  isLightScheme: () => false,
  loadAccentColor: () => null,
  loadWallpaperEffect: () => null,
  loadWallpaperPath: () => null,
  syncNativeGlass: vi.fn(),
}));
vi.mock("../../../platform/tauri/fs", () => ({ listDir: vi.fn(async () => []) }));

import { saveLookExperiment } from "./lookExperimentFlags";
import { initLookExperiments } from "./lookExperiments";

function press(target: Element, button = 0): void {
  target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button }));
}

describe("Spotlight while writing: composer click sound (L-447)", () => {
  let field: HTMLTextAreaElement;

  beforeAll(() => {
    initLookExperiments();
    saveLookExperiment("spotlight", true);
  });

  beforeEach(() => {
    playCue.mockClear();
    document.body.innerHTML = `<div data-composer><textarea></textarea></div><textarea id="other"></textarea>`;
    const found = document.querySelector("[data-composer] textarea");
    if (!(found instanceof HTMLTextAreaElement)) throw new Error("no composer field");
    field = found;
  });

  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("plays the toggle click when the composer is clicked into", () => {
    press(field);
    expect(playCue).toHaveBeenCalledWith("switch");
  });

  it("stays quiet for clicks inside a focused composer, other fields and other buttons", () => {
    field.focus();
    press(field);
    const other = document.getElementById("other");
    if (!other) throw new Error("no other field");
    press(other);
    field.blur();
    press(field, 2);
    expect(playCue).not.toHaveBeenCalled();
  });
});

describe("slideshow order (L-448)", () => {
  it("never repeats the current picture in random order", async () => {
    const { nextSlideIndex } = await import("./lookExperiments");
    for (const roll of [0, 0.3, 0.6, 0.99]) {
      expect(nextSlideIndex(1, 3, true, () => roll)).not.toBe(1);
    }
    expect(nextSlideIndex(2, 3, false)).toBe(0);
    expect(nextSlideIndex(-1, 1, true)).toBe(0);
  });
});
