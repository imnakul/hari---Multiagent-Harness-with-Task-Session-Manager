// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SkillsPage } from "./SkillsPage";
import { categoriseSkills } from "../../../integrations/harness/core/skillTypeHelper";
import type { DiscoveredSkill } from "../../../platform/tauri/fs";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    isMaximized: async () => false,
    onResized: async () => () => {},
  }),
}));
const listeners = new Map<string, (event: { payload: unknown }) => void>();
vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(async (name: string, handler: (event: { payload: unknown }) => void) => {
    listeners.set(name, handler);
    return () => listeners.delete(name);
  }),
}));
vi.mock("../../../integrations/harness/core/skillTypeHelper", () => ({
  categoriseSkills: vi.fn(),
}));

/** Enough skills to fill two pages. */
const many: DiscoveredSkill[] = Array.from({ length: 15 }, (_, index) => ({
  name: `skill-${String(index).padStart(2, "0")}`,
  description: `Does job ${index}`,
  path: `C:/Users/test/.agents/skills/skill-${index}/SKILL.md`,
  scope: "user",
  source: "agents",
}));
const syncReport = {
  ran: true,
  adopted: [],
  copied: ["skill-00"],
  editedOutside: [],
  conflicts: [],
};

let container: HTMLDivElement;
let root: Root;
let stored: { types: unknown; icons: unknown; auto: unknown };

function button(label: string): HTMLButtonElement {
  const found = Array.from(
    document.querySelectorAll<HTMLButtonElement>("button"),
  ).find(
    (item) =>
      item.getAttribute("aria-label") === label || item.textContent === label,
  );
  expect(found, `Button: ${label}`).toBeDefined();
  return found!;
}

async function click(label: string) {
  const target = button(label);
  await act(async () => {
    target.focus();
    target.click();
  });
  return target;
}

/** Types into a React-controlled field the way a user does. */
async function type(label: string, value: string): Promise<void> {
  const field = container.querySelector<HTMLInputElement>(
    `input[aria-label='${label}']`,
  )!;
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )!.set!;
  await act(async () => {
    setter.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function calls(command: string): unknown[] {
  return vi
    .mocked(invoke)
    .mock.calls.filter(([name]) => name === command)
    .map(([, args]) => args);
}

async function render(skills: DiscoveredSkill[] = many) {
  vi.mocked(invoke).mockImplementation(async (command, args) => {
    if (command === "list_skills") return skills;
    if (command === "list_skill_copies") {
      // Synced: each library skill also has a Claude copy, so none is Inactive.
      return skills.flatMap((skill) => [
        { ...skill, hash: skill.name },
        {
          ...skill,
          source: "claude",
          path: skill.path.replace("/.agents/", "/.claude/"),
          hash: skill.name,
        },
      ]);
    }
    if (command === "skills_disabled_list") return [];
    if (command === "skills_sync") return syncReport;
    if (command === "skills_duplicates") {
      return { different: [], identical: [], editedOutside: [] };
    }
    if (command === "skill_types_get") return stored;
    if (command === "skill_types_set") {
      stored = (args as { types: typeof stored }).types;
      return undefined;
    }
    if (command === "skills_install_preview") return "npx -y skills add owner/repo -g -a codex -y";
    if (command === "skills_install") return undefined;
    if (command === "open_path_with_default_app") return undefined;
    throw new Error(`Unexpected command: ${command}`);
  });
  await act(async () => root.render(createElement(SkillsPage, { cwd: "D:/repo" })));
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  localStorage.clear();
  localStorage.setItem("monocode.skillsOffMigrated", "1");
  localStorage.setItem("monocode.skillsHome", "adopted");
  listeners.clear();
  stored = { types: {}, icons: {}, auto: {} };
  vi.mocked(invoke).mockReset();
  vi.mocked(categoriseSkills).mockReset();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("Skills page rows, sorting and install", () => {
  it("opens a row in place and opens the file it names", async () => {
    await render();
    expect(container.textContent).not.toContain("skill-00/SKILL.md");
    await click("Open the details for skill-00");
    expect(container.textContent).toContain(
      "C:/Users/test/.agents/skills/skill-0/SKILL.md",
    );
    await click("Open skill-00's SKILL.md");
    expect(calls("open_path_with_default_app")).toEqual([
      { path: "C:/Users/test/.agents/skills/skill-0/SKILL.md" },
    ]);
    await click("Close the details for skill-00");
    expect(
      container.querySelector("button[aria-label=\"Open skill-00's SKILL.md\"]"),
    ).toBeNull();
  });

  it("lists every skill on one scrolling page", async () => {
    await render();
    expect(container.textContent).toContain("15 skills");
    expect(container.querySelectorAll("li[draggable]")).toHaveLength(15);
    expect(container.querySelector("button[aria-label='Page 2']")).toBeNull();
    await type("Filter skills", "job 1");
    expect(container.textContent).toContain("6 skills");
    expect(container.querySelectorAll("li[draggable]")).toHaveLength(6);
  });

  it("syncs first, then sorts only the skills the user has not sorted", async () => {
    stored = { types: { "skill-00": "git" }, icons: {}, auto: {} };
    vi.mocked(categoriseSkills).mockResolvedValue({
      ok: true,
      choices: { "skill-01": { type: "motion", icon: "play" } },
      helper: { provider: "claude" },
    });
    await render();
    await click("Sync & sort");
    // Skills are taken in first, so the sort sees every skill there is.
    expect(calls("skills_sync")[0]).toEqual({
      cwd: "D:/repo",
      adopt: true,
      push: true,
    });
    const asked = vi.mocked(categoriseSkills).mock.calls[0]![0].skills.map(
      (skill) => skill.name,
    );
    expect(asked).not.toContain("skill-00");
    expect(asked).toContain("skill-01");
    expect(stored).toEqual({
      types: { "skill-00": "git" },
      icons: {},
      auto: { "skill-01": { type: "motion", icon: "play" } },
    });
    expect(container.textContent).toContain("Sorted 1 skill with AI.");
  });

  it("keeps the sync result when no helper can sort", async () => {
    vi.mocked(categoriseSkills).mockResolvedValue({
      ok: false,
      cancelled: false,
      message: "No AI helper is available. Check Settings → Chat → AI helper.",
    });
    await render();
    await click("Sync & sort");
    expect(container.textContent).toContain("Copied 1 skill to your providers");
    expect(container.textContent).toContain("No AI helper is available");
  });

  it("shows the exact command before running the Skills CLI, then its output", async () => {
    await render();
    await click("Install");
    await type("Skill source", "owner/repo");
    expect(calls("skills_install_preview")).toEqual([
      { source: "owner/repo", update: false },
    ]);
    expect(container.textContent).toContain("npx -y skills add owner/repo -g -a codex -y");
    await click("Install");
    expect(calls("skills_install")).toEqual([
      { source: "owner/repo", update: false },
    ]);
    await act(async () =>
      listeners.get("skills-install-log")?.({
        payload: { stream: "err", line: "warning: slow network" },
      }),
    );
    expect(
      container.querySelector("[aria-label='Skills CLI output']")?.textContent,
    ).toContain("warning: slow network");
    await act(async () =>
      listeners.get("skills-install-exit")?.({ payload: { code: -2 } }),
    );
    expect(container.textContent).toContain("Stopped.");
  });

  it("updates every installed skill without a source", async () => {
    await render();
    await click("Install");
    await click("Update all");
    expect(calls("skills_install")).toEqual([{ source: "", update: true }]);
  });
});
