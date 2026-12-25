// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  RUNTIME_MODE_LABEL,
  RUNTIME_MODES,
  type RuntimeMode,
} from "../../sessions/model/session";
import { MonoSettingsDialog } from "./MonoSettingsDialog";

const pickerProps = vi.hoisted(() => [] as Array<Record<string, unknown>>);
vi.mock("../../sessions/ui/ModelPicker", () => ({
  ModelPicker: (props: Record<string, unknown>) => {
    pickerProps.push(props);
    return null;
  },
  ModelSettingRows: () => null,
}));

vi.mock("../model/monoFiles", async (original) => ({
  ...(await original<object>()),
  loadMonoFiles: async () => ({
    id: "mono-1",
    dir: "/data/mono-1",
    soul: "# Soul",
    soulHash: "soul",
    memory: "",
    memoryHash: "memory",
    memoryPath: "/data/mono-1/MEMORY.md",
    topics: [],
  }),
}));

let container: HTMLDivElement;
let root: Root;
const onRuntimeModeChange = vi.fn();
const onModelSettingsChange = vi.fn();
const onClose = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  const stored = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
    removeItem: (key: string) => stored.delete(key),
  });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function render(
  runtimeMode: RuntimeMode = "auto",
  busy = false,
  onReset?: () => Promise<void>,
  providerAccount?: { accountId: string; opensNewChat: boolean; onSelect: (id: string) => void },
  claude?: { modelSettings: Record<string, string> },
) {
  await act(async () =>
    root.render(
      createElement(MonoSettingsDialog, {
        monoId: "mono-1",
        agent: { name: "Broski", mascot: "cat", color: "#9c9", projects: [] },
        status: busy ? "working" : "idle",
        cwd: "/home",
        harness: claude ? "claude" : "codex",
        model: claude ? "claude:sonnet" : "codex:gpt-5.4",
        modelSettings: claude?.modelSettings ?? {},
        runtimeMode,
        busy,
        providerAccount,
        onModelChange: vi.fn(),
        onModelSettingsChange,
        onRuntimeModeChange,
        onReset,
        onClose,
      }),
    ),
  );
}

function trigger() {
  return document.querySelector<HTMLButtonElement>(
    "[data-access-picker-trigger]",
  )!;
}

function dialog() {
  return document.querySelector<HTMLElement>("[data-mono-settings]")!;
}

function button(label: string, root: ParentNode = document) {
  return [...root.querySelectorAll<HTMLButtonElement>("button")].find(
    (entry) => entry.textContent === label,
  )!;
}

function escape() {
  act(() =>
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    ),
  );
}

it("opens on General and moves between its sections", async () => {
  await render();
  const nav = dialog().querySelector('nav[aria-label="Settings sections"]')!;
  expect([...nav.querySelectorAll("button")].map((b) => b.textContent)).toEqual(
    ["General", "Soul", "Memory"],
  );
  expect(button("General", nav).getAttribute("aria-current")).toBe("page");
  expect(dialog().querySelector("input[aria-label=\"Name\"]")).not.toBeNull();
  expect(dialog().textContent).toContain("Permissions");
  await act(async () => button("Memory", nav).click());
  expect(button("Memory", nav).getAttribute("aria-current")).toBe("page");
  expect(dialog().querySelector("[data-mono-memory]")).not.toBeNull();
  await act(async () => button("Soul", nav).click());
  expect(dialog().querySelector("[data-mono-soul]")).not.toBeNull();
});

it("keeps the mascots and colors in a popover opened from its icon", async () => {
  await render();
  expect(document.querySelector('[aria-label="Mascot"]')).toBeNull();
  const face = dialog().querySelector<HTMLElement>(
    '[aria-label="Change mascot and color"]',
  )!;
  act(() => face.click());
  const popover = document.querySelector('[aria-label="Mascot and color"]')!;
  expect(popover.querySelector('[aria-label="Mascot"]')).not.toBeNull();
  expect(popover.querySelector('[aria-label="Color"]')).not.toBeNull();
  // Escape closes the popover first, then the dialog.
  escape();
  expect(document.querySelector('[aria-label="Mascot and color"]')).toBeNull();
  expect(onClose).not.toHaveBeenCalled();
  escape();
  expect(onClose).toHaveBeenCalledOnce();
});

function confirmButton(label: string) {
  return [
    ...document.querySelectorAll<HTMLButtonElement>(
      '[role="dialog"]:not(:has([data-mono-settings])) button',
    ),
  ].find((entry) => entry.textContent === label)!;
}

it("requires confirmation for reset and cancels without deleting anything", async () => {
  const reset = vi.fn(async () => {});
  await render("auto", false, reset);
  act(() => button("Reset", dialog()).click());
  const confirm = confirmButton("Cancel").closest('[role="dialog"]')!;
  expect(confirm.textContent).toContain("Reset Broski's conversation?");
  expect(confirm.textContent).toContain("soul, memory and habits will be kept");
  act(() => confirmButton("Cancel").click());
  expect(confirmButton("Cancel")).toBeUndefined();
  expect(reset).not.toHaveBeenCalled();
});

it("resets once after confirmation", async () => {
  const reset = vi.fn(async () => {});
  await render("auto", false, reset);
  act(() => button("Reset", dialog()).click());
  await act(async () => confirmButton("Reset conversation").click());
  expect(reset).toHaveBeenCalledOnce();
  expect(confirmButton("Cancel")).toBeUndefined();
});

it("lets the user choose every permission mode and reflects the saved choice", async () => {
  await render("auto");
  expect(trigger().textContent).toBe("Auto");

  for (const mode of RUNTIME_MODES) {
    act(() => trigger().click());
    const options = document.querySelectorAll<HTMLButtonElement>(
      '[data-access-picker] [role="option"]',
    );
    expect(options).toHaveLength(RUNTIME_MODES.length);
    act(() => options[RUNTIME_MODES.indexOf(mode)].click());
    expect(onRuntimeModeChange).toHaveBeenLastCalledWith(mode);
    expect(document.querySelector("[data-access-picker]")).toBeNull();
    await render(mode);
    expect(trigger().textContent).toBe(RUNTIME_MODE_LABEL[mode]);
  }
});

it("explains when permissions take effect while the Mono is working", async () => {
  await render("auto", true);
  expect(trigger().title).toContain("Changes apply to the next turn.");
  act(() => trigger().click());
  expect(document.querySelector("[data-access-picker]")?.textContent).toContain(
    "Access changes apply to the next turn. Stop and resend to apply them now.",
  );
});

it("passes the account choice into its model menu without opening a new chat (L-210)", async () => {
  const onSelect = vi.fn();
  pickerProps.length = 0;
  await render("auto", false, undefined, { accountId: "work", opensNewChat: false, onSelect });
  const account = pickerProps.at(-1)?.providerAccount as { accountId: string; opensNewChat: boolean; onSelect: (id: string) => void };
  expect(account).toMatchObject({ accountId: "work", opensNewChat: false });
  account.onSelect("personal");
  expect(onSelect).toHaveBeenCalledWith("personal");
});

function modeTab(label: string): HTMLButtonElement | null {
  return (
    [
      ...dialog().querySelectorAll<HTMLButtonElement>(
        '[aria-label="Claude mode"] [role="tab"]',
      ),
    ].find((tab) => tab.textContent === label) ?? null
  );
}

it("switches its own chat between Structured and Interactive (L-569)", async () => {
  const claude = { modelSettings: { effort: "medium" } };
  await render("auto", false, undefined, undefined, claude);
  expect(modeTab("Structured")?.getAttribute("aria-selected")).toBe("true");
  act(() => modeTab("Interactive")?.click());
  expect(onModelSettingsChange).toHaveBeenCalledWith({
    effort: "medium",
    claudeExecution: "interactive",
  });
});

it("holds the mode while it works, and offers it for Claude only (L-569)", async () => {
  await render("auto", true, undefined, undefined, { modelSettings: {} });
  act(() => modeTab("Interactive")?.click());
  expect(onModelSettingsChange).not.toHaveBeenCalled();
  expect(dialog().textContent).toContain("when it finishes");
  await render();
  expect(modeTab("Interactive")).toBeNull();
});
