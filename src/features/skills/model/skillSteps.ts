import type { DiscoveredSkill } from "../../../platform/tauri/fs";

/** The seven columns of the "By step" view. */
export const SKILL_STEPS = [
  "think",
  "plan",
  "build",
  "design",
  "review",
  "ship",
  "tools",
] as const;

export type SkillStep = (typeof SKILL_STEPS)[number];

export const SKILL_STEP_LABELS: Record<SkillStep, string> = {
  think: "Think",
  plan: "Plan",
  build: "Build",
  design: "Design",
  review: "Review",
  ship: "Ship",
  tools: "Tools",
};

export function isSkillStep(value: unknown): value is SkillStep {
  return (
    typeof value === "string" && (SKILL_STEPS as readonly string[]).includes(value)
  );
}

/** First match wins, so the order here is the order the spec asks for. */
const KEYWORDS: ReadonlyArray<readonly [SkillStep, readonly string[]]> = [
  ["review", ["review", "audit", "check", "lint", "verify"]],
  ["ship", ["pr", "release", "ship", "deploy", "commit", "test"]],
  ["plan", ["spec", "plan", "prd", "roadmap", "setup"]],
  ["think", ["discuss", "explain", "brainstorm", "grill", "research", "ask"]],
  [
    "design",
    ["design", "animation", "motion", "ui-ux", "taste", "look", "theme"],
  ],
  [
    "build",
    ["integration", "app", "frontend", "backend", "api", "build", "extension"],
  ],
];

function matches(text: string, keyword: string): boolean {
  if (keyword.includes("-")) return text.includes(keyword);
  // A word is the keyword, or starts with it when the keyword is long enough
  // not to match by accident ("test" in "testing", but "pr" only as "pr").
  return text
    .split(/[^a-z0-9]+/)
    .some(
      (word) =>
        word === keyword || (keyword.length >= 4 && word.startsWith(keyword)),
    );
}

/** A skill's step from its name, then its description. Unknown means Tools. */
export function guessSkillStep(name: string, description: string): SkillStep {
  for (const text of [name.toLowerCase(), description.toLowerCase()]) {
    for (const [step, keywords] of KEYWORDS) {
      if (keywords.some((keyword) => matches(text, keyword))) return step;
    }
  }
  return "tools";
}

/** The step to show: the user's stored choice wins over the guess. */
export function skillStep(
  skill: Pick<DiscoveredSkill, "name" | "description">,
  stored: Readonly<Record<string, SkillStep>>,
): SkillStep {
  return stored[skill.name] ?? guessSkillStep(skill.name, skill.description);
}

const GENERIC_TOKENS = new Set([
  "skill",
  "skills",
  "the",
  "and",
  "for",
  "best",
  "practices",
  "guide",
  "tool",
  "codex",
  "claude",
]);
const SHARED_PREFIX = 5;

function tokensOf(name: string): string[] {
  return name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3 && !GENERIC_TOKENS.has(token));
}

function sharesToken(a: readonly string[], b: readonly string[]): boolean {
  return a.some((left) =>
    b.some((right) => {
      if (left === right) return true;
      let common = 0;
      while (
        common < left.length &&
        common < right.length &&
        left[common] === right[common]
      ) {
        common += 1;
      }
      return common >= SHARED_PREFIX;
    }),
  );
}

/** Key a "Keep all" choice is remembered under. */
export function similarGroupKey(names: readonly string[]): string {
  return [...names].sort().join("|");
}

/**
 * Groups of skills that do the same job under different names: same guessed
 * step and a shared name token (or a shared 5-letter start such as `creat`).
 * Plugin skills are left out, and groups the user kept as they are stay out.
 */
export function findSimilarSkills(
  skills: readonly DiscoveredSkill[],
  dismissed: ReadonlySet<string>,
): string[][] {
  const own = skills.filter((skill) => !skill.name.includes(":"));
  const parent = own.map((_, index) => index);
  const find = (index: number): number => {
    let root = index;
    while (parent[root] !== root) root = parent[root];
    return root;
  };
  const tokens = own.map((skill) => tokensOf(skill.name));
  const steps = own.map((skill) => guessSkillStep(skill.name, skill.description));
  for (let a = 0; a < own.length; a += 1) {
    for (let b = a + 1; b < own.length; b += 1) {
      if (
        own[a].name !== own[b].name &&
        steps[a] === steps[b] &&
        sharesToken(tokens[a], tokens[b])
      ) {
        parent[find(a)] = find(b);
      }
    }
  }
  const groups = new Map<number, Set<string>>();
  own.forEach((skill, index) => {
    const root = find(index);
    const names = groups.get(root) ?? new Set<string>();
    names.add(skill.name);
    groups.set(root, names);
  });
  return [...groups.values()]
    .filter((names) => names.size > 1)
    .map((names) => [...names].sort())
    .filter((names) => !dismissed.has(similarGroupKey(names)))
    .sort((a, b) => a[0].localeCompare(b[0]));
}

/** `~K k`: name + description characters / 4, in thousands, one decimal. */
export function skillsContextThousands(
  skills: readonly Pick<DiscoveredSkill, "name" | "description">[],
): number {
  const chars = skills.reduce(
    (sum, skill) => sum + skill.name.length + skill.description.length,
    0,
  );
  return Math.round((chars / 4 / 1000) * 10) / 10;
}
