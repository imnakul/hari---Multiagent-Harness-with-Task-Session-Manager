import { describe, expect, it } from "vitest";
import { hexToHsv } from "../../../shared/lib/colorUtils";
import { dominantAccent } from "./wallpaperColour";

function pixels(colours: Array<[number, number, number, number]>): Uint8ClampedArray {
  const out = new Uint8ClampedArray(colours.length * 4);
  colours.forEach((rgb, index) => {
    const [r, g, b] = rgb;
    out.set([r, g, b, 255], index * 4);
  });
  return out;
}

function fill(count: number, colour: [number, number, number, number]) {
  return Array.from({ length: count }, () => colour);
}

describe("dominantAccent", () => {
  it("returns null for a grey image", () => {
    expect(dominantAccent(pixels(fill(64, [128, 128, 128, 255])))).toBeNull();
  });

  it("lets a colourful area beat a larger dark one", () => {
    const image = pixels([...fill(48, [20, 20, 30, 255]), ...fill(16, [30, 90, 230, 255])]);
    const accent = dominantAccent(image);
    expect(accent).not.toBeNull();
    const hue = hexToHsv(accent ?? "#000000").h;
    expect(hue).toBeGreaterThan(210);
    expect(hue).toBeLessThan(235);
  });

  it("skips transparent pixels", () => {
    const image = pixels(fill(16, [255, 0, 0, 255]));
    for (let index = 3; index < image.length; index += 4) image[index] = 0;
    expect(dominantAccent(image)).toBeNull();
  });
});
