import { describe, expect, it } from "vitest";
import { attachmentStackLayout } from "./AttachmentChip";

describe("attachmentStackLayout (L-513)", () => {
  it("puts the first card in front and lowest, the ones behind right and up", () => {
    expect(attachmentStackLayout(2)).toEqual({
      cards: [
        { left: 0, top: 6, z: 2 },
        { left: 18, top: 0, z: 1 },
      ],
      hidden: 0,
    });
  });

  it("draws at most three cards and counts the rest", () => {
    const layout = attachmentStackLayout(7);
    expect(layout.cards).toHaveLength(3);
    expect(layout.cards[0]).toEqual({ left: 0, top: 12, z: 3 });
    expect(layout.hidden).toBe(4);
  });
});
