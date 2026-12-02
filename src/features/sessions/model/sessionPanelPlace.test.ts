import { describe, expect, it } from "vitest";
import { forgetPanelPlaces, panelPlace, rememberPanelPlace } from "./sessionPanelPlace";

describe("session panel place", () => {
  it("starts at the top with nothing open", () => {
    expect(panelPlace("fresh", "tasks")).toEqual({ scrollTop: 0, openId: null });
  });

  it("keeps scroll and open item per chat and per tab", () => {
    rememberPanelPlace("a", "tasks", { scrollTop: 120 });
    rememberPanelPlace("a", "tasks", { openId: "t1" });
    rememberPanelPlace("a", "notes", { scrollTop: 40 });
    rememberPanelPlace("b", "tasks", { scrollTop: 7 });
    expect(panelPlace("a", "tasks")).toEqual({ scrollTop: 120, openId: "t1" });
    expect(panelPlace("a", "notes")).toEqual({ scrollTop: 40, openId: null });
    expect(panelPlace("b", "tasks").scrollTop).toBe(7);
  });

  it("can be forgotten", () => {
    rememberPanelPlace("c", "notes", { openId: "n1" });
    forgetPanelPlaces("c");
    expect(panelPlace("c", "notes").openId).toBeNull();
  });
});
