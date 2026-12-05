import { expect, it } from "vitest";
import type { DiscoveredSkill } from "../../../platform/tauri/fs";
import {
  findSimilarSkills,
  guessSkillStep,
  similarGroupKey,
  skillStep,
  skillsContextThousands,
  type SkillStep,
} from "./skillSteps";

const REAL_NAMES: ReadonlyArray<readonly [string, SkillStep]> = [
  ["frontend-design", "design"],
  ["frontend-ui", "build"],
  ["spec-writing", "plan"],
  ["spec-implement", "plan"],
  ["testing", "ship"],
  ["diff-review", "review"],
  ["pr", "ship"],
  ["discuss", "think"],
  ["explain", "think"],
  ["taste", "design"],
  ["animation-vocabulary", "design"],
  ["improve-animations", "design"],
  ["api-integration", "build"],
  ["ai-integration", "build"],
  ["desktop-app", "build"],
  ["mobile-app", "build"],
  ["browser-extension", "build"],
  ["repo-setup", "plan"],
  ["find-skills", "tools"],
  ["google-dev-docs-style", "tools"],
  ["emil-design-eng", "design"],
];

it.each(REAL_NAMES)("puts %s in %s", (name, step) => {
  expect(guessSkillStep(name, "")).toBe(step);
});

it("checks the name before the description and falls back to Tools", () => {
  expect(guessSkillStep("mystery", "Use this to review a diff")).toBe("review");
  expect(guessSkillStep("frontend-design", "review everything")).toBe("design");
  expect(guessSkillStep("mystery", "does something")).toBe("tools");
  expect(guessSkillStep("improve", "")).toBe("tools");
});

it("lets a stored choice win over the guess", () => {
  const skill = { name: "testing", description: "" };
  expect(skillStep(skill, {})).toBe("ship");
  expect(skillStep(skill, { testing: "think" })).toBe("think");
});

const skill = (name: string, description = ""): DiscoveredSkill => ({
  name,
  description,
  path: `/${name}/SKILL.md`,
  scope: "user",
  source: "agents",
});

it("finds skills with the same job under different names", () => {
  const skills = [
    skill("code-review"),
    skill("diff-review"),
    skill("frontend-design"),
    skill("plugin:review"),
  ];
  expect(findSimilarSkills(skills, new Set())).toEqual([
    ["code-review", "diff-review"],
  ]);
  expect(
    findSimilarSkills(skills, new Set([similarGroupKey(["diff-review", "code-review"])])),
  ).toEqual([]);
});

it("matches a shared word start such as creat", () => {
  const skills = [skill("skill-creator", "create"), skill("agent-creating", "create")];
  expect(findSimilarSkills(skills, new Set())).toEqual([
    ["agent-creating", "skill-creator"],
  ]);
});

it("estimates the context the skills add", () => {
  expect(skillsContextThousands([{ name: "a".repeat(2000), description: "b".repeat(2000) }])).toBe(1);
  expect(skillsContextThousands([])).toBe(0);
});
