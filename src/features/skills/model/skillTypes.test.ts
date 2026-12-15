import { expect, it } from "vitest";
import type { DiscoveredSkill } from "../../../platform/tauri/fs";
import {
  EMPTY_SKILL_TYPES,
  SKILL_ICON_IDS,
  SKILL_TYPES,
  SKILL_TYPE_ICON,
  findSimilarSkills,
  guessSkillType,
  isSkillIconId,
  isSkillType,
  similarGroupKey,
  skillType,
  skillTypeIsMine,
  skillsContextThousands,
  type SkillType,
} from "./skillTypes";

const REAL_NAMES: ReadonlyArray<readonly [string, SkillType]> = [
  ["frontend-design", "frontend"],
  ["frontend-ui", "frontend"],
  ["taste", "frontend"],
  ["emil-design-eng", "frontend"],
  ["animation-vocabulary", "motion"],
  ["improve-animations", "motion"],
  ["find-animation-opportunities", "motion"],
  ["spec-writing", "plan"],
  ["spec-implement", "plan"],
  ["repo-setup", "plan"],
  ["discuss", "plan"],
  ["testing", "review"],
  ["diff-review", "review"],
  ["code-review", "review"],
  ["security-review", "review"],
  ["pr", "git"],
  ["explain", "explore"],
  ["find-skills", "explore"],
  ["deep-research", "explore"],
  ["google-dev-docs-style", "writing"],
  ["desktop-app", "platform"],
  ["mobile-app", "platform"],
  ["browser-extension", "platform"],
  ["api-integration", "backend"],
  ["ai-integration", "backend"],
  ["page-mascot", "general"],
];

it.each(REAL_NAMES)("puts %s in %s", (name, type) => {
  expect(guessSkillType(name, "")).toBe(type);
});

it("checks the name before the description and falls back to General", () => {
  expect(guessSkillType("mystery", "Use this to review a diff")).toBe("review");
  expect(guessSkillType("frontend-design", "review everything")).toBe("frontend");
  expect(guessSkillType("mystery", "does something")).toBe("general");
  expect(guessSkillType("improve", "")).toBe("general");
});

it("prefers the user's choice, then the AI helper's, then the guess", () => {
  const skill = { name: "testing", description: "" };
  expect(skillType(skill, EMPTY_SKILL_TYPES)).toBe("review");
  expect(
    skillType(skill, { ...EMPTY_SKILL_TYPES, auto: { testing: { type: "git" } } }),
  ).toBe("git");
  expect(
    skillType(skill, {
      types: { testing: "motion" },
      icons: {},
      auto: { testing: { type: "git" } },
    }),
  ).toBe("motion");
});

it("knows which types the user set by hand", () => {
  const store = {
    types: { pr: "git" as SkillType },
    icons: {},
    auto: { testing: { type: "review" as SkillType } },
  };
  expect(skillTypeIsMine("pr", store)).toBe(true);
  expect(skillTypeIsMine("testing", store)).toBe(false);
});

it("refuses a type or icon id it does not know", () => {
  expect(isSkillType("git")).toBe(true);
  expect(isSkillType("ship")).toBe(false);
  expect(isSkillType(3)).toBe(false);
  expect(isSkillIconId("git-pull-request")).toBe(true);
  expect(isSkillIconId("Git_Pull")).toBe(false);
});

it("gives every type an icon from the closed set", () => {
  for (const type of SKILL_TYPES) {
    expect(SKILL_ICON_IDS).toContain(SKILL_TYPE_ICON[type]);
  }
  expect(new Set(SKILL_ICON_IDS).size).toBe(SKILL_ICON_IDS.length);
});

const skill = (name: string, description = ""): DiscoveredSkill => ({
  name,
  description,
  path: `/${name}/SKILL.md`,
  scope: "user",
  source: "agents",
});

it("finds the same skill written two ways", () => {
  const skills = [
    skill("spec-writing"),
    skill("Spec_Writing"),
    skill("frontend-design"),
    skill("plugin:review"),
  ];
  expect(findSimilarSkills(skills, new Set())).toEqual([
    ["Spec_Writing", "spec-writing"],
  ]);
  expect(
    findSimilarSkills(skills, new Set([similarGroupKey(["spec-writing", "Spec_Writing"])])),
  ).toEqual([]);
});

it("leaves skills that only start alike alone", () => {
  const skills = [
    skill("animate", "animate"),
    skill("animation-vocabulary", "animate"),
    skill("ai-integration", "integrate"),
    skill("api-integration", "integrate"),
    skill("code-review"),
    skill("diff-review"),
  ];
  expect(findSimilarSkills(skills, new Set())).toEqual([]);
});
it("estimates the context the skills add", () => {
  expect(skillsContextThousands([{ name: "a".repeat(2000), description: "b".repeat(2000) }])).toBe(1);
  expect(skillsContextThousands([])).toBe(0);
});
