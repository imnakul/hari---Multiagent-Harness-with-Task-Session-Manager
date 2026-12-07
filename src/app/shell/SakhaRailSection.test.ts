// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createSakha } from "../../features/sakhas/model/sakha";
import { loadSakhasEnabled } from "../../features/settings/model/settings";
import { SakhaRailSection } from "./SakhaRailSection";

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

function render(props: Partial<Parameters<typeof SakhaRailSection>[0]> = {}) {
  const onCreate = vi.fn();
  act(() =>
    root.render(
      createElement(SakhaRailSection, {
        states: new Map(),
        onOpen: () => {},
        onCreate,
        onDelete: () => {},
        ...props,
      }),
    ),
  );
  return onCreate;
}

const intro = () => document.body.querySelector('[aria-label="Meet Sakhas"]');
const button = (label: string) =>
  [...document.body.querySelectorAll("button")].find(
    (entry) => entry.textContent === label,
  )!;

it("shows the intro card in place of the list while there is no sakha", () => {
  const onCreate = render();
  expect(intro()).not.toBeNull();
  expect(container.querySelector('[aria-label="New sakha"]')).toBeNull();

  act(() => button("Create sakha").click());
  expect(onCreate).toHaveBeenCalledOnce();
});

it("turns sakhas off from the intro's switch", () => {
  render();
  act(() => container.querySelector<HTMLElement>('[role="switch"]')!.click());
  expect(loadSakhasEnabled()).toBe(false);
});

it("lists sakhas once there are some, with the plus in the header", () => {
  createSakha();
  render();
  expect(intro()).toBeNull();
  expect(container.querySelectorAll('[aria-label="New sakha"]')).toHaveLength(1);
});

it("counts a sakha's unread replies, except the one open", () => {
  const sakha = createSakha();
  const badge = () => container.querySelector("[data-sakha-unread]");
  render({ unseenCounts: new Map([[sakha.id, 3]]) });
  expect(badge()?.textContent).toBe("3");
  expect(
    container.querySelector(`[aria-label*="3 new replies"]`),
  ).not.toBeNull();

  render({ unseenCounts: new Map([[sakha.id, 120]]) });
  expect(badge()?.textContent).toBe("99+");

  render({ activeId: sakha.id, unseenCounts: new Map([[sakha.id, 3]]) });
  expect(badge()).toBeNull();
});
