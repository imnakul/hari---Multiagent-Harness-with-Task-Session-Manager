// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({
  convertFileSrc: (path: string) => path,
  invoke: vi.fn().mockResolvedValue(undefined),
}));
import {
  applyWindowGlassAreaTints,
  applyWindowGlassStrength,
  loadWindowGlassAreas,
  matchWindowGlassPreset,
  normalizeWindowGlassAreas,
  saveWindowGlassAreas,
  WINDOW_GLASS_AREAS_FOLLOW,
  WINDOW_GLASS_PRESETS,
} from "./appearance";

const prop = (name: string) =>
  document.documentElement.style.getPropertyValue(name);
const tint = (area: string) =>
  document.documentElement.style.getPropertyValue(`--window-glass-tint-${area}`);

describe("Glass strength by area (L-483)", () => {
  afterEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("style");
    document.documentElement.className = "";
  });

  it("blurs the wallpaper to the weakest area and adds blur only to frostier areas", () => {
    applyWindowGlassAreaTints(40, { sidebar: 70, main: 10, cards: null });
    expect(prop("--window-wallpaper-blur")).toBe("4px");
    expect(prop("--window-glass-blur-sidebar")).toBe("22px");
    expect(prop("--window-glass-blur-main")).toBe("0px");
    expect(prop("--window-glass-blur-cards")).toBe("11px");
    const classes = document.documentElement.classList;
    expect(classes.contains("glass-blur-sidebar")).toBe(true);
    expect(classes.contains("glass-blur-main")).toBe(false);
    expect(classes.contains("glass-blur-cards")).toBe(true);
  });

  it("keeps one shared wallpaper blur and no area blur while every area follows", () => {
    applyWindowGlassStrength(50);
    expect(prop("--window-wallpaper-blur")).toBe("18px");
    expect(document.documentElement.className).not.toContain("glass-blur-");
  });

  it("follows the main slider everywhere until an area is moved", () => {
    expect(loadWindowGlassAreas()).toEqual(WINDOW_GLASS_AREAS_FOLLOW);
    applyWindowGlassStrength(50);
    expect(tint("sidebar")).toBe("15%");
    expect(tint("main")).toBe("15%");
    expect(tint("cards")).toBe("15%");
  });

  it("keeps an area's own strength when the main slider moves", () => {
    saveWindowGlassAreas({ sidebar: 80, main: null, cards: null });
    applyWindowGlassStrength(20);
    expect(tint("sidebar")).toBe("24%");
    expect(tint("main")).toBe("6%");
    applyWindowGlassStrength(100);
    expect(tint("sidebar")).toBe("24%");
    expect(tint("main")).toBe("30%");
  });

  it("clamps stored values and drops junk", () => {
    expect(normalizeWindowGlassAreas({ sidebar: 140, main: "x", cards: -4 })).toEqual({
      sidebar: 100,
      main: null,
      cards: 0,
    });
    localStorage.setItem("monocode.windowGlassAreas.v1", "{not json");
    expect(loadWindowGlassAreas()).toEqual(WINDOW_GLASS_AREAS_FOLLOW);
  });

  it("forgets the setting when every area follows again", () => {
    saveWindowGlassAreas({ sidebar: 10, main: null, cards: null });
    expect(localStorage.getItem("monocode.windowGlassAreas.v1")).not.toBeNull();
    saveWindowGlassAreas(WINDOW_GLASS_AREAS_FOLLOW);
    expect(localStorage.getItem("monocode.windowGlassAreas.v1")).toBeNull();
  });

  it("names the preset the areas match, or none for a custom mix", () => {
    expect(matchWindowGlassPreset(WINDOW_GLASS_AREAS_FOLLOW)).toBe("even");
    expect(matchWindowGlassPreset(WINDOW_GLASS_PRESETS["frosted-sidebar"])).toBe(
      "frosted-sidebar",
    );
    expect(matchWindowGlassPreset({ sidebar: 1, main: null, cards: null })).toBeNull();
    applyWindowGlassAreaTints(0, WINDOW_GLASS_PRESETS["frosted-main"]);
    expect(tint("main")).toBe("18%");
  });
});
