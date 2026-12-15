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

describe("Spotlight while writing: when the sidebars dim (L-462)", () => {
  let field: HTMLTextAreaElement;
  const isOn = () => document.documentElement.classList.contains("fx-spotlight-on");

  function type(text: string, key = "a"): void {
    field.value = text;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key }));
  }

  beforeAll(() => {
    initLookExperiments();
    saveLookExperiment("spotlight", true);
  });

  beforeEach(() => {
    document.documentElement.classList.remove("fx-spotlight-on");
    document.body.innerHTML = `<div data-composer><textarea></textarea></div><button id="away">x</button>`;
    const found = document.querySelector("[data-composer] textarea");
    if (!(found instanceof HTMLTextAreaElement)) throw new Error("no composer field");
    field = found;
  });

  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("dims on the click into an empty composer, before any typing", () => {
    press(field);
    expect(isOn()).toBe(true);
  });

  it("dims on the first typed character when the composer was focused for you", () => {
    field.focus();
    expect(isOn()).toBe(false);
    type("h");
    expect(isOn()).toBe(true);
  });

  it("comes back when the prompt is sent (field cleared from script)", () => {
    press(field);
    field.focus();
    type("hello");
    field.value = "";
    field.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: "Enter" }));
    expect(isOn()).toBe(false);
  });

  it("comes back when focus leaves the composer", () => {
    press(field);
    field.focus();
    document.getElementById("away")?.focus();
    expect(isOn()).toBe(false);
  });

  it("ignores right clicks and clicks elsewhere", () => {
    press(field, 2);
    const away = document.getElementById("away");
    if (!away) throw new Error("no button");
    press(away);
    expect(isOn()).toBe(false);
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

describe("where each look switch lives (L-463)", () => {
  it("keeps Words ease in, Centre chat (L-518) and Finish moments in Experimentation", async () => {
    const { lookExperimentsIn } = await import("./lookExperimentFlags");
    expect(lookExperimentsIn("experiment").map(({ key }) => key)).toEqual([
      "wordBlur",
      "centreChat",
      "finishMoments",
    ]);
    expect(lookExperimentsIn("wallpaper").map(({ key }) => key)).toEqual([
      "wallpaperDrift",
      "wallpaperSlideshow",
      "wallpaperAccent",
    ]);
  });
});
