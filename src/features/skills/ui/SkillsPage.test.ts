// @vitest-environment happy-dom
import { act, createElement, Profiler } from "react";
import { createRoot, type Root } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SkillsPage } from "./SkillsPage";
import { SettingsView } from "../../settings/ui/SettingsView";
import type { DiscoveredSkill } from "../../../platform/tauri/fs";
import {
  loadDisabledSkillPaths,
  saveDisabledSkillPaths,
  type SkillCopy,
} from "../model/skills";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    isMaximized: async () => false,
    onResized: async () => () => {},
  }),
}));

const skills: DiscoveredSkill[] = [
  {
    name: "Project guide",
    description: "Project instructions",
    path: "D:/repo/.agents/skills/guide/SKILL.md",
    scope: "project",
    source: "agents",
  },
  {
    name: "Personal guide",
    description: "Personal instructions",
    path: "C:/Users/test/.agents/skills/guide/SKILL.md",
    scope: "user",
    source: "agents",
  },
  {
    name: "Other guide",
    description: "Harness instructions",
    path: "C:/Users/test/.claude/skills/guide/SKILL.md",
    scope: "user",
    source: "claude",
  },
];
const markdown =
  "---\nname: guide\n---\n\n# Full instructions\n\nRead **everything**.\n\nLast paragraph.\n";
const copies: SkillCopy[] = skills.map((skill) => ({
  ...skill,
  scope: skill.scope === "builtin" ? "user" : skill.scope,
  hash: skill.name,
}));
const syncReport = {
  ran: true,
  adopted: [],
  copied: [],
  editedOutside: [],
  conflicts: [],
};
const noDuplicates = { different: [], identical: [], editedOutside: [] };
// Fork (L-524): where one skill lives, and what Delete would remove.
const places = {
  library: "C:/Users/test/.agents/skills/guide/SKILL.md",
  slots: [
    {
      id: "claude",
      label: "Claude",
      on: true,
      paths: ["C:/Users/test/.claude/skills/guide"],
    },
    { id: "opencode", label: "OpenCode", on: false, paths: [] },
  ],
  project: ["D:/repo/.claude/skills/guide/SKILL.md"],
};
const deletePlan = [
  { path: "C:/Users/test/.agents/skills/guide", kind: "library" },
  { path: "C:/Users/test/.claude/skills/guide", kind: "provider" },
  { path: "D:/repo/.claude/skills/guide", kind: "project" },
];
let container: HTMLDivElement;
let root: Root;

function button(
  label: string,
  scope: ParentNode = document,
): HTMLButtonElement {
  const found = Array.from(
    scope.querySelectorAll<HTMLButtonElement>("button"),
  ).find(
    (item) =>
      item.getAttribute("aria-label") === label || item.textContent === label,
  );
  expect(found, `Button: ${label}`).toBeDefined();
  return found!;
}

/** A SegmentedSwitch tab, found by the label before its count. */
async function clickTab(label: string) {
  const target = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
  ).find((item) => item.textContent?.startsWith(label));
  expect(target, `Tab: ${label}`).toBeDefined();
  await act(async () => target!.click());
}

async function click(label: string) {
  const target = button(label);
  await act(async () => {
    target.focus();
    target.click();
  });
  return target;
}

async function render() {
  await act(async () =>
    root.render(createElement(SkillsPage, { cwd: "D:/repo" })),
  );
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // Reduced motion: the side panel appears and leaves without waiting for timers.
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  localStorage.setItem("monocode.skillsOffMigrated", "1");
  localStorage.clear();
  vi.mocked(invoke).mockReset();
  vi.mocked(invoke).mockImplementation(async (command) => {
    if (command === "list_skills") return skills;
    if (command === "read_text_file") return markdown;
    if (command === "list_skill_copies") return copies;
    if (command === "skills_disabled_list") return [];
    if (command === "skills_sync") return syncReport;
    if (command === "skills_duplicates") return noDuplicates;
    if (command === "skill_types_get") return { types: {}, icons: {}, auto: {} };
    if (command === "skill_types_set") return undefined;
    throw new Error(`Unexpected command: ${command}`);
  });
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

describe("Settings skill preview", () => {
  it.each(["document", "error"])(
    "never shows the previous %s under a newly selected skill while its read is pending",
    async (previousState) => {
      const pending = deferred<string>();
      const frames: string[] = [];
      await act(async () =>
        root.render(
          createElement(
            Profiler,
            {
              id: "skill-preview",
              // Observe committed DOM before passive effects clear stale state.
              onRender: () => {
                const panel = document.querySelector('[aria-label="Skill preview"]',
                );
                if (panel?.querySelector("h2")?.textContent === "Other guide") {
                  frames.push(panel.textContent ?? "");
                }
              },
            },
            createElement(SkillsPage, { cwd: "D:/repo" }),
          ),
        ),
      );
      if (previousState === "document") {
        vi.mocked(invoke).mockResolvedValueOnce("# Previous document");
      } else {
        vi.mocked(invoke).mockRejectedValueOnce(
          new Error("Previous read failed"),
        );
      }
      await click("Project guide");
      const previousText =
        previousState === "document"
          ? "Previous document"
          : "Previous read failed";
      expect(
        document.querySelector('[aria-label="Skill preview"]')?.textContent,
      ).toContain(previousText);
      vi.mocked(invoke).mockImplementationOnce(() => pending.promise);
      await click("Other guide");
      expect(frames.length).toBeGreaterThan(0);
      for (const frame of frames) {
        expect(frame).not.toContain(previousText);
        expect(frame).toContain("Loading skill");
      }
      await act(async () => pending.resolve("# Selected document"));
      expect(
        document.querySelector('[aria-label="Skill preview"] h1')?.textContent,
      ).toBe("Selected document");
    },
  );

  it.each(["Project guide", "Preview skill Project guide"])(
    "restores focus to %s after refreshing the list",
    async (label) => {
      await render();
      const opener = await click(label);
      const reload = deferred<DiscoveredSkill[]>();
      vi.mocked(invoke).mockImplementationOnce(() => reload.promise);
      await click("Refresh skills");
      expect(opener.isConnected).toBe(false);
      await act(async () => reload.resolve(skills));
      const replacement = button(label);
      await click("Close skill preview");
      expect(document.activeElement === replacement).toBe(true);
    },
  );

  it("returns focus to the filter if the preview opener disappears after refresh", async () => {
    await render();
    await click("Project guide");
    vi.mocked(invoke).mockResolvedValueOnce([skills[2]]);
    await click("Refresh skills");
    await click("Close skill preview");
    expect(document.activeElement?.getAttribute("aria-label")).toBe(
      "Filter skills",
    );
  });

  // The preview is a modal now, so Add skill can't be reached while it is open.
  it.each(
    ["Skill name", "Project", "Personal", "Cancel", "Create"].map((control) => ({
      control,
      preview: false,
    })),
  )(
    "lets Escape cancel Add skill from $control before closing Settings (preview: $preview)",
    async ({ control, preview }) => {
      const closeSettings = vi.fn();
      await act(async () =>
        root.render(
          createElement(SettingsView, {
            section: "skills",
            cwd: "D:/repo",
            sessions: [],
            onClose: closeSettings,
            onOpenSession: vi.fn(),
            onArchiveSession: vi.fn(),
            onDeleteSession: vi.fn(),
            onOpenWhatsNew: vi.fn(),
          }),
        ),
      );
      if (preview) await click("Project guide");
      const previewPanel = document.querySelector('[aria-label="Skill preview"]',
      );
      await click("Add skill");
      expect(document.activeElement?.getAttribute("aria-label")).toBe(
        "Skill name",
      );
      if (control !== "Skill name") {
        const input = container.querySelector<HTMLInputElement>(
          '[aria-label="Skill name"]',
        )!;
        act(() => {
          Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
          )!.set!.call(input, "escape-test");
          input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        const target = Array.from(
          container.querySelectorAll<HTMLButtonElement>("form button"),
        ).find((item) => item.textContent?.startsWith(control));
        expect(target, `Form control: ${control}`).toBeDefined();
        expect(target!.disabled).toBe(false);
        act(() => target!.focus());
        expect(document.activeElement).toBe(target);
      }
      const escape = () =>
        act(() =>
          document.activeElement!.dispatchEvent(
            new KeyboardEvent("keydown", {
              key: "Escape",
              bubbles: true,
              cancelable: true,
            }),
          ),
        );
      escape();
      expect(container.querySelector("form")).toBeNull();
      expect(document.querySelector('[aria-label="Skill preview"]')).toBe(
        previewPanel,
      );
      expect(document.activeElement === button("Add skill")).toBe(true);
      expect(closeSettings).not.toHaveBeenCalled();
      if (preview) {
        escape();
        expect(
          document.querySelector('[aria-label="Skill preview"]'),
        ).toBeNull();
        expect(document.activeElement === button("Project guide")).toBe(true);
        expect(closeSettings).not.toHaveBeenCalled();
      }
      escape();
      expect(closeSettings).toHaveBeenCalledOnce();
    },
  );

  it("separates YAML metadata from Markdown headings, renders tables, and preserves the original source", async () => {
    const source =
      "---\nname: guide\ndescription: |\n  Review the change.\n  Keep all metadata.\nallowed-tools:\n  - Read\n---\n\n# Instructions\n\n| Check | Result |\n| --- | --- |\n| Tests | Passed |\n";
    await render();
    vi.mocked(invoke).mockResolvedValueOnce(source);
    await click("Project guide");
    const panel = document.querySelector('[aria-label="Skill preview"]')!;
    const metadata = panel.querySelector("details");
    expect(metadata).not.toBeNull();
    expect(metadata?.querySelector("summary")?.textContent).toBe(
      "Skill metadata",
    );
    expect(metadata?.textContent).toContain("allowed-tools:\n  - Read");
    expect(
      Array.from(
        panel.querySelectorAll("h1, h2, h3"),
        (heading) => heading.textContent,
      ),
    ).toEqual(["Project guide", "Instructions"]);
    expect(
      Array.from(panel.querySelectorAll("th"), (cell) => cell.textContent),
    ).toEqual(["Check", "Result"]);
    expect(
      Array.from(panel.querySelectorAll("td"), (cell) => cell.textContent),
    ).toEqual(["Tests", "Passed"]);
    expect(panel.querySelector('[role="tablist"]')).toBeNull();
    expect(panel.querySelector('[aria-label="Copy Markdown"]')).toBeNull();
  });

  it("opens the preview in a modal from an eye icon and returns focus on close", async () => {
    await render();
    const opener = button("Preview skill Project guide");
    expect(opener.textContent).toBe("");
    expect(opener.querySelector("svg")).not.toBeNull();
    await click("Preview skill Project guide");
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.querySelector('[aria-label="Skill preview"]')).not.toBeNull();
    expect(opener.getAttribute("aria-expanded")).toBe("true");
    await act(async () =>
      document
        .querySelector<HTMLButtonElement>('[aria-label="Close skill preview"]')!
        .click(),
    );
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(opener.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(opener);
  });

  it.each(["preview", "page background"])(
    "Escape closes the preview before Settings from %s",
    async (focus) => {
      const closeSettings = vi.fn();
      await act(async () =>
        root.render(
          createElement(SettingsView, {
            section: "skills",
            cwd: "D:/repo",
            sessions: [],
            onClose: closeSettings,
            onOpenSession: vi.fn(),
            onArchiveSession: vi.fn(),
            onDeleteSession: vi.fn(),
            onOpenWhatsNew: vi.fn(),
          }),
        ),
      );
      await click("Project guide");
      if (focus === "page background") {
        act(() => (document.activeElement as HTMLElement).blur());
        expect(document.activeElement).toBe(document.body);
      }
      act(() =>
        document.activeElement!.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Escape",
            bubbles: true,
            cancelable: true,
          }),
        ),
      );
      expect(document.querySelector('[aria-label="Skill preview"]')).toBeNull();
      expect(closeSettings).not.toHaveBeenCalled();
      expect(container.querySelector('[aria-label="Settings"]')).not.toBeNull();
      act(() =>
        document.activeElement!.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Escape",
            bubbles: true,
            cancelable: true,
          }),
        ),
      );
      expect(closeSettings).toHaveBeenCalledOnce();
    },
  );

  it("allows Tab to leave the preview and keeps the document keyboard-scrollable", async () => {
    await render();
    await click("Project guide");
    const close = button("Close skill preview");
    const preview = document.querySelector<HTMLElement>(
      '[aria-label="Markdown preview"]',
    );
    expect(preview?.tabIndex).toBe(0);
    const tab = new KeyboardEvent("keydown", {
      key: "Tab",
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    act(() => close.dispatchEvent(tab));
    expect(tab.defaultPrevented).toBe(false);
    await click("Other guide");
    expect(document.activeElement).toBe(button("Other guide"));
  });

  it.each(["Close skill preview", "Escape"])(
    "closes with %s, restores opener focus and preserves the filter",
    async (action) => {
      await render();
      const filter = container.querySelector<HTMLInputElement>(
        '[aria-label="Filter skills"]',
      )!;
      act(() => {
        Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        )!.set!.call(filter, "project");
        filter.dispatchEvent(new Event("input", { bubbles: true }));
      });
      const opener = await click("Project guide");
      expect(document.activeElement).toBe(button("Close skill preview"));
      if (action === "Close skill preview") await click("Close skill preview");
      else
        act(() =>
          document.activeElement!.dispatchEvent(
            new KeyboardEvent("keydown", {
              key: "Escape",
              bubbles: true,
              cancelable: true,
            }),
          ),
        );
      expect(document.querySelector('[aria-label="Skill preview"]')).toBeNull();
      expect(document.activeElement).toBe(opener);
      expect(filter.value).toBe("project");
      expect(container.textContent).toContain("Project guide");
      expect(container.textContent).not.toContain("Other guide");
    },
  );

  it.each([new Error("File not found"), "Permission denied"])(
    "shows a readable error and can open another skill after %s",
    async (error) => {
      await render();
      vi.mocked(invoke).mockRejectedValueOnce(error);
      await click("Project guide");
      const alert = document.querySelector(
        '[aria-label="Skill preview"] [role="alert"]',
      );
      expect(alert?.textContent).toContain("Could not read SKILL.md");
      expect(alert?.textContent).toContain(
        error instanceof Error ? error.message : error,
      );
      expect(document.querySelector('[role="status"]')).toBeNull();
      await click("Close skill preview");
      await click("Other guide");
      expect(
        document.querySelector('[aria-label="Skill preview"] [role="alert"]'),
      ).toBeNull();
      expect(
        document.querySelector('[aria-label="Skill preview"] h1')?.textContent,
      ).toBe("Full instructions");
    },
  );

  it.each(["resolves", "rejects"])(
    "keeps the current skill when a previous read %s after switching",
    async (outcome) => {
      const previous = deferred<string>();
      const current = deferred<string>();
      await render();
      vi.mocked(invoke).mockImplementationOnce(() => previous.promise);
      await click("Project guide");
      expect(document.querySelector('[role="status"]')?.textContent).toContain(
        "Loading skill",
      );
      vi.mocked(invoke).mockImplementationOnce(() => current.promise);
      await click("Other guide");
      await act(async () => current.resolve("# Current instructions"));
      expect(
        document.querySelector('[aria-label="Skill preview"] h1')?.textContent,
      ).toBe("Current instructions");
      await act(async () => {
        if (outcome === "resolves") previous.resolve("# Old instructions");
        else previous.reject(new Error("Old read failed"));
      });
      expect(
        document.querySelector('[aria-label="Skill preview"] h1')?.textContent,
      ).toBe("Current instructions");
      expect(
        document.querySelector('[aria-label="Skill preview"]')?.textContent,
      ).not.toContain("Old instructions");
      expect(
        document.querySelector('[aria-label="Skill preview"] [role="alert"]'),
      ).toBeNull();
    },
  );

  it("opens project and harness skills using Preview skill", async () => {
    await render();
    for (const skill of [skills[0], skills[2]]) {
      await click(`Preview skill ${skill.name}`);
      expect(
        document.querySelector('[aria-label="Skill preview"]')?.textContent,
      ).toContain(skill.path);
      expect(invoke).toHaveBeenCalledWith("read_text_file", {
        path: skill.path,
      });
      await click("Close skill preview");
    }
  });

  it("opens a hidden personal skill by name and shows the full Markdown and source without changing its preference", async () => {
    saveDisabledSkillPaths([skills[1].path]);
    await render();
    // Library-only (no provider copy), so it sits in the Inactive tab (L-538).
    await clickTab("Inactive");
    await click("Personal guide");

    const dialog = document.querySelector('[aria-label="Skill preview"]')!;
    expect(dialog).not.toBeNull();
    expect(dialog.textContent).toContain(skills[1].path);
    expect(dialog.querySelector("h1")?.textContent).toBe("Full instructions");
    expect(dialog.textContent).toContain("Read everything.");
    expect(dialog.textContent).toContain("Last paragraph.");
    expect(invoke).toHaveBeenCalledWith("read_text_file", {
      path: skills[1].path,
    });
    expect(loadDisabledSkillPaths()).toEqual([skills[1].path]);
    // It stays in the old list, so it cannot move: marked, with no switch.
    expect(container.textContent).toContain("Hidden");
    expect(dialog.querySelector('[role="switch"]')).toBeNull();
    expect(button("Copy path of Personal guide")).toBeDefined();
    expect(button("Reveal Personal guide in file explorer")).toBeDefined();
  });
});

type Overrides = Partial<Record<string, unknown>>;

/** Default answers plus per-test replacements; records every call. */
function respondWith(overrides: Overrides): void {
  vi.mocked(invoke).mockImplementation(async (command) => {
    if (command in overrides) {
      const value = overrides[command];
      if (value instanceof Error) throw value;
      return value;
    }
    if (command === "list_skills") return skills;
    if (command === "read_text_file") return markdown;
    if (command === "list_skill_copies") return copies;
    if (command === "skills_disabled_list") return [];
    if (command === "skills_sync") return syncReport;
    if (command === "skills_duplicates") return noDuplicates;
    if (command === "skill_types_get") return { types: {}, icons: {}, auto: {} };
    if (command === "skill_types_set") return undefined;
    if (command === "skill_set_enabled") return "/moved/SKILL.md";
    if (command === "skill_set_enabled_everywhere") return ["/moved/SKILL.md"];
    if (command === "skill_keep") return undefined;
    if (command === "skills_push_one") return syncReport;
    if (command === "skill_places") return places;
    if (command === "skill_provider_set") return ["C:/Users/test/.claude/skills/guide"];
    if (command === "skill_delete_plan") return deletePlan;
    if (command === "skill_delete") return deletePlan.map((target) => target.path);
    if (command === "skill_copy_to_library")
      return "C:/Users/test/.agents/skills/guide/SKILL.md";
    throw new Error(`Unexpected command: ${command}`);
  });
}

function calls(command: string): unknown[] {
  return vi
    .mocked(invoke)
    .mock.calls.filter(([name]) => name === command)
    .map(([, args]) => args);
}

describe("Skills page redesign", () => {
  it("opens and deletes one copy from its path row, removing the whole folder", async () => {
    respondWith({ delete_path: undefined, open_path_with_default_app: undefined });
    await render();
    await click("Preview skill Project guide");
    await click(`Open ${skills[0].path}`);
    expect(calls("open_path_with_default_app")).toEqual([
      { path: skills[0].path },
    ]);
    await click(`Delete ${skills[0].path}`);
    expect(calls("delete_path")).toEqual([]);
    expect(
      document.querySelector('[role="alertdialog"]')?.textContent,
    ).toContain("Delete the folder D:/repo/.agents/skills/guide and everything in it?");
    await click("Delete folder");
    expect(calls("delete_path")).toEqual([
      { path: "D:/repo/.agents/skills/guide" },
    ]);
  });

  it("takes skills in on load and pushes nothing out", async () => {
    localStorage.setItem("monocode.skillsHomeBanner", "adopted");
    respondWith({});
    await render();
    expect(calls("skills_sync")).toEqual([
      { cwd: "D:/repo", adopt: true, push: false },
    ]);
  });

  it("syncs one skill from its row", async () => {
    localStorage.setItem("monocode.skillsHomeBanner", "adopted");
    respondWith({});
    await render();
    await click("Open the details for Project guide");
    await click("Sync Project guide to every provider");
    expect(calls("skills_push_one")).toEqual([{ name: "Project guide" }]);
  });

  it("switches one provider off and leaves the library alone", async () => {
    localStorage.setItem("monocode.skillsHomeBanner", "adopted");
    respondWith({});
    await render();
    await click("Open the details for Project guide");
    expect(calls("skill_places")).toEqual([
      { cwd: "D:/repo", name: "Project guide" },
    ]);
    expect(
      container
        .querySelector("button[aria-label='Sync Project guide to every provider']")
        ?.getAttribute("title"),
    ).toContain("including ones switched off");
    await click("Claude has Project guide");
    expect(calls("skill_provider_set")).toEqual([
      { name: "Project guide", provider: "claude", on: false },
    ]);
  });

  it("lists the folders Delete would remove and keeps project copies unless ticked", async () => {
    localStorage.setItem("monocode.skillsHomeBanner", "adopted");
    respondWith({});
    await render();
    await click("Open the details for Project guide");
    await click("Delete Project guide");
    expect(calls("skill_delete")).toEqual([]);
    expect(container.ownerDocument.body.textContent).toContain(
      "C:/Users/test/.claude/skills/guide",
    );
    await click("Confirm delete");
    expect(calls("skill_delete")).toEqual([
      { cwd: "D:/repo", name: "Project guide", includeProject: false },
    ]);
  });

  it("shows one type at a time from the tabs", async () => {
    await render();
    const tabs = [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    expect(tabs[0].textContent).toMatch(/^All/);
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");
    const review = tabs.find((tab) => tab.textContent?.startsWith("Review"))!;
    await act(async () => review.click());
    expect(review.getAttribute("aria-selected")).toBe("true");
    expect(container.querySelector('[aria-label="Review skills"]')).not.toBeNull();
    expect(container.querySelector('[aria-label="All skills"]')).toBeNull();
  });

  it("lists each provider that has the skill on a compact card", async () => {
    respondWith({
      list_skill_copies: [
        { ...copies[1], name: "Personal guide", source: "agents" },
        {
          ...copies[1],
          name: "Personal guide",
          source: "claude",
          path: "C:/Users/test/.claude/skills/personal/SKILL.md",
        },
        {
          ...copies[1],
          name: "Personal guide",
          source: "codex",
          path: "C:/Users/test/.codex/skills/personal/SKILL.md",
        },
      ],
    });
    await render();
    await click("Open the details for Personal guide");
    expect(
      container.querySelector("[aria-label='On in Agents, Claude, Codex']"),
    ).not.toBeNull();
    expect(container.textContent).toContain("Skills on: 3");
  });

  it("marks the closed row with the providers that hold the skill", async () => {
    respondWith({
      list_skill_copies: [
        { ...copies[1], name: "Personal guide", source: "agents" },
        {
          ...copies[1],
          name: "Personal guide",
          source: "claude",
          path: "C:/Users/test/.claude/skills/personal/SKILL.md",
        },
      ],
    });
    await render();
    const marks = container.querySelector('[aria-label="On in Agents, Claude"]');
    expect(marks).not.toBeNull();
    expect(marks?.childElementCount).toBe(2);
  });

  it("turns old hidden skills off once, then removes the old list", async () => {
    localStorage.removeItem("monocode.skillsOffMigrated");
    saveDisabledSkillPaths([skills[1].path]);
    respondWith({});
    await render();
    expect(calls("skill_set_enabled")).toEqual([
      { path: skills[1].path, enabled: false },
    ]);
    expect(localStorage.getItem("monocode.disabledSkillPaths")).toBeNull();
    expect(localStorage.getItem("monocode.skillsOffMigrated")).toBe("1");

    await act(async () => root.unmount());
    root = createRoot(container);
    await render();
    expect(calls("skill_set_enabled")).toHaveLength(1);
  });

  it("keeps a skill that cannot move hidden after the migration", async () => {
    localStorage.removeItem("monocode.skillsOffMigrated");
    saveDisabledSkillPaths([skills[1].path]);
    respondWith({ skill_set_enabled: new Error("Plugin skills cannot move") });
    await render();
    await clickTab("Inactive");
    expect(loadDisabledSkillPaths()).toEqual([skills[1].path]);
    expect(container.textContent).toContain("Hidden");
  });

  it("gives Plugin and Synced skills badges and no move, delete or sync actions", async () => {
    const plugin: DiscoveredSkill = {
      ...skills[2],
      name: "plugin:helper",
      path: "C:/Users/test/.claude/plugins/p/skills/helper/SKILL.md",
    };
    const synced: DiscoveredSkill = {
      ...skills[2],
      name: "synced-one",
      path: "C:/Users/test/.claude/skills/synced/one/SKILL.md",
    };
    respondWith({ list_skills: [plugin, synced], list_skill_copies: [] });
    await render();
    expect(container.textContent).toContain("Plugin");
    expect(container.textContent).toContain("Synced");
    for (const skill of [plugin, synced]) {
      await click(`Preview skill ${skill.name}`);
      const dialog = document.querySelector('[aria-label="Skill preview"]')!;
      expect(dialog.querySelector('[role="switch"]')).toBeNull();
      expect(
        dialog.querySelector(`[aria-label="Delete ${skill.name}"]`),
      ).toBeNull();
      await click("Close skill preview");
    }
    expect(calls("skill_set_enabled")).toEqual([]);
    expect(calls("skill_keep")).toEqual([]);
  });

  it("turns a skill off from the panel and back on from the Inactive tab", async () => {
    respondWith({});
    await render();
    await click("Preview skill Project guide");
    await click("Project guide on");
    // Off covers every copy of the skill, not just the one on the card.
    expect(calls("skill_set_enabled_everywhere")).toEqual([
      { cwd: "D:/repo", name: "Project guide", enabled: false },
    ]);
    expect(calls("skill_set_enabled")).toEqual([]);

    const off = {
      name: "Project guide",
      description: "",
      path: "C:/Users/test/.monocode/disabled-skills/agents/project/guide/SKILL.md",
      originalPath: skills[0].path,
      source: "agents",
      scope: "project",
    };
    respondWith({ skills_disabled_list: [off], list_skills: [skills[1]] });
    await click("Refresh skills");
    await clickTab("Inactive");
    expect(
      container.querySelector('[aria-label="Inactive skills"]')?.textContent,
    ).toContain("Project guide");
    await click("Turn on Project guide");
    expect(calls("skill_set_enabled_everywhere")).toContainEqual({
      cwd: "D:/repo",
      name: "Project guide",
      enabled: true,
    });
  });

  it("shows the reason when a skill cannot be turned on", async () => {
    respondWith({
      skills_disabled_list: [
        {
          name: "Project guide",
          description: "",
          path: "C:/m/SKILL.md",
          originalPath: skills[0].path,
          source: "agents",
          scope: "project",
        },
      ],
      skill_set_enabled_everywhere: new Error(
        "A skill named Project guide is already there",
      ),
    });
    await render();
    await clickTab("Inactive");
    await click("Turn on Project guide");
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "already there",
    );
  });

  it("stores the type a row is dropped on and shows the context footer", async () => {
    respondWith({});
    await render();
    const transfer = { getData: () => "Project guide", setData: () => {}, effectAllowed: "" };
    const dragged = container.querySelector('li')!;
    const start = Object.assign(
      new Event("dragstart", { bubbles: true, cancelable: true }),
      { dataTransfer: transfer },
    );
    await act(async () => dragged.dispatchEvent(start));
    const column = [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
      (tab) => tab.textContent?.startsWith("Review"),
    )!;
    const drop = Object.assign(
      new Event("drop", { bubbles: true, cancelable: true }),
      { dataTransfer: transfer },
    );
    await act(async () => column.dispatchEvent(drop));
    expect(calls("skill_types_set")).toEqual([
      { types: { types: { "Project guide": "review" }, icons: {}, auto: {} } },
    ]);
    expect(container.textContent).toMatch(/Skills on: 3 · ~\d+(\.\d+)?k context/);
  });

  it("asks before keeping one copy, then calls skill_keep with the rest", async () => {
    const a = {
      path: "C:/Users/test/.agents/skills/guide/SKILL.md",
      source: "agents",
      scope: "user",
      hash: "a",
      description: "",
    };
    const b = {
      path: "C:/Users/test/.claude/skills/guide/SKILL.md",
      source: "claude",
      scope: "user",
      hash: "b",
      description: "",
    };
    respondWith({
      skills_duplicates: {
        different: [{ name: "guide", copies: [a, b] }],
        identical: [{ name: "same", copies: [a, b] }],
        editedOutside: [],
      },
    });
    await render();
    await click("⚠ 1 duplicate · Fix");
    expect(document.body.textContent).toContain("Same name, different text");
    expect(document.body.textContent).toContain("Identical copies");
    await click("Keep guide from agents user");
    expect(calls("skill_keep")).toEqual([]);
    await click("Confirm");
    expect(calls("skill_keep")).toEqual([
      { keepPath: a.path, dropPaths: [b.path] },
    ]);
  });

  it("does not sync into provider folders until Use as home", async () => {
    respondWith({});
    await render();
    expect(calls("skills_sync")).toEqual([]);
  });

  it("offers the ~/.agents/skills home once and adopts on request", async () => {
    respondWith({});
    await render();
    expect(container.textContent).toContain(
      "Keep one copy of your skills in ~/.agents/skills",
    );
    await click("Use as home");
    expect(calls("skills_sync")).toContainEqual({
      cwd: "D:/repo",
      adopt: true,
      push: true,
    });
    expect(localStorage.getItem("monocode.skillsHomeBanner")).toBe("adopted");
    expect(container.textContent).not.toContain("Keep one copy of your skills");
  });

  it("lists copies edited outside MonoCode without touching them", async () => {
    localStorage.setItem("monocode.skillsHomeBanner", "adopted");
    respondWith({
      skills_sync: { ...syncReport, editedOutside: ["guide"] },
    });
    await render();
    expect(
      container.querySelector('[aria-label="Edited outside MonoCode"]')
        ?.textContent,
    ).toContain("guide");
  });

  it("says when there are no skills", async () => {
    respondWith({ list_skills: [], list_skill_copies: [] });
    await render();
    expect(container.textContent).toContain("No skills found.");
  });
});
