import { expect, it } from "vitest";
import { SKILL_ICON_IDS, SKILL_TYPES, SKILL_TYPE_ICON } from "../model/skillTypes";
import { SKILL_ICONS, skillIconFor } from "./skillIcons";

it("has a drawing for every icon id the AI may answer with", () => {
  for (const id of SKILL_ICON_IDS) {
    expect(SKILL_ICONS[id]).toBeTruthy();
  }
  expect(Object.keys(SKILL_ICONS)).toHaveLength(SKILL_ICON_IDS.length);
});

it("prefers the user's icon, then the AI helper's, then the type's own", () => {
  const type = SKILL_TYPES[0];
  const fallback = SKILL_ICONS[SKILL_TYPE_ICON[type]];
  expect(skillIconFor("pr", { types: {}, icons: {}, auto: {} }, type)).toBe(fallback);
  expect(
    skillIconFor(
      "pr",
      { types: {}, icons: {}, auto: { pr: { type, icon: "wrench" } } },
      type,
    ),
  ).toBe(SKILL_ICONS.wrench);
  expect(
    skillIconFor(
      "pr",
      { types: {}, icons: { pr: "star" }, auto: { pr: { type, icon: "wrench" } } },
      type,
    ),
  ).toBe(SKILL_ICONS.star);
});

it("falls back to the type icon when a stored id is no longer known", () => {
  const type = SKILL_TYPES[1];
  expect(
    skillIconFor("pr", { types: {}, icons: { pr: "gone" }, auto: {} } as never, type),
  ).toBe(SKILL_ICONS[SKILL_TYPE_ICON[type]]);
});
