// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Inbox, Zap } from "../../shared/ui/icons";
import { RailAction } from "./RailAction";
import { SidebarNavGroup } from "./SidebarNavGroup";
import {
  loadSidebarNavLayout,
  saveSidebarNavLayout,
  toggleSidebarSection,
} from "./sidebarNavLayout";

let root: Root;
let container: HTMLElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const stored = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
    removeItem: (key: string) => stored.delete(key),
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function render(onInbox = vi.fn()) {
  act(() =>
    root.render(
      createElement(
        SidebarNavGroup,
        null,
        createElement(RailAction, {
          key: "inbox",
          label: "Inbox",
          icon: Inbox,
          onClick: onInbox,
          dot: true,
        }),
        createElement(RailAction, {
          key: "auto",
          label: "Automations",
          icon: Zap,
          onClick: vi.fn(),
        }),
      ),
    ),
  );
  return onInbox;
}
const buttons = () => [...container.querySelectorAll("button")];

it("defaults to a labelled list", () => {
  expect(loadSidebarNavLayout()).toEqual({
    grid: false,
    collapsed: false,
    chats: true,
    folded: new Set(),
  });
  render();
  expect(buttons().map((button) => button.textContent)).toEqual([
    "Inbox",
    "Automations",
  ]);
});

it("shows icon tiles in a grid, named by their tooltip", () => {
  saveSidebarNavLayout({ grid: true });
  render();
  expect(
    buttons().map((button) => [
      button.textContent,
      button.title,
      button.getAttribute("aria-label"),
    ]),
  ).toEqual([
    ["", "Inbox", "Inbox"],
    ["", "Automations", "Automations"],
  ]);
});

it("folds into one row that opens in place on click and closes after an item or Escape", () => {
  saveSidebarNavLayout({ collapsed: true });
  const onInbox = render();
  const fold = () =>
    container.querySelector<HTMLButtonElement>("[data-nav-fold]")!;
  expect(buttons()).toHaveLength(1);
  expect(fold().textContent).toBe("More");
  // Inbox has a dot, so the folded row says so.
  expect(fold().getAttribute("aria-label")).toBe("More, has news");
  expect(fold().getAttribute("aria-expanded")).toBe("false");

  act(() => fold().click());
  expect(fold().getAttribute("aria-expanded")).toBe("true");
  act(() =>
    buttons()
      .find((button) => button.textContent === "Inbox")!
      .click(),
  );
  expect(onInbox).toHaveBeenCalledOnce();
  // The list folds away in place (it stays mounted until its animation ends).
  expect(fold().getAttribute("aria-expanded")).toBe("false");

  act(() => fold().click());
  act(() => {
    fold().dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  });
  expect(fold().getAttribute("aria-expanded")).toBe("false");
});

it("follows a change made in Settings", () => {
  render();
  act(() => saveSidebarNavLayout({ collapsed: true }));
  expect(container.querySelector("[data-nav-fold]")).not.toBeNull();
});

it("keeps the Chats switch and folded sections", () => {
  saveSidebarNavLayout({ chats: false });
  toggleSidebarSection("chats");
  toggleSidebarSection("projects");
  expect(loadSidebarNavLayout()).toMatchObject({ chats: false, grid: false });
  expect([...loadSidebarNavLayout().folded].sort()).toEqual([
    "chats",
    "projects",
  ]);
  toggleSidebarSection("chats");
  expect([...loadSidebarNavLayout().folded]).toEqual(["projects"]);
});

it("ignores unknown or broken folded-section data", () => {
  localStorage.setItem(
    "monocode.sidebarSections.folded.v1",
    '["groups","nope",3]',
  );
  expect([...loadSidebarNavLayout().folded]).toEqual(["groups"]);
  localStorage.setItem("monocode.sidebarSections.folded.v1", "{oops");
  expect(loadSidebarNavLayout().folded.size).toBe(0);
});
