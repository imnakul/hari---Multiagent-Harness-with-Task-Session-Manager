import { describe, expect, it, vi } from "vitest";

vi.mock("expo-sqlite/kv-store", () => ({
  default: { getItemSync: vi.fn(() => null), setItem: vi.fn(() => Promise.resolve()) },
}));
vi.mock("react-native", () => ({
  StyleSheet: { create: (styles: unknown) => styles },
  useColorScheme: () => "dark",
}));

import { catalogFrom, iconWords, searchIcons } from "@/features/tabs/hugeCatalog";
import {
  firstGrapheme,
  parseIconSvg,
  parsePlaceIcons,
  PLACE_ICON_NAMES,
  withColor,
  withoutIcons,
} from "@/features/tabs/placeIcons";

const SVG = [["path", { d: "M1 1h2", stroke: "currentColor", strokeWidth: 1.5 }]] as const;

describe("placeIcons (AC-16)", () => {
  it("offers 24 icons", () => {
    expect(new Set(PLACE_ICON_NAMES).size).toBe(24);
  });
  it("drops unknown icon names and malformed entries", () => {
    const icons = parsePlaceIcons(
      JSON.stringify({
        a: { kind: "icon", name: "folder" },
        b: { kind: "icon", name: "not-an-icon" },
        c: { kind: "emoji", text: "" },
        d: 4,
      }),
    );
    expect(icons).toEqual({ a: { kind: "icon", name: "folder" } });
  });
  it("keeps one grapheme of an emoji", () => {
    expect(firstGrapheme("  🚀🚀 ")).toBe("🚀");
    expect(firstGrapheme("")).toBe("");
    expect(parsePlaceIcons(JSON.stringify({ a: { kind: "emoji", text: "🎉x" } })).a).toEqual({
      kind: "emoji",
      text: "🎉",
    });
  });
  it("keeps a Hugeicon with its drawing and a known colour (L-425)", () => {
    const icons = parsePlaceIcons(
      JSON.stringify({
        a: { kind: "huge", name: "RocketIcon", svg: SVG, color: "teal" },
        b: { kind: "huge", name: "RocketIcon", svg: SVG, color: "plaid" },
        c: { kind: "huge", name: "RocketIcon", svg: [["path", { d: {} }]] },
        d: { kind: "huge", name: "", svg: SVG },
        e: { kind: "icon", name: "folder", color: "red" },
      }),
    );
    expect(icons).toEqual({
      a: { kind: "huge", name: "RocketIcon", svg: SVG, color: "teal" },
      b: { kind: "huge", name: "RocketIcon", svg: SVG },
      e: { kind: "icon", name: "folder", color: "red" },
    });
  });
  it("refuses drawings that aren't Hugeicons' shape", () => {
    expect(parseIconSvg([])).toBeUndefined();
    expect(parseIconSvg([["path"]])).toBeUndefined();
    expect(parseIconSvg(Array.from({ length: 65 }, () => SVG[0]))).toBeUndefined();
    expect(parseIconSvg(SVG)).toEqual(SVG);
  });
  it("recolours icons, never an emoji", () => {
    expect(withColor({ kind: "icon", name: "folder" }, "pink")).toEqual({ kind: "icon", name: "folder", color: "pink" });
    expect(withColor({ kind: "icon", name: "folder", color: "pink" }, undefined)).toEqual({ kind: "icon", name: "folder" });
    expect(withColor({ kind: "emoji", text: "x" }, "pink")).toEqual({ kind: "emoji", text: "x" });
  });
  it("returns nothing for corrupt JSON", () => {
    expect(parsePlaceIcons("{bad")).toEqual({});
    expect(parsePlaceIcons(null)).toEqual({});
  });
  it("removes keys, and returns the same map when none was there", () => {
    const icons = { a: { kind: "emoji", text: "x" } as const };
    expect(withoutIcons(icons, ["a"])).toEqual({});
    expect(withoutIcons(icons, ["z"])).toBe(icons);
  });
});

describe("Hugeicons catalog (L-425)", () => {
  it("splits export names into words", () => {
    expect(iconWords("AiBrain02Icon")).toBe("ai brain 02");
    expect(iconWords("Folder01Icon")).toBe("folder 01");
    expect(iconWords("HTMLFileIcon")).toBe("html file");
  });
  it("keeps one …Icon entry per drawing, sorted", () => {
    const rocket = [["path", { d: "r" }]];
    const apple = [["path", { d: "a" }]];
    const icons = catalogFrom({ RocketIcon: rocket, RocketFreeIcons: rocket, Rocket01Icon: rocket, AppleIcon: apple, default: 3 });
    expect(icons.map((icon) => icon.name)).toEqual(["AppleIcon", "RocketIcon"]);
  });
  it("matches every typed word at a word's start", () => {
    const icons = catalogFrom({ AiBrain02Icon: [["a", {}]], BrainIcon: [["b", {}]], RainIcon: [["c", {}]] });
    expect(searchIcons(icons, "brain").map((icon) => icon.name)).toEqual(["AiBrain02Icon", "BrainIcon"]);
    expect(searchIcons(icons, "ai br").map((icon) => icon.name)).toEqual(["AiBrain02Icon"]);
    expect(searchIcons(icons, "  ")).toBe(icons);
  });
});
