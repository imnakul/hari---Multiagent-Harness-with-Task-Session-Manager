// @vitest-environment happy-dom
const listSkillsMock = vi.hoisted(() => vi.fn());
vi.mock("../../../platform/tauri/fs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../platform/tauri/fs")>()),
  listSkills: listSkillsMock,
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

vi.mock("../../../integrations/harness/core/registry", () => ({
  getHarness: (id: string) =>
    id === "pi" || id === "omp"
      ? {
          commands: {
            discover: async () => [],
            rawSlashCommands: id === "omp",
          },
        }
      : undefined,
}));

import { describe, expect, it, vi } from "vitest";
import {
  BUILTIN_CREATE_SKILL,
  applySkillsToTurn,
  blankSkillMarkdown,
  injectSkillPrompt,
  isValidSkillName,
  isNativeCommandPrompt,
  loadSkillUseCounts,
  loadSkills,
  invalidateSkills,
  saveDisabledSkillPaths,
  saveHomeBannerChoice,
  skillFolderOf,
  syncSkills,
  mergeCatalog,
  rankSkills,
  replaceSlashToken,
  skillNamesInText,
  skillTextParts,
  slashTokenAt,
  slugSkillName,
  type Skill,
  warmNativeSkills,
} from "./skills";
import { invoke } from "@tauri-apps/api/core";

describe("native command composer behavior", () => {
  it("filters commands by alias and inserts their invocation with arguments intact", () => {
    const workflow: Skill = {
      kind: "native",
      source: "omp",
      name: "orchestrate",
      invocation: "orchestrate",
      description: "Choose agents",
      aliases: ["review"],
    };
    expect(rankSkills([workflow], "review")).toEqual([workflow]);
    const text = "/rev foo";
    expect(
      replaceSlashToken(
        text,
        slashTokenAt(text, 4, true)!,
        workflow.invocation,
      ),
    ).toBe("/orchestrate foo");
    expect(slashTokenAt("/Review_Code", 12, true)?.query).toBe("Review_Code");
    expect(slashTokenAt("/Review_Code", 12)).toBeNull();
  });

  it("only treats leading command tokens as native invocations", () => {
    expect(isNativeCommandPrompt("/workflow foo @README.md", "omp")).toBe(true);
    expect(isNativeCommandPrompt("/omp:plan investigate", "omp")).toBe(true);
    for (const text of [
      "Explain /workflow",
      "> /workflow",
      "/tmp/file.ts",
      "/tmp\\file.ts",
      "hello",
    ]) {
      expect(isNativeCommandPrompt(text, "omp")).toBe(false);
    }
    expect(isNativeCommandPrompt("/review foo", "claude")).toBe(false);
  });
});

const review: Skill = {
  kind: "file",
  name: "review-pr",
  description: "Review pull requests against team standards.",
  invocation: "review-pr",
  path: "/tmp/.agents/skills/review-pr/SKILL.md",
  scope: "project",
  source: "agents",
};

const native: Skill = {
  kind: "file",
  name: "cursor-only",
  description: "Cursor native helper",
  invocation: "cursor-only",
  path: "/tmp/.cursor/skills/cursor-only/SKILL.md",
  scope: "project",
  source: "cursor",
};

const piNative: Skill = {
  kind: "native",
  name: "architect",
  description: "Design before implementation.",
  invocation: "skill:architect",
  source: "pi",
};

const piFile: Skill = {
  kind: "file",
  name: "pi-file",
  description: "A file discovered by the existing scanner.",
  invocation: "pi-file",
  path: "/tmp/.pi/skills/pi-file/SKILL.md",
  scope: "project",
  source: "pi",
};

describe("slashTokenAt", () => {
  it("reads the /token the cursor is in", () => {
    expect(slashTokenAt("/cre", 4)).toEqual({
      start: 0,
      end: 4,
      query: "cre",
    });
    expect(slashTokenAt("please /rev", 11)).toEqual({
      start: 7,
      end: 11,
      query: "rev",
    });
    expect(slashTokenAt("/skill:arch", 11)).toEqual({
      start: 0,
      end: 11,
      query: "skill:arch",
    });
  });

  it("ignores URLs and paths", () => {
    expect(slashTokenAt("https://example.com", 12)).toBeNull();
    expect(slashTokenAt("/Users/me", 4)).toBeNull();
    expect(slashTokenAt("foo/bar", 4)).toBeNull();
  });

  it("closes after a space", () => {
    expect(slashTokenAt("/review-pr now", 14)).toBeNull();
  });
});

describe("replaceSlashToken", () => {
  it("inserts an exact invocation and a trailing space", () => {
    expect(
      replaceSlashToken(
        "/cre",
        { start: 0, end: 4, query: "cre" },
        "create-skill",
      ),
    ).toBe("/create-skill ");
    expect(
      replaceSlashToken(
        "x /r y",
        { start: 2, end: 4, query: "r" },
        "review-pr",
      ),
    ).toBe("x /review-pr y");
    expect(
      replaceSlashToken(
        "/arch",
        { start: 0, end: 5, query: "arch" },
        "skill:architect",
      ),
    ).toBe("/skill:architect ");
  });
});

describe("skillNamesInText", () => {
  it("collects unique /skill tokens", () => {
    expect(skillNamesInText("/create-skill write a deploy skill")).toEqual([
      "create-skill",
    ]);
    expect(skillNamesInText("/review-pr /create-skill /review-pr")).toEqual([
      "review-pr",
      "create-skill",
    ]);
    expect(skillNamesInText("path /tmp/foo")).toEqual([]);
  });
});

describe("skillTextParts", () => {
  const names = new Set(["review-pr", "create-skill", "skill:architect"]);

  it("marks known /skill tokens", () => {
    expect(skillTextParts("/review-pr look at auth", names)).toEqual([
      { text: "/review-pr", skill: true },
      { text: " look at auth", skill: false },
    ]);
  });

  it("marks a known namespaced invocation", () => {
    expect(skillTextParts("/skill:architect inspect this", names)).toEqual([
      { text: "/skill:architect", skill: true },
      { text: " inspect this", skill: false },
    ]);
  });

  it("leaves unknown /tokens as plain text", () => {
    expect(skillTextParts("see /not-a-skill please", names)).toEqual([
      { text: "see /not-a-skill please", skill: false },
    ]);
  });

  it("splits multiple skills", () => {
    expect(skillTextParts("/review-pr then /create-skill", names)).toEqual([
      { text: "/review-pr", skill: true },
      { text: " then ", skill: false },
      { text: "/create-skill", skill: true },
    ]);
  });

  it("ignores skill tokens inside Markdown blockquotes", () => {
    const text = "/review-pr\n> /create-skill\n  > /review-pr";
    expect(slashTokenAt(text, text.indexOf("/create-skill") + 3)).toBeNull();
    expect(skillNamesInText(text)).toEqual(["review-pr"]);
    expect(
      skillTextParts(text, names)
        .filter((part) => part.skill)
        .map((part) => part.text),
    ).toEqual(["/review-pr"]);
  });
});

describe("applySkillsToTurn", () => {
  it("leaves Pi-native skill commands unchanged", async () => {
    await expect(
      applySkillsToTurn("/skill:architect inspect this", {
        harness: "pi",
        cwd: "/repo",
      }),
    ).resolves.toBe("/skill:architect inspect this");
  });
});

describe("injectSkillPrompt", () => {
  it("prefixes invoked skill bodies and keeps the user text", () => {
    const out = injectSkillPrompt("/review-pr look at auth", [review], {
      "review-pr": "# Review\n\nBe strict.",
    });
    expect(out).toContain("## /review-pr");
    expect(out).toContain("Be strict.");
    expect(out.endsWith("/review-pr look at auth")).toBe(true);
  });

  it("returns the original text when nothing matches", () => {
    expect(injectSkillPrompt("hello", [], {})).toBe("hello");
  });
});

describe("mergeCatalog", () => {
  it("lets .agents win, then MonoCode create-skill, then provider skills", () => {
    const catalog = mergeCatalog([
      {
        name: "review-pr",
        description: "from agents",
        path: "/p/.agents/skills/review-pr/SKILL.md",
        scope: "project",
        source: "agents",
      },
      {
        name: "review-pr",
        description: "from claude",
        path: "/p/.claude/skills/review-pr/SKILL.md",
        scope: "project",
        source: "claude",
      },
      {
        name: "create-skill",
        description: "claude native",
        path: "/home/.claude/skills/create-skill/SKILL.md",
        scope: "user",
        source: "claude",
      },
      {
        name: "cursor-only",
        description: "native",
        path: "/p/.cursor/skills/cursor-only/SKILL.md",
        scope: "project",
        source: "cursor",
      },
    ]);
    expect(catalog.find((s) => s.name === "review-pr")?.description).toBe(
      "from agents",
    );
    expect(catalog.find((s) => s.name === "create-skill")).toEqual(
      BUILTIN_CREATE_SKILL,
    );
    expect(catalog.find((s) => s.name === "cursor-only")?.source).toBe(
      "cursor",
    );
  });
});

describe("rankSkills", () => {
  it("puts create-skill first when the query is empty", () => {
    const ranked = rankSkills([native, review, BUILTIN_CREATE_SKILL], "");
    expect(ranked.map((s) => s.name)).toEqual([
      "create-skill",
      "cursor-only",
      "review-pr",
    ]);
  });

  it("fuzzy-matches names ahead of descriptions", () => {
    const ranked = rankSkills([native, review, BUILTIN_CREATE_SKILL], "rev");
    expect(ranked[0]?.name).toBe("review-pr");
  });

  it("ranks native Pi rows with project skills", () => {
    const ranked = rankSkills([review, piNative, piFile], "");
    expect(ranked.map((skill) => skill.name)).toEqual([
      "architect",
      "pi-file",
      "review-pr",
    ]);
  });

  it("matches the displayed invocation", () => {
    expect(rankSkills([review, piNative], "skill")).toEqual([piNative]);
    expect(rankSkills([review, piNative], "skill:arch")).toEqual([piNative]);
  });

  it("gives the built-in row its exact invocation", () => {
    expect(BUILTIN_CREATE_SKILL.invocation).toBe("create-skill");
  });

  it("keeps every Pi result when the composer removes the default cap", () => {
    const rows: Skill[] = Array.from({ length: 75 }, (_, index) => ({
      kind: "native",
      name: `skill-${String(index).padStart(2, "0")}`,
      description: "Pi skill",
      invocation: `skill:skill-${String(index).padStart(2, "0")}`,
      source: "pi",
    }));

    expect(rankSkills(rows, "")).toHaveLength(50);
    expect(rankSkills(rows, "", Number.POSITIVE_INFINITY)).toHaveLength(75);
    expect(
      rankSkills(rows, "skill-74", Number.POSITIVE_INFINITY)[0]?.name,
    ).toBe("skill-74");
  });
});

describe("skill names", () => {
  it("slugs and validates", () => {
    expect(slugSkillName("Review PR")).toBe("review-pr");
    expect(isValidSkillName("review-pr")).toBe(true);
    expect(isValidSkillName("Review")).toBe(false);
    expect(isValidSkillName("-nope")).toBe(false);
  });

  it("writes a starter SKILL.md", () => {
    const md = blankSkillMarkdown("review-pr");
    expect(md).toContain("name: review-pr");
    expect(md).toContain("# Review Pr");
  });
});

describe("turned-off skills and use counts", () => {
  const file = (name: string, path: string) => ({
    name,
    description: "d",
    path,
    scope: "user" as const,
    source: "agents" as const,
  });

  it("keeps a turned-off skill out of the picker catalog", async () => {
    localStorage.clear();
    invalidateSkills();
    // A turned-off skill was moved, so the scan no longer returns it; the
    // plugin skill the old list still hides is filtered out as before.
    listSkillsMock.mockResolvedValue([
      file("kept", "/home/.agents/skills/kept/SKILL.md"),
      file("plugin-hidden", "/home/.claude/plugins/p/skills/h/SKILL.md"),
    ]);
    saveDisabledSkillPaths(["/home/.claude/plugins/p/skills/h/SKILL.md"]);
    const catalog = await loadSkills({ harness: "claude", cwd: "/repo" });
    const names = catalog.map((skill) => skill.name);
    expect(names).toContain("kept");
    expect(names).not.toContain("plugin-hidden");
  });

  it("counts each skill used in a turn", async () => {
    localStorage.clear();
    invalidateSkills();
    listSkillsMock.mockResolvedValue([
      file("kept", "/home/.agents/skills/kept/SKILL.md"),
    ]);
    const fs = await import("../../../platform/tauri/fs");
    vi.spyOn(fs, "readTextFile").mockResolvedValue("# Body");
    await applySkillsToTurn("/kept do it", { harness: "claude", cwd: "/repo" });
    await applySkillsToTurn("/kept again", { harness: "claude", cwd: "/repo" });
    expect(loadSkillUseCounts()).toEqual({ kept: 2 });
  });
});

describe("app start", () => {
  it("copies nothing into provider folders before Use as home", async () => {
    localStorage.clear();
    vi.mocked(invoke).mockResolvedValue({ ran: true });
    const report = await syncSkills("D:/repo", true, false);
    expect(report.ran).toBe(false);
    expect(invoke).not.toHaveBeenCalledWith("skills_sync", expect.anything());
    saveHomeBannerChoice("later");
    expect((await syncSkills("D:/repo", true, false)).ran).toBe(false);
    saveHomeBannerChoice("adopted");
    await syncSkills("D:/repo", true, false);
    expect(invoke).toHaveBeenCalledWith("skills_sync", {
      cwd: "D:/repo",
      adopt: true,
      push: false,
    });
  });


  it("moves old local off lists before the first sync", async () => {
    localStorage.clear();
    saveDisabledSkillPaths(["C:/Users/test/.claude/skills/old/SKILL.md"]);
    saveHomeBannerChoice("adopted");
    const order: string[] = [];
    vi.mocked(invoke).mockImplementation(async (command: string) => {
      order.push(command);
      if (command === "skill_set_enabled") return "/moved/SKILL.md";
      return { ran: true };
    });
    warmNativeSkills({ harness: "codex", cwd: "D:/repo" }, async () => []);
    await vi.waitFor(() => expect(order).toContain("skills_sync"));
    expect(order.indexOf("skill_set_enabled")).toBeGreaterThanOrEqual(0);
    expect(order.indexOf("skill_set_enabled")).toBeLessThan(
      order.indexOf("skills_sync"),
    );
    expect(localStorage.getItem("monocode.skillsOffMigrated")).toBe("1");
  });
});

describe("skillFolderOf", () => {
  it("returns the folder holding a SKILL.md", () => {
    expect(skillFolderOf("C:/Users/me/.claude/skills/guide/SKILL.md")).toBe(
      "C:/Users/me/.claude/skills/guide",
    );
    expect(skillFolderOf("C:\\Users\\me\\.agents\\skills\\guide\\skill.md")).toBe(
      "C:\\Users\\me\\.agents\\skills\\guide",
    );
  });

  it("refuses paths whose folder is not safe to delete", () => {
    // A SKILL.md straight in a skills root: its folder holds every skill.
    expect(skillFolderOf("C:/Users/me/.claude/skills/SKILL.md")).toBeNull();
    expect(skillFolderOf("C:/Users/me/.monocode/disabled-skills/SKILL.md")).toBeNull();
    expect(skillFolderOf("C:/Users/me/.claude/SKILL.md")).toBeNull();
    expect(skillFolderOf("C:/guide/SKILL.md")).toBeNull();
    expect(skillFolderOf("C:/Users/me/.claude/skills/guide/README.md")).toBeNull();
  });
});
