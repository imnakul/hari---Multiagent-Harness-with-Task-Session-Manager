import { expect, it } from "vitest";
import { centreShift } from "./centreShift";

it("moves the column to the window's centre when it fits in the pane", () => {
  // want = 800 - (300 + 650) = -150; room = (1300 - 896) / 2 = 202.
  expect(centreShift({ paneLeft: 300, paneWidth: 1300, windowWidth: 1600 })).toBe(-150);
  // want = 750 - 800 = -50; room = 52.
  expect(centreShift({ paneLeft: 300, paneWidth: 1000, windowWidth: 1500 })).toBe(-50);
});

it("falls back to the pane's centre when the shift would push the column out", () => {
  // want = 700 - 775 = -75; room = 27.
  expect(centreShift({ paneLeft: 300, paneWidth: 950, windowWidth: 1400 })).toBe(0);
  // A pane narrower than the column has no room at all.
  expect(centreShift({ paneLeft: 100, paneWidth: 800, windowWidth: 1000 })).toBe(0);
});

it("returns 0 before anything is measured", () => {
  expect(centreShift({ paneLeft: 0, paneWidth: 0, windowWidth: 1600 })).toBe(0);
});
