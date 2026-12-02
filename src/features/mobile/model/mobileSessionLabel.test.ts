import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ showLabels: true, labels: new Map<string, string>() }));
vi.mock("../../settings/model/settings", async (original) => ({
  ...(await original<typeof import("../../settings/model/settings")>()),
  loadSessionLabels: () => state.showLabels,
}));
vi.mock("../../sessions/model/sessionMetadata", async (original) => ({
  ...(await original<typeof import("../../sessions/model/sessionMetadata")>()),
  getSessionMetadata: (id: string) => {
    const label = state.labels.get(id);
    return label === undefined ? null : { sessionId: id, label, notes: "", updatedAt: 0 };
  },
}));

import { mobileSessionLabel } from "./mobileWorkspace";

describe("session labels on the phone (L-450)", () => {
  beforeEach(() => {
    state.showLabels = true;
    state.labels = new Map([
      ["named", "Windows blur"],
      ["notes-only", ""],
    ]);
  });

  it("sends a chat's label so Hari shows it in the accent", () => {
    expect(mobileSessionLabel("named")).toEqual({ label: "Windows blur" });
    expect(mobileSessionLabel("notes-only")).toEqual({});
    expect(mobileSessionLabel("plain")).toEqual({});
  });

  it("sends none while Show label where available is off", () => {
    state.showLabels = false;
    expect(mobileSessionLabel("named")).toEqual({});
  });
});
