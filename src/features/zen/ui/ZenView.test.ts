// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => null) }));
// Native window buttons need a Tauri window; they are not under test here.
vi.mock("../../../app/shell/WindowControls", () => ({
  WindowControls: () => null,
}));
// The Phone tab's new-items dot listens for Tauri events; set per test.
const shareUnseen = vi.hoisted(() => ({ value: false }));
vi.mock("../../mobile/ui/ShareButton", () => ({
  useShareUnseen: () => shareUnseen.value,
}));

const { ZenView } = await import("./ZenView");

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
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

function zenProps(overrides: Partial<Parameters<typeof ZenView>[0]> = {}): Parameters<typeof ZenView>[0] {
  return {
    rows: [],
    sessions: [],
    boardCards: [],
    recents: [],
    chats: [],
    tool: "chat",
    onToolChange: vi.fn(),
    sakhaId: null,
    showSakhas: false,
    onOpenSakha: vi.fn(),
    pinned: false,
    onTogglePin: vi.fn(),
    renderPane: () => null,
    renderTool: () => null,
    onFocusPane: vi.fn(),
    onShow: vi.fn(),
    onNewChat: vi.fn(),
    onClosePane: vi.fn(),
    onExit: vi.fn(),
    onOpenSettings: vi.fn(),
    ...overrides,
  };
}

describe("ZenView Phone tab (L-432)", () => {
  it("opens Share as a tool tab with the others", async () => {
    const onToolChange = vi.fn();
    await act(async () => root.render(createElement(ZenView, zenProps({ onToolChange }))));
    const tabs = [...container.querySelectorAll<HTMLButtonElement>('[aria-label="Zen tools"] [role="tab"]')];
    expect(tabs.map((tab) => tab.title)).toEqual(["Chat", "Tasks", "Notes", "Automations", "Phone"]);
    await act(async () => tabs[4]?.click());
    expect(onToolChange).toHaveBeenCalledWith("phone");
  });

  it("marks the tab while the phone has sent something unseen, not while it is open", async () => {
    shareUnseen.value = true;
    await act(async () => root.render(createElement(ZenView, zenProps())));
    expect(container.querySelector('[role="tab"][title="Phone"]')?.getAttribute("aria-label")).toBe("Phone, new items");
    await act(async () => root.render(createElement(ZenView, zenProps({ tool: "phone" }))));
    expect(container.querySelector('[role="tab"][title="Phone"]')?.getAttribute("aria-label")).toBe("Phone");
    shareUnseen.value = false;
  });
});

describe("ZenView header (L-264)", () => {
  it("has a Settings button that hands off to the app", async () => {
    const onOpenSettings = vi.fn();
    await act(async () =>
      root.render(
        createElement(ZenView, {
          rows: [],
          sessions: [],
          boardCards: [],
          recents: [],
          chats: [],
          tool: "chat",
          onToolChange: vi.fn(),
          sakhaId: null,
          showSakhas: false,
          onOpenSakha: vi.fn(),
          pinned: false,
          onTogglePin: vi.fn(),
          renderPane: () => null,
          renderTool: () => null,
          onFocusPane: vi.fn(),
          onShow: vi.fn(),
          onNewChat: vi.fn(),
          onClosePane: vi.fn(),
          onExit: vi.fn(),
          onOpenSettings,
        }),
      ),
    );
    const button = container.querySelector<HTMLButtonElement>(
      'header button[aria-label="Settings (leaves Zen mode)"]',
    );
    expect(button).not.toBeNull();
    await act(async () => button?.click());
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });
});
