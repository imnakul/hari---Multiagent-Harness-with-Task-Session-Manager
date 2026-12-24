// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ComposerGhost } from "./ComposerGhost";

let root: Root;
let container: HTMLDivElement;
/** Where the typed text ends, the box's right edge, the ghost's full width. */
let left = 0;
const RIGHT = 500;
const WIDTH = 120;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      return this.hasAttribute("data-composer-ghost")
        ? new DOMRect(left, 0, WIDTH, 22)
        : new DOMRect(0, 0, RIGHT, 44);
    },
  );
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(WIDTH);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function show(at: number, onCut: (cut: boolean) => void): Promise<HTMLElement> {
  left = at;
  await act(async () =>
    root.render(createElement(ComposerGhost, { draft: `typed ${at}`, ghost: "nded", onCut })),
  );
  return container.querySelector<HTMLElement>("[data-composer-ghost]")!;
}

describe("ComposerGhost (L-528)", () => {
  it("stays out of the text flow, so it cannot move the typed word", async () => {
    const onCut = vi.fn();
    const ghost = await show(100, onCut);
    expect(ghost.className).toContain("absolute");
    expect(ghost.style.visibility).toBe("");
    expect(onCut).toHaveBeenLastCalledWith(false);
  });

  it("is cut at the box's edge and reports it", async () => {
    const onCut = vi.fn();
    const ghost = await show(400, onCut);
    expect(ghost.style.maxWidth).toBe("100px");
    expect(ghost.style.visibility).toBe("");
    expect(onCut).toHaveBeenLastCalledWith(true);
  });

  it("hides with almost no room left, and comes back on the next line", async () => {
    const onCut = vi.fn();
    expect((await show(480, onCut)).style.visibility).toBe("hidden");
    expect(onCut).toHaveBeenLastCalledWith(true);
    expect((await show(20, onCut)).style.visibility).toBe("");
    expect(onCut).toHaveBeenLastCalledWith(false);
  });
});
