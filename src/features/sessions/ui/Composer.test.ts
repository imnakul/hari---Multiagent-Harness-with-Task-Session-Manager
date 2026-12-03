// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mcpInvoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("@tauri-apps/api/core")>();
  return {
    ...original,
    invoke: (command: string, args?: unknown) =>
      command === "mcp_discover" || command === "claude_mcp_list"
        ? mcpInvoke(command, args)
        : original.invoke(command, args),
  };
});

vi.mock("@tauri-apps/api/webview", () => ({
  getCurrentWebview: () => ({ onDragDropEvent: async () => () => {} }),
}));
vi.mock("../../source-control/hooks/useProjectBranches", () => ({
  useProjectBranchesState: () => ({
    branches: {
      current: "mc/greeting",
      detached: false,
      branches: [
        { name: "mc/greeting", remote: null, current: true },
        { name: "main", remote: null, current: false },
      ],
    },
    settled: true,
  }),
}));

import { Composer, ComposerAction } from "./Composer";
import {
  clearMcpSettingsCache,
  loadMcpSettings,
} from "../../settings/model/mcpSettingsCache";
import type { ComposerTurnOptions, Attachment } from "../model/session";
import {
  clearComposerDraft,
  getComposerDraft,
  restoreComposerInput,
  setComposerDraft,
} from "../model/draftCache";
import type { UserQuestionPrompt } from "../model/userQuestion";
import type { McpFormPrompt } from "../model/mcpForm";

function renderAction(
  busy: boolean,
  hasValue: boolean,
  allowBusySubmit = true,
) {
  return renderToStaticMarkup(
    createElement(ComposerAction, {
      busy,
      hasValue,
      allowBusySubmit,
      onSend: vi.fn(),
      onStop: vi.fn(),
    }),
  );
}

describe("ComposerAction", () => {
  it("keeps Stop beside Send when typing during a running turn", () => {
    const empty = renderAction(true, false);
    expect(empty).toContain('aria-label="Stop"');
    expect(empty).not.toContain('aria-label="Send"');

    const typed = renderAction(true, true);
    expect(typed).toContain('aria-label="Send"');
    expect(typed).toContain("composer-send");
    expect(typed).toContain("primary-action");
    expect(typed).toContain('aria-label="Stop"');
  });

  it("keeps Stop while busy when submitting follow-up text is disabled", () => {
    const typed = renderAction(true, true, false);
    expect(typed).toContain('aria-label="Stop"');
    expect(typed).not.toContain('aria-label="Send"');
  });
});

describe("Composer local follow-up controls", () => {
  it("keeps Queue and Stop accessible together", () => {
    const html = renderToStaticMarkup(
      createElement(ComposerAction, {
        busy: true,
        hasValue: true,
        label: "Send",
        actionTooltip: "Queue follow-up",
        actionAriaLabel: "Queue",
        onSend: vi.fn(),
        onStop: vi.fn(),
      }),
    );
    expect(html).toContain('aria-label="Queue"');
    expect(html).toContain('title="Queue follow-up"');
    expect(html).toContain('aria-label="Stop"');
  });
});

describe("Composer question focus", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    clearMcpSettingsCache();
    mcpInvoke.mockReset();
    mcpInvoke.mockImplementation(async (command: string) =>
      command === "mcp_discover"
        ? [
            {
              provider: "claude",
              name: "docs",
              scope: "project",
              configPath: "/repo/.mcp.json",
              transport: "stdio",
            },
            {
              provider: "cursor",
              name: "other",
              scope: "user",
              configPath: "/cursor/mcp.json",
              transport: "stdio",
            },
          ]
        : command === "claude_mcp_list"
          ? "docs: local - ✔ Connected"
          : undefined,
    );
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  const question: UserQuestionPrompt = {
    requestId: 1,
    questions: [
      {
        id: "q1",
        prompt: "Pick one",
        multiSelect: false,
        allowCustom: false,
        options: [{ id: "a", label: "Option A" }],
      },
    ],
  };

  async function renderComposer(
    currentQuestion: UserQuestionPrompt | undefined,
    onQuestionReply: (requestId: number, reply: unknown) => void,
    busy = false,
    focusToken = 0,
    initialDraft?: string,
    onBtwCommand?: (
      text: string,
      options?: { draft?: boolean },
    ) => boolean | void,
    onSubmit: (text: string, attachments: Attachment[]) => void = () => {},
    sessionId?: string,
    harness: "claude" | "codex" = "claude",
    currentForm?: McpFormPrompt,
    onFormReply: (requestId: number, reply: unknown) => void = vi.fn(),
  ) {
    await act(async () =>
      root.render(
        createElement(Composer, {
          key: sessionId,
          focused: true,
          focusToken,
          harness,
          model: "claude-sonnet",
          runtimeMode: "supervised",
          executionCwd: "/repo",
          initialDraft,
          sessionId,
          onDraftChange: sessionId
            ? (text) => setComposerDraft(sessionId, text)
            : undefined,
          hideProjectPicker: true,
          hideBranchPicker: true,
          onFocus: () => {},
          onCwdChange: () => {},
          onModelChange: () => {},
          onRuntimeModeChange: () => {},
          onSubmit,
          onBtwCommand,
          question: currentQuestion,
          form: currentForm,
          onFormReply,
          onQuestionReply,
          busy,
        }),
      ),
    );
  }

  it("keeps interactive chat free of a terminal panel and a native execution select", async () => {
    await act(async () => root.render(createElement(Composer, {
      harness: "claude", model: "claude:sonnet-5", modelSettings: { claudeExecution: "interactive" },
      runtimeMode: "supervised", cwd: "/repo", executionCwd: "/repo", sessionId: "interactive-ui",
      hideProjectPicker: true, hideBranchPicker: true,
      onFocus: vi.fn(), onCwdChange: vi.fn(), onModelChange: vi.fn(), onRuntimeModeChange: vi.fn(), onSubmit: vi.fn(),
    })));
    expect(container.querySelector('select[aria-label="Claude Code execution"]')).toBeNull();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(container.textContent).not.toContain("Claude native terminal");
    expect(container.textContent).toContain("Interactive");
  });

  it.each([
    [{ claudeExecution: "interactive" }, false, "A task list you and Claude both edit"],
    [{}, true, "This chat's worktree was removed"],
    [{}, false, "A task list you and Claude both edit"],
  ] as const)(
    "the + menu's Tasks row says why it cannot turn on (L-466): %o removed=%s",
    async (modelSettings, worktreeRemoved, subtitle) => {
      const onTasksToggle = vi.fn();
      await act(async () =>
        root.render(
          createElement(Composer, {
            harness: "claude", model: "claude-sonnet", modelSettings: { ...modelSettings },
            worktreeRemoved, runtimeMode: "supervised", cwd: "/repo", executionCwd: "/repo",
            hideProjectPicker: true, hideBranchPicker: true,
            onFocus: vi.fn(), onCwdChange: vi.fn(), onModelChange: vi.fn(),
            onRuntimeModeChange: vi.fn(), onSubmit: vi.fn(), onTasksToggle,
          }),
        ),
      );
      await act(async () =>
        container.querySelector<HTMLButtonElement>('[aria-label="Add files or choose a mode"]')!.click(),
      );
      const row = [...document.querySelectorAll<HTMLButtonElement>("[data-composer-plus] button")]
        .find((button) => button.textContent?.startsWith("Tasks"))!;
      expect(row.textContent).toContain(subtitle);
      const blocked = subtitle !== "A task list you and Claude both edit";
      expect(row.disabled).toBe(blocked);
      await act(async () => row.click());
      expect(onTasksToggle).toHaveBeenCalledTimes(blocked ? 0 : 1);
    },
  );

  it("keeps every + menu row on the gliding hover; Cloud moved to Work in", async () => {
    const setActive = vi.fn();
    await act(async () =>
      root.render(
        createElement(Composer, {
          harness: "claude",
          model: "claude-sonnet",
          runtimeMode: "supervised",
          cwd: "/repo",
          executionCwd: "/repo",
          hideProjectPicker: true,
          hideBranchPicker: true,
          onFocus: vi.fn(),
          onCwdChange: vi.fn(),
          onModelChange: vi.fn(),
          onRuntimeModeChange: vi.fn(),
          onSubmit: vi.fn(),
          cloudLaunch: {
            active: false,
            canLaunch: false,
            launch: vi.fn(async () => true),
            resetToLocal: vi.fn(),
            setActive,
            panel: null,
          },
        }),
      ),
    );
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>(
          '[aria-label="Add files or choose a mode"]',
        )!
        .click(),
    );
    const menu = document.querySelector<HTMLElement>("[data-composer-plus]")!;
    const rows = [...menu.querySelectorAll<HTMLButtonElement>("button")];
    expect(rows.length).toBeGreaterThan(1);
    for (const row of rows)
      expect(row.hasAttribute("data-shared-hover-item")).toBe(true);
    // Where a session runs is chosen in "Work in" beside the branch now.
    expect(rows.some((row) => row.textContent?.includes("Cloud session"))).toBe(
      false,
    );
    expect(setActive).not.toHaveBeenCalled();
  });

  it.each([true, false])(
    "routes normal composer Cloud send without a local turn (launch succeeds=%s)",
    async (succeeds) => {
      const launch = vi.fn(async () => succeeds);
      const onSubmit = vi.fn();
      await act(async () =>
        root.render(
          createElement(Composer, {
            harness: "claude",
            model: "claude-sonnet",
            runtimeMode: "supervised",
            cwd: "/repo",
            executionCwd: "/repo",
            initialDraft: "Work in cloud",
            hideProjectPicker: true,
            hideBranchPicker: true,
            onFocus: vi.fn(),
            onCwdChange: vi.fn(),
            onModelChange: vi.fn(),
            onRuntimeModeChange: vi.fn(),
            onSubmit,
            cloudLaunch: {
              active: true,
              canLaunch: true,
              launch,
              resetToLocal: vi.fn(),
              panel: null,
              setActive: vi.fn(),
            },
          }),
        ),
      );
      // Cloud is chosen from the + menu now; there is no Local | Cloud switch.
      expect(
        container.querySelector('[aria-label="Where this session runs"]'),
      ).toBeNull();
      await act(async () =>
        container
          .querySelector<HTMLButtonElement>('[aria-label="Send"]')!
          .click(),
      );
      expect(launch).toHaveBeenCalledExactlyOnceWith(
        "Work in cloud",
        [],
        false,
      );
      expect(onSubmit).not.toHaveBeenCalled();
      expect(container.querySelector("textarea")?.value).toBe(
        succeeds ? "" : "Work in cloud",
      );
    },
  );

  it("blocks both button and keyboard Cloud send while the launcher cannot start", async () => {
    const launch = vi.fn(async () => true);
    const onSubmit = vi.fn();
    await act(async () =>
      root.render(
        createElement(Composer, {
          harness: "codex",
          model: "gpt-5",
          runtimeMode: "supervised",
          cwd: "/repo",
          executionCwd: "/repo",
          initialDraft: "Work in cloud",
          hideProjectPicker: true,
          hideBranchPicker: true,
          onFocus: vi.fn(),
          onCwdChange: vi.fn(),
          onModelChange: vi.fn(),
          onRuntimeModeChange: vi.fn(),
          onSubmit,
          cloudLaunch: {
            active: true,
            canLaunch: false,
            launch,
            resetToLocal: vi.fn(),
            setActive: vi.fn(),
            panel: null,
          },
        }),
      ),
    );
    expect(
      container.querySelector<HTMLButtonElement>('[aria-label="Send"]')
        ?.disabled,
    ).toBe(true);
    await act(async () =>
      container.querySelector("textarea")!.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          cancelable: true,
        }),
      ),
    );
    expect(launch).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(container.querySelector("textarea")?.value).toBe("Work in cloud");
  });

  it("Up in an empty box recalls this chat's sent messages (L-231)", async () => {
    await act(async () =>
      root.render(
        createElement(Composer, {
          harness: "codex",
          model: "gpt-5",
          runtimeMode: "supervised",
          executionCwd: "/repo",
          hideProjectPicker: true,
          hideBranchPicker: true,
          blocks: [
            { id: "1", role: "user", text: "older" },
            { id: "2", role: "assistant", text: "reply" },
            { id: "3", role: "user", text: "newer" },
          ],
          onFocus: vi.fn(),
          onCwdChange: vi.fn(),
          onModelChange: vi.fn(),
          onRuntimeModeChange: vi.fn(),
          onSubmit: vi.fn(),
        }),
      ),
    );
    const textarea = container.querySelector("textarea")!;
    const press = (key: string) =>
      act(async () =>
        textarea.dispatchEvent(
          new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
        ),
      );
    await press("ArrowUp");
    expect(textarea.value).toBe("newer");
    await press("ArrowUp");
    expect(textarea.value).toBe("older");
    await press("ArrowDown");
    expect(textarea.value).toBe("newer");
    await press("ArrowDown");
    expect(textarea.value).toBe("");
  });

  it("shows questions before forms and shows a form when no question is pending", async () => {
    const form: McpFormPrompt = {
      requestId: 2,
      serverName: "Docs",
      message: "Fill in these details",
      fields: [{ key: "name", label: "Name", required: true, kind: "text" }],
    };
    const onFormReply = vi.fn();
    await renderComposer(
      question,
      vi.fn(),
      false,
      0,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      form,
      onFormReply,
    );

    expect(container.textContent).toContain("Pick one");
    expect(container.textContent).not.toContain("Fill in these details");

    await renderComposer(
      undefined,
      vi.fn(),
      false,
      0,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      form,
      onFormReply,
    );

    expect(container.textContent).toContain("Fill in these details");
    expect(container.querySelector('input[id="mcp-form-2-0"]')).not.toBeNull();
  });

  it.each([
    ["/btw", ""],
    ["/btw some text here...", "some text here..."],
  ])("routes %s to BTW instead of the main submit", async (draft, text) => {
    const onBtwCommand = vi.fn(() => true);
    const onSubmit = vi.fn();
    await renderComposer(
      undefined,
      vi.fn(),
      false,
      0,
      draft,
      onBtwCommand,
      onSubmit,
    );
    const textarea = container.querySelector("textarea")!;
    await act(async () =>
      textarea.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          cancelable: true,
        }),
      ),
    );
    expect(onBtwCommand).toHaveBeenCalledWith(text);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(textarea.value).toBe("");
  });

  async function typeInto(textarea: HTMLTextAreaElement, value: string) {
    await act(async () => {
      textarea.value = value;
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  it("opens BTW as soon as `/btw ` is typed and hands over the rest", async () => {
    const onBtwCommand = vi.fn(() => true);
    await renderComposer(undefined, vi.fn(), false, 0, undefined, onBtwCommand);
    const textarea = container.querySelector("textarea")!;
    await typeInto(textarea, "/btw");
    expect(onBtwCommand).not.toHaveBeenCalled();

    await typeInto(textarea, "/btw why");
    expect(onBtwCommand).toHaveBeenCalledWith("why", { draft: true });
    expect(textarea.value).toBe("");
  });

  it("leaves a typed `/btw ` alone when BTW is unavailable", async () => {
    const onBtwCommand = vi.fn(() => false);
    await renderComposer(undefined, vi.fn(), false, 0, undefined, onBtwCommand);
    const textarea = container.querySelector("textarea")!;
    await typeInto(textarea, "/btw ");
    expect(textarea.value).toBe("/btw ");
  });

  it("opens a searchable MCP picker and sends selected context", async () => {
    const onSubmit = vi.fn();
    const onOpen = vi.fn();
    window.addEventListener("monocode:open-mcp-settings", onOpen);
    try {
      await renderComposer(
        undefined,
        vi.fn(),
        false,
        0,
        "/mcp",
        undefined,
        onSubmit,
      );
      const textarea = container.querySelector("textarea")!;
      await act(async () =>
        textarea.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Enter",
            bubbles: true,
            cancelable: true,
          }),
        ),
      );
      expect(container.querySelector("[data-mcp-picker]")).not.toBeNull();
      expect(container.textContent).toContain("docs");
      expect(container.textContent).toContain("other");
      const unavailable = [
        ...container.querySelectorAll<HTMLButtonElement>(
          '[data-mcp-picker] [role="option"]',
        ),
      ].find((button) => button.textContent?.includes("other"))!;
      expect(unavailable.disabled).toBe(true);
      const search = container.querySelector<HTMLInputElement>(
        '[aria-label="Search MCP servers"]',
      )!;
      await act(async () => {
        Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        )!.set!.call(search, "docs");
        search.dispatchEvent(new Event("input", { bubbles: true }));
      });
      expect(
        container.querySelector("[data-mcp-picker]")?.textContent,
      ).not.toContain("other");
      const available = [
        ...container.querySelectorAll<HTMLButtonElement>(
          '[data-mcp-picker] [role="option"]',
        ),
      ].find((button) => button.textContent?.includes("docs"))!;
      await act(async () => available.click());
      expect(textarea.value).toBe("@mcp/docs ");
      expect(
        container.querySelector('[data-mcp-tag="@mcp/docs"]'),
      ).not.toBeNull();
      expect(
        container.querySelector('[aria-label="Selected MCP context"]'),
      ).toBeNull();
      await typeInto(textarea, `${textarea.value}Find the docs`);
      await act(async () =>
        textarea.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Enter",
            bubbles: true,
            cancelable: true,
          }),
        ),
      );
      expect(onSubmit).toHaveBeenCalledWith(
        expect.stringContaining('"docs" (claude)'),
        expect.any(Array),
        expect.any(Object),
      );
      expect(container.querySelector('[data-mcp-tag="@mcp/docs"]')).toBeNull();
      expect(onOpen).not.toHaveBeenCalled();
      expect(textarea.value).toBe("");
    } finally {
      window.removeEventListener("monocode:open-mcp-settings", onOpen);
    }
  });

  it("reuses MCP discovery on reopen and applies shared settings refreshes", async () => {
    await renderComposer(undefined, vi.fn(), false, 0, "/mcp");
    const textarea = container.querySelector("textarea")!;
    const enter = () =>
      textarea.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          cancelable: true,
        }),
      );
    await act(async () => enter());
    expect(mcpInvoke).toHaveBeenCalledTimes(2);
    await act(async () =>
      container
        .querySelector('[aria-label="Search MCP servers"]')!
        .dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
        ),
    );
    await typeInto(textarea, "/mcp");
    await act(async () => enter());
    expect(container.querySelector("[data-mcp-picker]")).not.toBeNull();
    expect(mcpInvoke).toHaveBeenCalledTimes(2);

    mcpInvoke.mockImplementation(async (command: string) =>
      command === "mcp_discover"
        ? [
            {
              provider: "claude",
              name: "docs",
              scope: "project",
              configPath: "/repo/.mcp.json",
              transport: "stdio",
              enabled: false,
            },
          ]
        : "docs: local - Connected",
    );
    await act(async () => {
      await loadMcpSettings("/repo", true);
    });
    const docs = container.querySelector<HTMLButtonElement>(
      '[data-mcp-picker] [role="option"]',
    )!;
    expect(docs.disabled).toBe(true);
    expect(docs.textContent).toContain("Disabled in provider configuration");
    expect(mcpInvoke).toHaveBeenCalledTimes(4);
  });

  it("shows four MCP rows at a time and dismisses on outside click or Escape", async () => {
    mcpInvoke.mockImplementation(async (command: string) =>
      command === "mcp_discover"
        ? Array.from({ length: 6 }, (_, index) => ({
            provider: "claude",
            name: `server-${index}`,
            scope: "project",
            configPath: "/repo/.mcp.json",
            transport: "stdio",
          }))
        : "",
    );
    await renderComposer(undefined, vi.fn(), false, 0, "/mcp");
    const textarea = container.querySelector("textarea")!;
    const openPicker = async () => {
      await act(async () =>
        textarea.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Enter",
            bubbles: true,
            cancelable: true,
          }),
        ),
      );
    };
    await openPicker();

    const list = container.querySelector<HTMLElement>(
      '[data-mcp-picker] [role="listbox"]',
    )!;
    expect(list.querySelectorAll('[role="option"]')).toHaveLength(6);
    expect(list.classList.contains("max-h-[min(184px,45vh)]")).toBe(true);
    expect(
      list.querySelector('[role="option"]')?.classList.contains("h-11"),
    ).toBe(true);
    expect(container.querySelector("[data-mcp-picker]")?.className).toContain(
      "bg-content/5",
    );
    const searchInput = container.querySelector<HTMLInputElement>(
      '[aria-label="Search MCP servers"]',
    )!;
    const options = list.querySelectorAll<HTMLButtonElement>('[role="option"]');
    expect(searchInput.getAttribute("aria-controls")).toBe(list.id);
    await act(async () => options[1].focus());
    expect(options[1].getAttribute("aria-selected")).toBe("true");
    expect(searchInput.getAttribute("aria-activedescendant")).toBe(
      options[1].id,
    );
    await act(async () => {
      searchInput.focus();
      for (const key of ["ArrowDown", "Enter", "Escape"]) {
        searchInput.dispatchEvent(
          new KeyboardEvent("keydown", {
            key,
            bubbles: true,
            isComposing: true,
          }),
        );
      }
    });
    expect(container.querySelector("[data-mcp-picker]")).not.toBeNull();
    expect(container.textContent).not.toContain("MCP: server-");

    const outside = document.createElement("button");
    document.body.append(outside);
    await act(async () => {
      outside.focus();
      outside.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    expect(container.querySelector("[data-mcp-picker]")).toBeNull();
    expect(document.activeElement).toBe(outside);
    outside.remove();

    await typeInto(textarea, "/mcp");
    await openPicker();
    const search = container.querySelector<HTMLInputElement>(
      '[aria-label="Search MCP servers"]',
    )!;
    await act(async () =>
      search.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      ),
    );
    expect(container.querySelector("[data-mcp-picker]")).toBeNull();
    expect(document.activeElement).toBe(textarea);

    await typeInto(textarea, "/mcp");
    await openPicker();
    const close = container.querySelector<HTMLButtonElement>(
      '[aria-label="Close MCP picker"]',
    )!;
    expect(close.title).toContain("Esc");
    await act(async () => close.click());
    expect(container.querySelector("[data-mcp-picker]")).toBeNull();
  });

  it("removes MCP context when its inline tag is deleted", async () => {
    const onSubmit = vi.fn();
    await renderComposer(
      undefined,
      vi.fn(),
      false,
      0,
      "/mcp",
      undefined,
      onSubmit,
    );
    const textarea = container.querySelector("textarea")!;
    await act(async () =>
      textarea.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          cancelable: true,
        }),
      ),
    );
    const docs = [
      ...container.querySelectorAll<HTMLButtonElement>(
        '[data-mcp-picker] [role="option"]',
      ),
    ].find((button) => button.textContent?.includes("docs"))!;
    await act(async () => docs.click());
    expect(textarea.value).toContain("@mcp/docs");
    await typeInto(textarea, "Find the docs");
    expect(container.querySelector("[data-mcp-tag]")).toBeNull();
    await act(async () =>
      textarea.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          cancelable: true,
        }),
      ),
    );
    expect(onSubmit).toHaveBeenCalledWith(
      "Find the docs",
      expect.any(Array),
      expect.any(Object),
    );
  });

  it("inserts an MCP tag beside existing composer text", async () => {
    await renderComposer(undefined, vi.fn());
    const textarea = container.querySelector("textarea")!;
    await typeInto(textarea, "sad /mcp");
    const command = [
      ...container.querySelectorAll<HTMLButtonElement>(
        '[data-skill-picker] [role="option"]',
      ),
    ].find((button) => button.textContent?.includes("/mcp"))!;
    expect(command).toBeDefined();
    await act(async () => command.click());
    const docs = [
      ...container.querySelectorAll<HTMLButtonElement>(
        '[data-mcp-picker] [role="option"]',
      ),
    ].find((button) => button.textContent?.includes("docs"))!;
    await act(async () => docs.click());
    expect(textarea.value).toBe("sad @mcp/docs ");
    expect(
      container.querySelector('[data-mcp-tag="@mcp/docs"]'),
    ).not.toBeNull();
  });

  it("restores a Codex MCP tag and its context after switching sessions", async () => {
    mcpInvoke.mockImplementation(async (command: string) =>
      command === "mcp_discover"
        ? [
            {
              provider: "codex",
              name: "docs",
              scope: "user",
              configPath: "/codex/config.toml",
              transport: "stdio",
            },
          ]
        : "",
    );
    const onSubmit = vi.fn();
    try {
      await renderComposer(
        undefined,
        vi.fn(),
        false,
        0,
        "/mcp",
        undefined,
        onSubmit,
        "mcp-session-one",
        "codex",
      );
      let textarea = container.querySelector("textarea")!;
      await act(async () =>
        textarea.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Enter",
            bubbles: true,
            cancelable: true,
          }),
        ),
      );
      const docs = container.querySelector<HTMLButtonElement>(
        '[data-mcp-picker] [role="option"]',
      )!;
      expect(mcpInvoke).not.toHaveBeenCalledWith(
        "claude_mcp_list",
        expect.anything(),
      );
      await act(async () => docs.click());
      expect(textarea.value).toContain("@mcp/docs");
      expect(container.querySelector("[data-mcp-tag] svg")).toBeNull();

      await renderComposer(
        undefined,
        vi.fn(),
        false,
        0,
        "Other draft",
        undefined,
        onSubmit,
        "mcp-session-two",
        "codex",
      );
      expect(container.querySelector("[data-mcp-tag]")).toBeNull();

      await renderComposer(
        undefined,
        vi.fn(),
        false,
        0,
        getComposerDraft("mcp-session-one"),
        undefined,
        onSubmit,
        "mcp-session-one",
        "codex",
      );
      textarea = container.querySelector("textarea")!;
      expect(textarea.value).toContain("@mcp/docs");
      expect(
        container.querySelector('[data-mcp-tag="@mcp/docs"]'),
      ).not.toBeNull();
      await typeInto(textarea, `${textarea.value}Use docs`);
      await act(async () =>
        textarea.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Enter",
            bubbles: true,
            cancelable: true,
          }),
        ),
      );
      expect(onSubmit).toHaveBeenCalledWith(
        expect.stringContaining('"docs" (codex)'),
        expect.any(Array),
        expect.any(Object),
      );
    } finally {
      clearComposerDraft("mcp-session-one");
      clearComposerDraft("mcp-session-two");
    }
  });

  it("keeps the draft when onBtwCommand rejects the command", async () => {
    const onBtwCommand = vi.fn(() => false);
    const onSubmit = vi.fn();
    await renderComposer(
      undefined,
      vi.fn(),
      false,
      0,
      "/btw",
      onBtwCommand,
      onSubmit,
    );
    const textarea = container.querySelector("textarea")!;
    await act(async () =>
      textarea.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          cancelable: true,
        }),
      ),
    );
    expect(onBtwCommand).toHaveBeenCalledWith("");
    expect(onSubmit).not.toHaveBeenCalled();
    expect(textarea.value).toBe("/btw");
  });

  // Focus mode (L-160): the workspace pane stays mounted, hidden, while the
  // Focus pane shows a second composer for the same chat.
  it("keeps text typed in a second composer for the same chat", async () => {
    const sessionId = "focus-shared";
    clearComposerDraft(sessionId);
    const pane = (focusOpen: boolean, render: number) =>
      createElement(
        "div",
        null,
        createElement(Composer, {
          key: "workspace",
          "data-render": render,
          enabled: !focusOpen,
          focused: !focusOpen,
          harness: "claude",
          model: "claude-sonnet",
          runtimeMode: "supervised",
          executionCwd: "/repo",
          sessionId,
          initialDraft: getComposerDraft(sessionId),
          // A fresh callback every render, as SessionPane passes it.
          onDraftChange: (text: string) => setComposerDraft(sessionId, text),
          hideProjectPicker: true,
          hideBranchPicker: true,
          onFocus: () => {},
          onCwdChange: () => {},
          onModelChange: () => {},
          onRuntimeModeChange: () => {},
          onSubmit: () => {},
        } as Parameters<typeof Composer>[0]),
        focusOpen
          ? createElement(Composer, {
              key: "focus",
              focused: true,
              harness: "claude",
              model: "claude-sonnet",
              runtimeMode: "supervised",
              executionCwd: "/repo",
              sessionId,
              initialDraft: getComposerDraft(sessionId),
              onDraftChange: (text: string) => setComposerDraft(sessionId, text),
              hideProjectPicker: true,
              hideBranchPicker: true,
              onFocus: () => {},
              onCwdChange: () => {},
              onModelChange: () => {},
              onRuntimeModeChange: () => {},
              onSubmit: () => {},
            })
          : null,
      );

    await act(async () => root.render(pane(false, 0)));
    const workspace = () => container.querySelectorAll("textarea")[0]!;
    await typeInto(workspace(), "typed before Focus");

    await act(async () => root.render(pane(true, 1)));
    const focusBox = container.querySelectorAll("textarea")[1]!;
    expect(focusBox.value).toBe("typed before Focus");
    await typeInto(focusBox, "typed in Focus");
    // Anything else in the app re-renders the hidden workspace pane.
    await act(async () => root.render(pane(true, 2)));
    expect(getComposerDraft(sessionId)).toBe("typed in Focus");

    await act(async () => root.render(pane(false, 3)));
    expect(workspace().value).toBe("typed in Focus");
    expect(getComposerDraft(sessionId)).toBe("typed in Focus");
    clearComposerDraft(sessionId);
  });

  it("clears the draft when the reset token advances", async () => {
    const onDraftChange = vi.fn();
    const props = {
      focused: true,
      harness: "claude" as const,
      model: "claude-sonnet",
      runtimeMode: "supervised" as const,
      executionCwd: "/repo",
      hideProjectPicker: true,
      hideBranchPicker: true,
      initialDraft: "something here...",
      draftResetToken: 1,
      onDraftChange,
      onFocus: vi.fn(),
      onCwdChange: vi.fn(),
      onModelChange: vi.fn(),
      onRuntimeModeChange: vi.fn(),
      onSubmit: vi.fn(),
    };
    await act(async () => root.render(createElement(Composer, props)));
    expect(container.querySelector("textarea")?.value).toBe(
      "something here...",
    );

    await act(async () =>
      root.render(createElement(Composer, { ...props, draftResetToken: 2 })),
    );
    expect(container.querySelector("textarea")?.value).toBe("");
    expect(onDraftChange).toHaveBeenLastCalledWith("");
  });

  it("restores a failed async prompt without replacing newer text or attachments", async () => {
    const originalAttachment: Attachment = {
      id: "failed-sidechat-file",
      name: "diagram.png",
      mimeType: "image/png",
      kind: "image",
      size: 12,
      data: "iVBORw0KGgo=",
    };
    const newerAttachment: Attachment = {
      id: "newer-composer-file",
      name: "notes.txt",
      mimeType: "text/plain",
      kind: "file",
      size: 8,
      path: "/repo/notes.txt",
    };
    const onDraftChange = vi.fn();
    await act(async () =>
      root.render(
        createElement(Composer, {
          sessionId: "sidechat-restore",
          focused: true,
          harness: "claude" as const,
          model: "claude-sonnet",
          runtimeMode: "supervised" as const,
          executionCwd: "/repo",
          hideProjectPicker: true,
          hideBranchPicker: true,
          initialDraft: "",
          onDraftChange,
          onFocus: vi.fn(),
          onCwdChange: vi.fn(),
          onModelChange: vi.fn(),
          onRuntimeModeChange: vi.fn(),
          onSubmit: vi.fn(),
        }),
      ),
    );

    await act(async () =>
      restoreComposerInput({
        sessionId: "sidechat-restore",
        text: "A newer question",
        attachments: [newerAttachment],
      }),
    );
    await act(async () =>
      restoreComposerInput({
        sessionId: "sidechat-restore",
        text: "Ask about this diagram",
        attachments: [originalAttachment],
      }),
    );

    expect(container.querySelector("textarea")?.value).toBe(
      "Ask about this diagram\n\nA newer question",
    );
    expect(
      container.querySelector('button[aria-label="Remove diagram.png"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('button[aria-label="Remove notes.txt"]'),
    ).not.toBeNull();
    expect(getComposerDraft("sidechat-restore")).toBe(
      "Ask about this diagram\n\nA newer question",
    );
  });

  it("keeps drafts and blocks sending until a working copy is selected", async () => {
    const onSubmit = vi.fn();
    const props = {
      harness: "claude" as const,
      model: "claude-sonnet",
      runtimeMode: "supervised" as const,
      executionCwd: "/deleted-worktree",
      hideProjectPicker: true,
      hideBranchPicker: true,
      initialDraft: "Continue this feature",
      onFocus: vi.fn(),
      onCwdChange: vi.fn(),
      onModelChange: vi.fn(),
      onRuntimeModeChange: vi.fn(),
      onSubmit,
    };
    await act(async () =>
      root.render(createElement(Composer, { ...props, worktreeRemoved: true })),
    );
    const textarea = container.querySelector("textarea")!;
    const send = container.querySelector<HTMLButtonElement>(
      '[aria-label="Send"]',
    )!;
    expect(send.disabled).toBe(true);
    expect(textarea.placeholder).toContain("Select a branch or worktree");
    await act(async () =>
      textarea.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          cancelable: true,
        }),
      ),
    );
    expect(onSubmit).not.toHaveBeenCalled();
    expect(textarea.value).toBe("Continue this feature");
    await act(async () =>
      root.render(
        createElement(Composer, { ...props, worktreeRemoved: false }),
      ),
    );
    expect(send.disabled).toBe(false);
    await act(async () => send.click());
    expect(onSubmit).toHaveBeenCalledWith("Continue this feature", [], {
      intent: "default",
    });
  });

  it("places the caret at the end of an initial draft", async () => {
    const initialDraft = "Comment on src/App.tsx:42\n\n";
    await renderComposer(undefined, vi.fn(), false, 0, initialDraft);

    const textarea = container.querySelector("textarea")!;
    expect(textarea.value).toBe(initialDraft);
    expect(textarea.selectionStart).toBe(initialDraft.length);
    expect(textarea.selectionEnd).toBe(initialDraft.length);
  });

  it("offers /operator in the slash picker and submits it as a local command", async () => {
    const onSubmit = vi.fn(() => true);
    await act(async () =>
      root.render(
        createElement(Composer, {
          focused: true,
          harness: "claude",
          model: "claude-sonnet",
          runtimeMode: "supervised",
          executionCwd: "/repo",
          initialDraft: "/operator",
          hideProjectPicker: true,
          hideBranchPicker: true,
          onFocus: vi.fn(),
          onCwdChange: vi.fn(),
          onModelChange: vi.fn(),
          onRuntimeModeChange: vi.fn(),
          onSubmit,
        }),
      ),
    );
    const textarea = container.querySelector("textarea")!;
    await act(async () =>
      textarea.dispatchEvent(new Event("input", { bubbles: true })),
    );
    const command = Array.from(
      container.querySelectorAll<HTMLButtonElement>('[role="option"]'),
    ).find((button) => button.textContent?.includes("/operator"));
    expect(command).toBeDefined();
    await act(async () => command!.click());
    expect(textarea.value).toBe("/operator ");
    expect(
      container.querySelector('[aria-label="Turn off Operator"]'),
    ).not.toBeNull();
    await act(async () => {
      textarea.value += "list my notes";
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[aria-label="Send"]')!
        .click(),
    );
    expect(onSubmit).toHaveBeenCalledWith("/operator list my notes", [], {
      intent: "default",
    });
  });

  it.each([false, true])(
    "keeps Operator visible after restoration and plain follow-ups (compact=%s)",
    async (compact) => {
      const onSubmit = vi.fn(() => true);
      const props = {
        focused: true,
        compact,
        harness: "claude" as const,
        model: "claude-sonnet",
        runtimeMode: "supervised" as const,
        executionCwd: "/repo",
        initialDraft: "Continue the next task",
        hideProjectPicker: true,
        hideBranchPicker: true,
        onFocus: vi.fn(),
        onCwdChange: vi.fn(),
        onModelChange: vi.fn(),
        onRuntimeModeChange: vi.fn(),
        onSubmit,
        blocks: [
          {
            id: "operator-turn",
            role: "user" as const,
            text: "Check my tasks",
            monocode: true,
          },
        ],
      };
      await act(async () =>
        root.render(createElement(Composer, { ...props, key: "restored" })),
      );
      expect(
        container.querySelector(
          '[role="status"][aria-label^="Operator access enabled"]',
        ),
      ).not.toBeNull();
      expect(
        container.querySelector('[aria-label="Turn off Operator"]'),
      ).toBeNull();
      await act(async () =>
        container
          .querySelector<HTMLButtonElement>('[aria-label="Send"]')!
          .click(),
      );
      expect(onSubmit).toHaveBeenCalledWith("Continue the next task", [], {
        intent: "default",
      });
      expect(
        container.querySelector(
          '[role="status"][aria-label^="Operator access enabled"]',
        ),
      ).not.toBeNull();
      await act(async () =>
        root.render(createElement(Composer, { ...props, key: "remounted" })),
      );
      expect(
        container.querySelector(
          '[role="status"][aria-label^="Operator access enabled"]',
        ),
      ).not.toBeNull();
    },
  );

  it("does not display persistent Operator access for an unsent draft", async () => {
    await act(async () =>
      root.render(
        createElement(Composer, {
          focused: true,
          harness: "claude",
          model: "claude-sonnet",
          runtimeMode: "supervised",
          executionCwd: "/repo",
          hideProjectPicker: true,
          hideBranchPicker: true,
          onFocus: vi.fn(),
          onCwdChange: vi.fn(),
          onModelChange: vi.fn(),
          onRuntimeModeChange: vi.fn(),
          onSubmit: vi.fn(),
          blocks: [
            {
              id: "draft",
              role: "user",
              text: "Check tasks",
              monocode: true,
              draft: true,
            },
          ],
        }),
      ),
    );
    expect(
      container.querySelector(
        '[role="status"][aria-label^="Operator access enabled"]',
      ),
    ).toBeNull();
  });

  it("turns persisted Operator access off without resending its activation command", async () => {
    const onDisable = vi.fn();
    const onSubmit = vi.fn(() => true);
    const blocks = [
      { id: "on", role: "user" as const, text: "Check tasks", monocode: true },
    ];
    const props = {
      focused: true,
      harness: "claude" as const,
      model: "claude-sonnet",
      runtimeMode: "supervised" as const,
      executionCwd: "/repo",
      hideProjectPicker: true,
      hideBranchPicker: true,
      initialDraft: "Ordinary follow-up",
      onFocus: vi.fn(),
      onCwdChange: vi.fn(),
      onModelChange: vi.fn(),
      onRuntimeModeChange: vi.fn(),
      onSubmit,
      onOperatorDisable: onDisable,
      blocks,
    };
    await act(async () => root.render(createElement(Composer, props)));
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[aria-label="Turn off Operator"]')!
        .click(),
    );
    expect(onDisable).toHaveBeenCalledOnce();
    await act(async () =>
      root.render(
        createElement(Composer, {
          ...props,
          blocks: [
            ...blocks,
            {
              id: "off",
              role: "system",
              text: "Operator off",
              operatorAccess: false,
            },
          ],
        }),
      ),
    );
    expect(
      container.querySelector('[aria-label="Turn off Operator"]'),
    ).toBeNull();
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[aria-label="Send"]')!
        .click(),
    );
    expect(onSubmit).toHaveBeenCalledWith("Ordinary follow-up", [], {
      intent: "default",
    });
  });

  it.each([{ busy: true }, { externalTurnActive: true }])(
    "waits for an active turn before revoking saved Operator access (%o)",
    async (active) => {
      const onDisable = vi.fn();
      await act(async () =>
        root.render(
          createElement(Composer, {
            focused: true,
            harness: "claude",
            model: "claude-sonnet",
            runtimeMode: "supervised",
            executionCwd: "/repo",
            hideProjectPicker: true,
            hideBranchPicker: true,
            onFocus: vi.fn(),
            onCwdChange: vi.fn(),
            onModelChange: vi.fn(),
            onRuntimeModeChange: vi.fn(),
            onSubmit: vi.fn(),
            onOperatorDisable: onDisable,
            blocks: [
              { id: "on", role: "user", text: "Check tasks", monocode: true },
            ],
            ...active,
          }),
        ),
      );
      const off = container.querySelector<HTMLButtonElement>(
        '[aria-label="Turn off Operator"]',
      );
      expect(off?.disabled).toBe(true);
      expect(off?.title).toContain("after the current turn finishes");
      await act(async () => off?.click());
      expect(onDisable).not.toHaveBeenCalled();
    },
  );

  it("keeps /plan in the text beside its pill and submits with the plan intent", async () => {
    const onSubmit = vi.fn(() => true);
    await act(async () =>
      root.render(
        createElement(Composer, {
          focused: true,
          harness: "claude",
          model: "claude-sonnet",
          runtimeMode: "supervised",
          executionCwd: "/repo",
          initialDraft: "/pla",
          hideProjectPicker: true,
          hideBranchPicker: true,
          onFocus: vi.fn(),
          onCwdChange: vi.fn(),
          onModelChange: vi.fn(),
          onRuntimeModeChange: vi.fn(),
          onSubmit,
        }),
      ),
    );
    const textarea = container.querySelector("textarea")!;
    await act(async () =>
      textarea.dispatchEvent(new Event("input", { bubbles: true })),
    );
    const command = Array.from(
      container.querySelectorAll<HTMLButtonElement>('[role="option"]'),
    ).find((button) => button.textContent?.includes("/plan"));
    await act(async () => command!.click());
    expect(textarea.value).toBe("/plan ");
    expect(
      container.querySelector('[aria-label="Turn off Plan mode"]'),
    ).not.toBeNull();
    await act(async () => {
      textarea.value += "sketch the refactor";
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[aria-label="Send"]')!
        .click(),
    );
    expect(onSubmit).toHaveBeenLastCalledWith("sketch the refactor", [], {
      intent: "plan",
    });
  });

  it("keeps a picked /plan in the text beside its pill and submits with the plan intent", async () => {
    const onSubmit = vi.fn(() => true);
    await act(async () =>
      root.render(
        createElement(Composer, {
          focused: true,
          harness: "claude",
          model: "claude-sonnet",
          runtimeMode: "supervised",
          executionCwd: "/repo",
          initialDraft: "/pla",
          hideProjectPicker: true,
          hideBranchPicker: true,
          onFocus: vi.fn(),
          onCwdChange: vi.fn(),
          onModelChange: vi.fn(),
          onRuntimeModeChange: vi.fn(),
          onSubmit,
        }),
      ),
    );
    const textarea = container.querySelector("textarea")!;
    await act(async () =>
      textarea.dispatchEvent(new Event("input", { bubbles: true })),
    );
    const command = Array.from(
      container.querySelectorAll<HTMLButtonElement>('[role="option"]'),
    ).find((button) => button.textContent?.includes("/plan"));
    expect(command).toBeDefined();
    await act(async () => command!.click());
    expect(textarea.value).toBe("/plan ");
    expect(
      container.querySelector('[aria-label="Turn off Plan mode"]'),
    ).not.toBeNull();
    await act(async () => {
      textarea.value += "sketch the refactor";
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[aria-label="Send"]')!
        .click(),
    );
    expect(onSubmit).toHaveBeenLastCalledWith("sketch the refactor", [], {
      intent: "plan",
    });
  });

  it("offers /orchestrator in the slash picker and submits with the orchestrate intent", async () => {
    const onSubmit = vi.fn(() => true);
    await act(async () =>
      root.render(
        createElement(Composer, {
          focused: true,
          harness: "claude",
          model: "claude-sonnet",
          runtimeMode: "supervised",
          executionCwd: "/repo",
          initialDraft: "/orch",
          hideProjectPicker: true,
          hideBranchPicker: true,
          onFocus: vi.fn(),
          onCwdChange: vi.fn(),
          onModelChange: vi.fn(),
          onRuntimeModeChange: vi.fn(),
          onSubmit,
        }),
      ),
    );
    const textarea = container.querySelector("textarea")!;
    await act(async () =>
      textarea.dispatchEvent(new Event("input", { bubbles: true })),
    );
    const command = Array.from(
      container.querySelectorAll<HTMLButtonElement>('[role="option"]'),
    ).find((button) => button.textContent?.includes("/orchestrator"));
    expect(command).toBeDefined();
    await act(async () => command!.click());
    expect(textarea.value).toBe("/orchestrator ");
    expect(
      container.querySelector('[aria-label="Turn off Orchestrator mode"]'),
    ).not.toBeNull();
    await act(async () => {
      textarea.value += "ship the release";
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const send = container.querySelector<HTMLButtonElement>(
      '[aria-label="Send"]',
    )!;
    await act(async () => send.click());
    expect(onSubmit).toHaveBeenLastCalledWith("ship the release", [], {
      intent: "orchestrate",
    });

    await act(async () => {
      textarea.value = "/orchestrator fix the build";
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => send.click());
    expect(onSubmit).toHaveBeenLastCalledWith("fix the build", [], {
      intent: "orchestrate",
    });
  });

  it("offers Operator above Orchestrator and sends the /operator command", async () => {
    const onSubmit = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
    await act(async () =>
      root.render(
        createElement(Composer, {
          focused: true,
          harness: "claude",
          model: "claude-sonnet",
          runtimeMode: "supervised",
          executionCwd: "/repo",
          initialDraft: "List my notes",
          hideProjectPicker: true,
          hideBranchPicker: true,
          onFocus: vi.fn(),
          onCwdChange: vi.fn(),
          onModelChange: vi.fn(),
          onRuntimeModeChange: vi.fn(),
          onSubmit,
        }),
      ),
    );
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>(
          '[aria-label="Add files or choose a mode"]',
        )!
        .click(),
    );
    const options = Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        "[data-composer-plus] button",
      ),
    );
    const operator = options.find((button) =>
      button.textContent?.includes("Operator"),
    )!;
    expect(operator).toBeDefined();
    expect(options.indexOf(operator)).toBeLessThan(
      options.findIndex((button) =>
        button.textContent?.includes("Orchestrator"),
      ),
    );
    await act(async () => operator.click());
    const textarea = container.querySelector("textarea")!;
    expect(textarea.value).toBe("List my notes");
    expect(
      container.querySelector('[aria-label="Turn off Operator"]'),
    ).not.toBeNull();

    const send = container.querySelector<HTMLButtonElement>(
      '[aria-label="Send"]',
    )!;
    await act(async () => send.click());
    expect(onSubmit).toHaveBeenLastCalledWith("/operator List my notes", [], {
      intent: "default",
    });
    expect(textarea.value).toBe("List my notes");
    expect(
      container.querySelector('[aria-label="Turn off Operator"]'),
    ).not.toBeNull();

    await act(async () => {
      textarea.value = "/operator List my notes";
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
      send.click();
    });
    expect(onSubmit).toHaveBeenCalledTimes(2);
    expect(onSubmit).toHaveBeenLastCalledWith("/operator List my notes", [], {
      intent: "default",
    });
    expect(textarea.value).toBe("");
    expect(
      container.querySelector('[aria-label="Turn off Operator"]'),
    ).toBeNull();
  });

  it("clears the parent draft before submit so a remounting composer stays empty", async () => {
    let parentDraft = "Ship the empty-state fix";
    const onDraftChange = vi.fn((text: string) => {
      parentDraft = text;
    });
    const baseProps = {
      focused: true,
      harness: "claude" as const,
      model: "claude-sonnet",
      runtimeMode: "supervised" as const,
      executionCwd: "/repo",
      hideProjectPicker: true,
      hideBranchPicker: true,
      initialDraft: parentDraft,
      onDraftChange,
      onFocus: vi.fn(),
      onCwdChange: vi.fn(),
      onModelChange: vi.fn(),
      onRuntimeModeChange: vi.fn(),
    };
    const onSubmit = vi.fn(() => {
      act(() =>
        root.render(
          createElement(Composer, {
            ...baseProps,
            key: "docked",
            initialDraft: parentDraft,
            onSubmit,
          }),
        ),
      );
      return true;
    });
    await act(async () =>
      root.render(
        createElement(Composer, { ...baseProps, key: "empty", onSubmit }),
      ),
    );

    const textarea = container.querySelector("textarea")!;
    expect(textarea.value).toBe("Ship the empty-state fix");
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[aria-label="Send"]')!
        .click(),
    );

    expect(onSubmit).toHaveBeenCalledWith("Ship the empty-state fix", [], {
      intent: "default",
    });
    expect(onDraftChange).toHaveBeenCalledWith("");
    expect(parentDraft).toBe("");
    expect(textarea.value).toBe("");
  });

  it("restores the draft when submit is rejected", async () => {
    let parentDraft = "Blocked while orchestration is paused";
    const onDraftChange = vi.fn((text: string) => {
      parentDraft = text;
    });
    await act(async () =>
      root.render(
        createElement(Composer, {
          focused: true,
          harness: "claude",
          model: "claude-sonnet",
          runtimeMode: "supervised",
          executionCwd: "/repo",
          hideProjectPicker: true,
          hideBranchPicker: true,
          initialDraft: parentDraft,
          onDraftChange,
          onFocus: vi.fn(),
          onCwdChange: vi.fn(),
          onModelChange: vi.fn(),
          onRuntimeModeChange: vi.fn(),
          onSubmit: () => false,
        }),
      ),
    );

    const textarea = container.querySelector("textarea")!;
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[aria-label="Send"]')!
        .click(),
    );

    expect(textarea.value).toBe("Blocked while orchestration is paused");
    expect(parentDraft).toBe("Blocked while orchestration is paused");
  });

  it("does not restore a failed resend over newer composer text", async () => {
    let recallLastTurn: (() => void) | undefined;
    let rejectResend: ComposerTurnOptions["onResendRejected"];
    const onSubmit = vi.fn(
      (_text: string, _files: Attachment[], options?: ComposerTurnOptions) => {
        rejectResend = options?.onResendRejected;
        return true;
      },
    );

    await act(async () =>
      root.render(
        createElement(Composer, {
          focused: true,
          harness: "pi",
          model: "pi:default",
          runtimeMode: "supervised",
          executionCwd: "/repo",
          hideProjectPicker: true,
          hideBranchPicker: true,
          editLastTurnSupported: true,
          lastTurnRecall: { text: "Original prompt", attachments: [] },
          onRecallLastTurnReady: (recall) => {
            recallLastTurn = recall;
          },
          onFocus: vi.fn(),
          onCwdChange: vi.fn(),
          onModelChange: vi.fn(),
          onRuntimeModeChange: vi.fn(),
          onSubmit,
        }),
      ),
    );

    await act(async () => recallLastTurn?.());
    const textarea = container.querySelector("textarea")!;
    expect(textarea.value).toBe("Original prompt");

    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[aria-label="Send"]')!
        .click(),
    );
    await act(async () => {
      textarea.value = "New prompt";
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => rejectResend?.({ providerRewound: false }));

    expect(textarea.value).toBe("New prompt");
  });

  it("retries an already rewound prompt as a normal submission", async () => {
    let recallLastTurn: (() => void) | undefined;
    let rejectResend: ComposerTurnOptions["onResendRejected"];
    const onSubmit = vi.fn(
      (_text: string, _files: Attachment[], options?: ComposerTurnOptions) => {
        rejectResend = options?.onResendRejected;
        return true;
      },
    );

    await act(async () =>
      root.render(
        createElement(Composer, {
          focused: true,
          harness: "pi",
          model: "pi:default",
          runtimeMode: "supervised",
          executionCwd: "/repo",
          hideProjectPicker: true,
          hideBranchPicker: true,
          editLastTurnSupported: true,
          lastTurnRecall: { text: "Edited prompt", attachments: [] },
          onRecallLastTurnReady: (recall) => {
            recallLastTurn = recall;
          },
          onFocus: vi.fn(),
          onCwdChange: vi.fn(),
          onModelChange: vi.fn(),
          onRuntimeModeChange: vi.fn(),
          onSubmit,
        }),
      ),
    );

    await act(async () => recallLastTurn?.());
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[aria-label="Send"]')!
        .click(),
    );
    await act(async () => rejectResend?.({ providerRewound: true }));

    const textarea = container.querySelector("textarea")!;
    expect(textarea.value).toBe("Edited prompt");
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[aria-label="Send"]')!
        .click(),
    );

    expect(onSubmit).toHaveBeenCalledTimes(2);
    expect(onSubmit.mock.calls[1][2]).toEqual({ intent: "default" });
  });

  it("preserves attachment ownership when a resend is restored", async () => {
    const createObjectURL = vi.fn(() => "blob:owned");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
    let recallLastTurn: (() => void) | undefined;
    let rejectResend: ComposerTurnOptions["onResendRejected"];
    const borrowed: Attachment = {
      id: "borrowed",
      name: "borrowed.png",
      mimeType: "image/png",
      kind: "image",
      size: 3,
      previewUrl: "blob:borrowed",
    };
    const onSubmit = vi.fn(
      (_text: string, _files: Attachment[], options?: ComposerTurnOptions) => {
        rejectResend = options?.onResendRejected;
        return true;
      },
    );

    await act(async () =>
      root.render(
        createElement(Composer, {
          focused: true,
          harness: "pi",
          model: "pi:default",
          runtimeMode: "supervised",
          executionCwd: "/repo",
          hideProjectPicker: true,
          hideBranchPicker: true,
          editLastTurnSupported: true,
          lastTurnRecall: {
            text: "Edited prompt",
            attachments: [borrowed],
          },
          onRecallLastTurnReady: (recall) => {
            recallLastTurn = recall;
          },
          onFocus: vi.fn(),
          onCwdChange: vi.fn(),
          onModelChange: vi.fn(),
          onRuntimeModeChange: vi.fn(),
          onSubmit,
        }),
      ),
    );

    await act(async () => recallLastTurn?.());
    const owned = new File(["new"], "owned.png", { type: "image/png" });
    const paste = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(paste, "clipboardData", {
      value: {
        getData: () => "",
        files: [owned],
        items: [
          {
            kind: "file",
            type: owned.type,
            getAsFile: () => owned,
          },
        ],
      },
    });
    await act(async () => {
      container.querySelector("textarea")!.dispatchEvent(paste);
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[aria-label="Send"]')!
        .click(),
    );
    // Attachment reads and the guarded async submit may finish after click.
    // Wait for actual acceptance instead of racing a fixed 20ms delay.
    await act(async () => {
      await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    });
    await act(async () => rejectResend?.({ providerRewound: false }));
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[aria-label="Remove owned.png"]')!
        .click(),
    );
    await act(async () =>
      container
        .querySelector<HTMLButtonElement>('[aria-label="Remove borrowed.png"]')!
        .click(),
    );

    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:owned");
    expect(revokeObjectURL).not.toHaveBeenCalledWith("blob:borrowed");
  });

  it("saves a new message as a draft without submitting it", async () => {
    const onSubmit = vi.fn();
    const onSaveDraft = vi.fn();
    await act(async () =>
      root.render(
        createElement(Composer, {
          focused: true,
          harness: "claude",
          model: "claude-sonnet",
          runtimeMode: "supervised",
          executionCwd: "/repo",
          hideProjectPicker: true,
          hideBranchPicker: true,
          canSaveDraft: true,
          onFocus: vi.fn(),
          onCwdChange: vi.fn(),
          onModelChange: vi.fn(),
          onRuntimeModeChange: vi.fn(),
          onSubmit,
          onSaveDraft,
        }),
      ),
    );

    await act(async () =>
      container
        .querySelector<HTMLButtonElement>(
          '[aria-label="Add files or choose a mode"]',
        )!
        .click(),
    );
    const draftMode = [
      ...document.querySelectorAll<HTMLButtonElement>("button"),
    ].find((button) => button.textContent?.includes("Save this message"));
    expect(draftMode).toBeDefined();
    await act(async () => draftMode!.click());

    const textarea = container.querySelector("textarea")!;
    await act(async () => {
      textarea.value = "Explore a quieter empty state";
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const save = container.querySelector<HTMLButtonElement>(
      '[aria-label="Save draft"]',
    );
    expect(save?.disabled).toBe(false);
    await act(async () => save!.click());

    expect(onSaveDraft).toHaveBeenCalledWith(
      "Explore a quieter empty state",
      [],
    );
    expect(onSubmit).not.toHaveBeenCalled();
    expect(textarea.value).toBe("");
  });

  it("saves a /draft message as a draft and keeps the command in the text", async () => {
    const onSubmit = vi.fn();
    const onSaveDraft = vi.fn();
    await act(async () =>
      root.render(
        createElement(Composer, {
          focused: true,
          harness: "claude",
          model: "claude-sonnet",
          runtimeMode: "supervised",
          executionCwd: "/repo",
          initialDraft: "/dra",
          hideProjectPicker: true,
          hideBranchPicker: true,
          canSaveDraft: true,
          onFocus: vi.fn(),
          onCwdChange: vi.fn(),
          onModelChange: vi.fn(),
          onRuntimeModeChange: vi.fn(),
          onSubmit,
          onSaveDraft,
        }),
      ),
    );
    const textarea = container.querySelector("textarea")!;
    await act(async () =>
      textarea.dispatchEvent(new Event("input", { bubbles: true })),
    );
    const command = Array.from(
      container.querySelectorAll<HTMLButtonElement>('[role="option"]'),
    ).find((button) => button.textContent?.includes("/draft"));
    expect(command).toBeDefined();
    await act(async () => command!.click());
    expect(textarea.value).toBe("/draft ");
    expect(
      container.querySelector('[title="Turn off Draft mode"]'),
    ).not.toBeNull();
    await act(async () => {
      textarea.value += "Explore a quieter empty state";
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const save = container.querySelector<HTMLButtonElement>(
      '[aria-label="Save draft"]',
    );
    expect(save).not.toBeNull();
    await act(async () => save!.click());

    expect(onSaveDraft).toHaveBeenCalledWith(
      "Explore a quieter empty state",
      [],
    );
    expect(onSubmit).not.toHaveBeenCalled();
    expect(textarea.value).toBe("");
  });

  it("locks a started session to its worktree while keeping its branch editable", async () => {
    await act(async () =>
      root.render(
        createElement(Composer, {
          focused: true,
          harness: "claude",
          model: "claude-sonnet",
          runtimeMode: "supervised",
          cwd: "/repo",
          executionCwd: "/repo-worktrees/mc-greeting",
          hideProjectPicker: true,
          onFocus: vi.fn(),
          onCwdChange: vi.fn(),
          onWorktreeChange: vi.fn(async () => {}),
          onModelChange: vi.fn(),
          onRuntimeModeChange: vi.fn(),
          onSubmit: vi.fn(),
        }),
      ),
    );

    const workspace = container.querySelector(
      '[aria-label="Workspace Worktree"]',
    );
    expect(workspace?.tagName).toBe("DIV");
    expect(
      container.querySelector('[aria-label="Choose working copy"]'),
    ).toBeNull();
    expect(
      container.querySelector('[aria-label="Branch mc/greeting"]'),
    ).not.toBeNull();
  });

  it("toggles a draft between the current checkout and a new worktree", async () => {
    const onWorkspaceModeChange = vi.fn();
    const onWorktreeBaseChange = vi.fn();
    const props = {
      focused: true,
      harness: "claude" as const,
      model: "claude-sonnet",
      runtimeMode: "supervised" as const,
      cwd: "/repo",
      executionCwd: "/repo",
      branch: "main",
      hideProjectPicker: true,
      draftWorkspace: true,
      onFocus: vi.fn(),
      onCwdChange: vi.fn(),
      onBranchChange: vi.fn(async () => {}),
      onWorktreeChange: vi.fn(async () => {}),
      onWorkspaceModeChange,
      onWorktreeBaseChange,
      onModelChange: vi.fn(),
      onRuntimeModeChange: vi.fn(),
      onSubmit: vi.fn(),
    };
    await act(async () =>
      root.render(
        createElement(Composer, { ...props, workspaceMode: "current" }),
      ),
    );
    const textarea = container.querySelector("textarea")!;
    const workspace = container.querySelector<HTMLButtonElement>(
      '[aria-label="Workspace Current checkout"]',
    )!;
    expect(
      container.querySelector('[aria-label="Branch main"]'),
    ).not.toBeNull();
    await act(async () => workspace.click());
    expect(document.body.textContent).toContain("Existing worktree…");
    expect(
      container.querySelector('[aria-label="Branch main"]'),
    ).not.toBeNull();
    await act(async () => workspace.click());

    await act(async () =>
      textarea.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "g",
          ctrlKey: true,
          shiftKey: true,
          bubbles: true,
          cancelable: true,
        }),
      ),
    );
    expect(onWorkspaceModeChange).toHaveBeenLastCalledWith("worktree", "main");

    await act(async () =>
      root.render(
        createElement(Composer, { ...props, workspaceMode: "worktree" }),
      ),
    );
    await act(async () =>
      textarea.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "G",
          ctrlKey: true,
          shiftKey: true,
          bubbles: true,
          cancelable: true,
        }),
      ),
    );
    expect(onWorkspaceModeChange).toHaveBeenLastCalledWith(
      "current",
      undefined,
    );

    await act(async () =>
      root.render(
        createElement(Composer, {
          ...props,
          branch: undefined,
          workspaceMode: "current",
        }),
      ),
    );
    await act(async () =>
      textarea.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "g",
          ctrlKey: true,
          shiftKey: true,
          bubbles: true,
          cancelable: true,
        }),
      ),
    );
    expect(onWorkspaceModeChange).toHaveBeenLastCalledWith(
      "worktree",
      "mc/greeting",
    );

    await act(async () =>
      root.render(
        createElement(Composer, {
          ...props,
          branch: undefined,
          workspaceMode: "worktree",
          worktreeBase: "HEAD",
        }),
      ),
    );
    expect(onWorktreeBaseChange).toHaveBeenLastCalledWith("mc/greeting");
  });

  it("returns focus to the composer textarea once a question is answered", async () => {
    const onQuestionReply = vi.fn();
    await renderComposer(question, onQuestionReply);

    await act(async () =>
      (
        container.querySelector("button[aria-pressed]") as HTMLButtonElement
      ).click(),
    );
    await act(async () =>
      (
        container.querySelector('button[type="submit"]') as HTMLButtonElement
      ).click(),
    );
    expect(onQuestionReply).toHaveBeenCalledWith(1, {
      kind: "answered",
      answers: { q1: ["a"] },
    });

    // The real app clears `question` once onQuestionReply resolves it.
    await renderComposer(undefined, onQuestionReply);

    expect(document.activeElement).toBe(container.querySelector("textarea"));
  });

  it("returns focus to the composer textarea once the agent turn finishes", async () => {
    await renderComposer(undefined, vi.fn(), true);
    const textarea = container.querySelector("textarea") as HTMLTextAreaElement;

    const decoy = document.createElement("input");
    document.body.append(decoy);
    decoy.focus();
    expect(document.activeElement).toBe(decoy);

    await renderComposer(undefined, vi.fn(), false);

    expect(document.activeElement).toBe(textarea);
    decoy.remove();
  });

  it("returns focus to the composer textarea when focusToken bumps while already focused", async () => {
    await renderComposer(undefined, vi.fn());
    const textarea = container.querySelector("textarea") as HTMLTextAreaElement;

    const decoy = document.createElement("input");
    document.body.append(decoy);
    decoy.focus();
    expect(document.activeElement).toBe(decoy);

    // `focused` never changes value here (stays true throughout) — mirrors a
    // real window blur/refocus, where React's composerFocused state doesn't
    // change even though the OS took DOM focus away and back.
    await renderComposer(undefined, vi.fn(), false, 1);

    expect(document.activeElement).toBe(textarea);
    decoy.remove();
  });

  it("does not steal focus from a control inside a different composer", async () => {
    await renderComposer(undefined, vi.fn(), true);

    // Simulates focus reaching another mounted Composer's control via
    // keyboard Tab navigation, which never fires the onMouseDown-based
    // onFocus that would normally update which pane is "focused".
    const otherComposer = document.createElement("div");
    otherComposer.setAttribute("data-composer", "");
    const otherInput = document.createElement("textarea");
    otherComposer.append(otherInput);
    document.body.append(otherComposer);
    otherInput.focus();
    expect(document.activeElement).toBe(otherInput);

    await renderComposer(undefined, vi.fn(), false);

    expect(document.activeElement).toBe(otherInput);
    otherComposer.remove();
  });

  it("takes focus from a composer in a hidden session", async () => {
    const hiddenSession = document.createElement("div");
    hiddenSession.setAttribute("aria-hidden", "true");
    const hiddenComposer = document.createElement("div");
    hiddenComposer.setAttribute("data-composer", "");
    const hiddenInput = document.createElement("textarea");
    hiddenComposer.append(hiddenInput);
    hiddenSession.append(hiddenComposer);
    document.body.append(hiddenSession);
    hiddenInput.focus();
    expect(document.activeElement).toBe(hiddenInput);

    await renderComposer(undefined, vi.fn());

    expect(document.activeElement).toBe(container.querySelector("textarea"));
    hiddenSession.remove();
  });

  it("does not steal focus from a picker portaled outside the composer", async () => {
    await renderComposer(undefined, vi.fn(), true);

    // Popover.tsx portals picker content directly into document.body, so it
    // never sits under this composer's own [data-composer] subtree.
    const portaledPicker = document.createElement("div");
    portaledPicker.setAttribute("data-model-picker", "");
    const searchInput = document.createElement("input");
    portaledPicker.append(searchInput);
    document.body.append(portaledPicker);
    searchInput.focus();
    expect(document.activeElement).toBe(searchInput);

    await renderComposer(undefined, vi.fn(), false);

    expect(document.activeElement).toBe(searchInput);
    portaledPicker.remove();
  });

  it("opens the MCP picker in Save draft mode and offers Manage", async () => {
    const onSaveDraft = vi.fn();
    const onOpen = vi.fn();
    window.addEventListener("monocode:open-mcp-settings", onOpen);
    try {
      await act(async () =>
        root.render(
          createElement(Composer, {
            focused: true,
            harness: "claude",
            model: "claude-sonnet",
            runtimeMode: "supervised",
            executionCwd: "/repo",
            hideProjectPicker: true,
            hideBranchPicker: true,
            canSaveDraft: true,
            onFocus: vi.fn(),
            onCwdChange: vi.fn(),
            onModelChange: vi.fn(),
            onRuntimeModeChange: vi.fn(),
            onSubmit: vi.fn(),
            onSaveDraft,
          }),
        ),
      );
      await act(async () =>
        container
          .querySelector<HTMLButtonElement>(
            '[aria-label="Add files or choose a mode"]',
          )!
          .click(),
      );
      const draftMode = [
        ...document.querySelectorAll<HTMLButtonElement>("button"),
      ].find((button) => button.textContent?.includes("Save this message"))!;
      await act(async () => draftMode.click());
      const textarea = container.querySelector("textarea")!;
      await act(async () => {
        textarea.value = "/mcp";
        textarea.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await act(async () =>
        textarea.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Enter",
            bubbles: true,
            cancelable: true,
          }),
        ),
      );
      expect(container.querySelector("[data-mcp-picker]")).not.toBeNull();
      expect(onSaveDraft).not.toHaveBeenCalled();
      const manage = [
        ...container.querySelectorAll<HTMLButtonElement>("button"),
      ].find((button) => button.textContent?.includes("Manage MCP Servers"))!;
      await act(async () => manage.click());
      expect(onOpen).toHaveBeenCalledOnce();
    } finally {
      window.removeEventListener("monocode:open-mcp-settings", onOpen);
    }
  });
});
