import { describe, expect, it } from "vitest";
import {
  SKILL_BATCH,
  buildSkillTypePrompt,
  categoriseSkills,
  parseSkillTypeReply,
} from "./skillTypeHelper";

const CLAUDE = { provider: "claude" } as const;

describe("sorting skills with the AI helper", () => {
  it("asks for every type, every icon id and every skill", () => {
    const prompt = buildSkillTypePrompt([
      { name: "pr", description: "Write a pull request body" },
      { name: "taste", description: "" },
    ]);
    expect(prompt).toContain("- motion:");
    expect(prompt).toContain("- general:");
    expect(prompt).toContain("git-pull-request");
    expect(prompt).toContain("- pr: Write a pull request body");
    expect(prompt).toContain("- taste: (no description)");
    expect(prompt).toContain("Answer with JSON only");
  });

  it("cuts a very long description down to one readable line", () => {
    const prompt = buildSkillTypePrompt([
      { name: "long", description: `${"a".repeat(400)}\n\nmore` },
    ]);
    expect(prompt).toContain("…");
    expect(prompt).not.toContain("a".repeat(300));
  });

  it("reads a reply wrapped in prose and drops anything it does not know", () => {
    const parsed = parseSkillTypeReply(
      `Sure!\n{"skills":[
        {"name":"pr","type":"git","icon":"git-pull-request"},
        {"name":"taste","type":"frontend","icon":"not-an-icon"},
        {"name":"gone","type":"git"},
        {"name":"bad","type":"ship"}
      ]}\nHope that helps.`,
      ["pr", "taste", "bad"],
    );
    expect(parsed).toEqual({
      pr: { type: "git", icon: "git-pull-request" },
      taste: { type: "frontend" },
    });
  });

  it("returns null when there is no usable JSON", () => {
    expect(parseSkillTypeReply("no json here", ["pr"])).toBeNull();
    expect(parseSkillTypeReply('{"skills":"nope"}', ["pr"])).toBeNull();
    expect(parseSkillTypeReply('{"skills":[{"name":"pr","type":"nope"}]}', ["pr"])).toBeNull();
  });

  it("says plainly when no helper is set up", async () => {
    const outcome = await categoriseSkills({
      skills: [{ name: "pr", description: "" }],
      cwd: "C:/tmp",
      targets: [],
      isAvailable: () => true,
      run: async () => "never",
    });
    expect(outcome).toEqual({
      ok: false,
      cancelled: false,
      message: "No AI helper is available. Check Settings → Chat → AI helper.",
    });
  });

  it("sorts in batches and reports progress", async () => {
    const skills = Array.from({ length: SKILL_BATCH + 3 }, (_, index) => ({
      name: `skill-${index}`,
      description: "",
    }));
    const asked: number[] = [];
    const progress: number[] = [];
    const outcome = await categoriseSkills({
      skills,
      cwd: "C:/tmp",
      targets: [CLAUDE],
      isAvailable: () => true,
      onProgress: ({ done }) => progress.push(done),
      run: async (_target, prompt) => {
        const names = [...prompt.matchAll(/- (skill-\d+):/g)].map((hit) => hit[1]);
        asked.push(names.length);
        return JSON.stringify({
          skills: names.map((name) => ({ name, type: "general", icon: "wrench" })),
        });
      },
    });
    expect(asked).toEqual([SKILL_BATCH, 3]);
    expect(progress).toEqual([SKILL_BATCH, SKILL_BATCH + 3]);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(Object.keys(outcome.choices)).toHaveLength(SKILL_BATCH + 3);
      expect(outcome.choices["skill-0"]).toEqual({ type: "general", icon: "wrench" });
    }
  });

  it("keeps what it already sorted when a later batch fails", async () => {
    const skills = Array.from({ length: SKILL_BATCH + 1 }, (_, index) => ({
      name: `skill-${index}`,
      description: "",
    }));
    let call = 0;
    const outcome = await categoriseSkills({
      skills,
      cwd: "C:/tmp",
      targets: [CLAUDE],
      isAvailable: () => true,
      run: async (_target, prompt) => {
        call += 1;
        if (call > 1) throw new Error("helper died");
        const names = [...prompt.matchAll(/- (skill-\d+):/g)].map((hit) => hit[1]);
        return JSON.stringify({ skills: names.map((name) => ({ name, type: "plan" })) });
      },
    });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(Object.keys(outcome.choices)).toHaveLength(SKILL_BATCH);
      expect(outcome.helper).toEqual(CLAUDE);
    }
  });

  it("names the helper when the very first batch fails", async () => {
    const outcome = await categoriseSkills({
      skills: [{ name: "pr", description: "" }],
      cwd: "C:/tmp",
      targets: [CLAUDE],
      isAvailable: () => true,
      run: async () => {
        throw new Error("helper died");
      },
    });
    expect(outcome).toMatchObject({ ok: false, cancelled: false });
    if (!outcome.ok) expect(outcome.message).toContain("Claude");
  });

  it("stops without a message when the run is cancelled", async () => {
    const controller = new AbortController();
    const outcome = await categoriseSkills({
      skills: [{ name: "pr", description: "" }],
      cwd: "C:/tmp",
      signal: controller.signal,
      targets: [CLAUDE],
      isAvailable: () => true,
      run: async () => {
        controller.abort();
        return "late";
      },
    });
    expect(outcome).toEqual({ ok: false, cancelled: true, message: "" });
  });

  it("asks for nothing when every skill already has a type the user chose", async () => {
    const outcome = await categoriseSkills({
      skills: [],
      cwd: "C:/tmp",
      targets: [CLAUDE],
      isAvailable: () => true,
      run: async () => {
        throw new Error("should not run");
      },
    });
    expect(outcome).toEqual({ ok: true, choices: {}, helper: CLAUDE });
  });
});
