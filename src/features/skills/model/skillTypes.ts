import type { DiscoveredSkill } from "../../../platform/tauri/fs";

/**
 * Fork (L-521): the kind of work a skill is for. Replaces the older "step"
 * grouping, which sorted skills by when in a task you reach for them; people
 * look for a skill by what it is about instead.
 *
 * Keep this list in step with `SKILL_TYPES` in `src-tauri/src/skills/manage.rs`
 * and with the list in the categorise prompt.
 */
export const SKILL_TYPES = [
  "frontend",
  "motion",
  "backend",
  "platform",
  "plan",
  "review",
  "git",
  "explore",
  "writing",
  "general",
] as const;

export type SkillType = (typeof SKILL_TYPES)[number];

export const SKILL_TYPE_LABELS: Record<SkillType, string> = {
  frontend: "Frontend",
  motion: "Motion",
  backend: "Backend",
  platform: "Platform",
  plan: "Plan",
  review: "Review",
  git: "Git & PR",
  explore: "Explore",
  writing: "Writing",
  general: "General",
};

/** One line under each column heading in the "By type" view. */
export const SKILL_TYPE_HINTS: Record<SkillType, string> = {
  frontend: "Screens, components, look and feel",
  motion: "Animation, transitions, micro-interactions",
  backend: "APIs, data, services, integrations",
  platform: "Mobile, desktop, browser, native",
  plan: "Specs, scoping, deciding what to build",
  review: "Reviewing, auditing, testing",
  git: "Commits, pull requests, releases",
  explore: "Research, explaining, finding things out",
  writing: "Docs, changelogs, copy",
  general: "Everything else",
};

export function isSkillType(value: unknown): value is SkillType {
  return (
    typeof value === "string" && (SKILL_TYPES as readonly string[]).includes(value)
  );
}

/** The icon a type falls back to when a skill has none of its own. */
export const SKILL_TYPE_ICON: Record<SkillType, SkillIconId> = {
  frontend: "palette",
  motion: "play",
  backend: "code",
  platform: "smart-phone",
  plan: "target",
  review: "shield",
  git: "git-pull-request",
  explore: "search",
  writing: "pencil-draw",
  general: "wrench",
};

/** First match wins, so the order here is the order the spec asks for. */
const KEYWORDS: ReadonlyArray<readonly [SkillType, readonly string[]]> = [
  ["motion", ["motion", "animation", "animate", "transition", "easing"]],
  [
    "frontend",
    ["frontend", "ui", "ux", "ui-ux", "design", "taste", "css", "component", "layout", "theme", "look"],
  ],
  ["git", ["pr", "commit", "release", "ship", "deploy", "merge", "rebase", "branch", "git"]],
  ["review", ["review", "audit", "lint", "verify", "critique", "test", "check"]],
  ["plan", ["spec", "plan", "prd", "roadmap", "discuss", "scope", "setup"]],
  [
    "explore",
    ["explore", "research", "explain", "brainstorm", "investigate", "debug", "reverse", "grill", "ask", "find"],
  ],
  ["writing", ["writing", "write", "docs", "documentation", "changelog", "copy", "blog", "style"]],
  [
    "platform",
    ["mobile", "android", "ios", "desktop", "extension", "browser", "app", "windows", "native", "cli"],
  ],
  ["backend", ["backend", "api", "database", "server", "integration", "auth", "sql"]],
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

/** A skill's type from its name, then its description. Unknown means General. */
export function guessSkillType(name: string, description: string): SkillType {
  for (const text of [name.toLowerCase(), description.toLowerCase()]) {
    for (const [type, keywords] of KEYWORDS) {
      if (keywords.some((keyword) => matches(text, keyword))) return type;
    }
  }
  return "general";
}

/**
 * The closed set of icon ids a skill can have. Ids are stored in
 * `~/.monocode/skill-types.json` and offered to the AI helper, so only add to
 * this list. `skillIcons.ts` maps each id to a drawn icon, and its test checks
 * the two lists stay in step.
 */
export const SKILL_ICON_IDS = [
  "palette",
  "paint-bucket",
  "layers",
  "frame",
  "image",
  "whiteboard",
  "pencil-draw",
  "pen-line",
  "play",
  "zap",
  "wand",
  "sparkles",
  "code",
  "terminal",
  "file-script",
  "cloud",
  "globe",
  "internet",
  "smart-phone",
  "laptop",
  "computer",
  "app-window",
  "git-pull-request",
  "git-branch",
  "git-merge",
  "git-compare",
  "shield",
  "search",
  "bulb",
  "ai-idea",
  "ai-chat",
  "bot",
  "target",
  "flag",
  "gauge",
  "list-bullet",
  "list-filter",
  "settings",
  "sliders",
  "wrench",
  "file",
  "file-diff",
  "folder",
  "note",
  "quote",
  "message",
  "bookmark",
  "star",
  "tag",
  "clock",
  "lock",
  "share",
  "download",
  "archive",
  "inbox",
  "keyboard",
  "activity",
  "grid",
  "eye",
] as const;

export type SkillIconId = (typeof SKILL_ICON_IDS)[number];

export function isSkillIconId(value: unknown): value is SkillIconId {
  return (
    typeof value === "string" &&
    (SKILL_ICON_IDS as readonly string[]).includes(value)
  );
}

/** What a skill's type and icon are stored as. */
export type SkillTypeStore = {
  /** The user's own choice, which nothing else may overwrite. */
  readonly types: Readonly<Record<string, SkillType>>;
  readonly icons: Readonly<Record<string, string>>;
  /** What the AI helper worked out, used only where the user has not chosen. */
  readonly auto: Readonly<Record<string, { type?: SkillType; icon?: string }>>;
};

export const EMPTY_SKILL_TYPES: SkillTypeStore = {
  types: {},
  icons: {},
  auto: {},
};

/**
 * The type to show: the user's choice, then the AI helper's, then the guess
 * from the name. A re-run of the helper can never move a skill the user sorted.
 */
export function skillType(
  skill: Pick<DiscoveredSkill, "name" | "description">,
  stored: SkillTypeStore,
): SkillType {
  const mine = stored.types[skill.name];
  if (mine && isSkillType(mine)) return mine;
  const auto = stored.auto[skill.name]?.type;
  if (auto && isSkillType(auto)) return auto;
  return guessSkillType(skill.name, skill.description);
}

/** True when this skill's type was set by hand, not worked out. */
export function skillTypeIsMine(name: string, stored: SkillTypeStore): boolean {
  return isSkillType(stored.types[name]);
}

/**
 * The same name written another way: `Spec_Writing`, `spec-writing`, `specs
 * writing`. Case, separators and a trailing s are dropped, nothing else, so
 * two skills that merely start alike (`animate`, `animation-vocabulary`) are
 * left alone.
 */
function sameNameShape(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .replace(/s$/, "");
}
/** Key a "Keep all" choice is remembered under. */
export function similarGroupKey(names: readonly string[]): string {
  return [...names].sort().join("|");
}

/**
 * Fork (L-526): groups of skills that are the same skill written two ways,
 * such as `spec-writing` and `Spec_Writing`. It used to group anything that
 * shared a guessed type and a five-letter name start, which flagged ten
 * unrelated pairs on a real machine (`animate` with `animation-vocabulary`,
 * `ai-integration` with `api-integration`), so the test is now the name
 * itself. Plugin skills are left out, and groups the user kept stay out.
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
  const shapes = own.map((skill) => sameNameShape(skill.name));
  for (let a = 0; a < own.length; a += 1) {
    for (let b = a + 1; b < own.length; b += 1) {
      if (own[a].name !== own[b].name && shapes[a] === shapes[b]) {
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
