// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ResourcePickerPanel } from "./ResourcePickerPanel";
import { resourceTokenAt } from "./useResourceTokenMenu";

const records = [
  {
    item: {
      id: "item-000001",
      type: "website",
      title: "Linear changelog",
      tags: ["ui"],
      comments: [],
      media: [],
      source: "page",
      createdAt: 2,
      updatedAt: 2,
    },
    notes: "Nice rhythm",
    dir: "/lib/items/item-000001",
  },
  {
    item: {
      id: "item-000002",
      type: "prompt",
      title: "Hero prompt",
      text: "Write a hero",
      tags: [],
      comments: [],
      media: [],
      source: "page",
      createdAt: 1,
      updatedAt: 1,
    },
    notes: "",
    dir: "/lib/items/item-000002",
  },
];

vi.mock("@tauri-apps/api/core", () => ({
  convertFileSrc: (path: string) => `asset://${path}`,
  invoke: vi.fn(async (command: string) => {
    if (command === "resources_init")
      return { root: "/lib", items: "/lib/items" };
    if (command === "resources_list") return records;
    return [];
  }),
}));

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i += 1) await act(async () => await Promise.resolve());
}

describe("~ token (L-501)", () => {
  it("opens only after a space and before a letter", () => {
    expect(resourceTokenAt("use ~lin", 8)).toEqual({
      start: 4,
      end: 8,
      query: "lin",
    });
    expect(resourceTokenAt("~hero", 5)?.query).toBe("hero");
    expect(resourceTokenAt("cd ~/projects", 13)).toBeNull();
    expect(resourceTokenAt("a ~", 3)).toBeNull();
    expect(resourceTokenAt("x~y", 3)).toBeNull();
  });
});

describe("ResourcePickerPanel (L-501)", () => {
  it("ticks items and attaches them with one button", async () => {
    const onAttach = vi.fn();
    const onClose = vi.fn();
    await act(async () =>
      root.render(createElement(ResourcePickerPanel, { onAttach, onClose })),
    );
    await settle();
    const cards = [
      ...container.querySelectorAll<HTMLButtonElement>("button[aria-pressed]"),
    ];
    expect(cards.map((card) => card.getAttribute("aria-label"))).toEqual([
      "Website: Linear changelog",
      "Prompt: Hero prompt",
    ]);
    expect(container.textContent).not.toContain("Attach (");
    await act(async () => cards[0]!.click());
    await act(async () => cards[1]!.click());
    expect(cards[0]!.getAttribute("aria-pressed")).toBe("true");
    const attach = [...container.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Attach (2 items)"),
    );
    expect(attach).toBeTruthy();
    await act(async () => attach!.click());
    expect(onAttach).toHaveBeenCalledTimes(1);
    expect(onAttach.mock.calls[0]![0].map((r: { id: string }) => r.id)).toEqual(
      ["item-000001", "item-000002"],
    );
    expect(onClose).toHaveBeenCalled();
  });

  it("searches and filters by group", async () => {
    await act(async () =>
      root.render(
        createElement(ResourcePickerPanel, {
          onAttach: vi.fn(),
          onClose: vi.fn(),
        }),
      ),
    );
    await settle();
    const input = container.querySelector<HTMLInputElement>(
      'input[type="search"]',
    )!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!;
      setter.call(input, "rhythm");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const labels = [...container.querySelectorAll("button[aria-pressed]")].map(
      (b) => b.getAttribute("aria-label"),
    );
    expect(labels).toEqual(["Website: Linear changelog"]);
  });

  it("closes on Escape", async () => {
    const onClose = vi.fn();
    await act(async () =>
      root.render(
        createElement(ResourcePickerPanel, { onAttach: vi.fn(), onClose }),
      ),
    );
    await act(async () =>
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })),
    );
    expect(onClose).toHaveBeenCalled();
  });
});
