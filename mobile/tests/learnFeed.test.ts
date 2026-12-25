import { describe, expect, it } from "vitest";

import { feedStops } from "@/features/learn/feedStops";

describe("where the Terminology feed comes to rest", () => {
  it("stops at every card's top", () => {
    expect(feedStops(100, [500, 600, 600], 600)).toEqual([0, 100, 600, 1200]);
  });
  it("lets a card taller than the page be read to its end", () => {
    const stops = feedStops(100, [600, 700, 600], 600);
    expect(stops).toEqual([0, 100, 700, 724, 748, 772, 796, 800, 1400]);
  });
  it("has one stop at the top without anything above the cards", () => {
    expect(feedStops(0, [600, 600], 600)).toEqual([0, 600]);
  });
});
