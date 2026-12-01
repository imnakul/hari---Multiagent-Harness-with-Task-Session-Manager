// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SlidePanel } from "./SlidePanel";

// Fork (L-376): the Share panel folds down out of the top bar and back up,
// staying where it rests (no slide from the right) while its slot makes room.

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const render = (open: boolean, onGone: () => void, motion: "fold" | "pop" = "fold") =>
  act(() =>
    root.render(
      createElement(
        SlidePanel,
        { open, appear: true, motion, onGone },
        createElement("aside", { "aria-label": "Panel" }),
      ),
    ),
  );

it("folds down from the top, pinned in place, then rests with no inline motion", () => {
  render(true, vi.fn());
  const panel = container.querySelector("aside")!;
  const slot = container.firstElementChild as HTMLElement;
  expect(panel.style.transformOrigin).toBe("top center");
  expect(panel.style.transform).not.toContain("translate");
  expect(panel.style.opacity).toBe("1");
  expect(panel.style.position).toBe("absolute");
  expect(panel.style.right).toBe("0px");
  // It folds down over the chat first: the slot makes no room yet, so nothing moves sideways.
  expect(slot.style.width).toBe("0px");
  expect(slot.style.transition).toBe("none");
  expect(slot.style.overflow).toBe("visible");
  // Once unfolded, the slot widens underneath it so the chat narrows smoothly.
  act(() => vi.advanceTimersByTime(300));
  expect(slot.style.transition).toContain("width");
  expect(panel.style.position).toBe("absolute");
  act(() => vi.runAllTimers());
  expect(panel.style.transform).toBe("");
  expect(panel.style.position).toBe("");
  expect(slot.style.width).toBe("");
});

it("folds back up, then reports it is gone", async () => {
  const onGone = vi.fn();
  render(true, onGone);
  act(() => vi.runAllTimers());
  render(false, onGone);
  await act(async () => {
    await Promise.resolve();
  });
  const panel = container.querySelector("aside")!;
  const slot = container.firstElementChild as HTMLElement;
  expect(panel.style.position).toBe("absolute");
  expect(slot.style.width).toBe("0px");
  // With no room held (happy-dom lays nothing out) it folds up at once; a docked
  // panel with room first lets the chat widen back underneath it.
  expect(panel.style.transformOrigin).toBe("top center");
  expect(panel.style.transform).not.toContain("translate");
  expect(panel.style.opacity).toBe("0");
  expect(onGone).not.toHaveBeenCalled();
  act(() => vi.runAllTimers());
  expect(onGone).toHaveBeenCalledOnce();
});

// Fork (L-430): the Share panel pops in and out from its top-right corner with
// transform and opacity only; the slot never animates its width, so the chat
// beside it is laid out once instead of on every frame.

it("pops in from the top-right corner without animating the slot's width", () => {
  render(true, vi.fn(), "pop");
  const panel = container.querySelector("aside")!;
  const slot = container.firstElementChild as HTMLElement;
  expect(panel.style.transformOrigin).toBe("top right");
  expect(panel.style.transform).toBe("scale(1) translateY(0)");
  expect(panel.style.opacity).toBe("1");
  expect(panel.style.transition).toContain("transform 200ms");
  expect(panel.style.transition).not.toContain("clip-path");
  expect(panel.style.position).toBe("");
  expect(slot.style.width).toBe("");
  expect(slot.style.transition).toBe("");
  act(() => vi.advanceTimersByTime(200));
  expect(panel.style.transform).toBe("");
  expect(panel.style.transition).toBe("");
});

it("pops out quickly in place, then reports it is gone", async () => {
  const onGone = vi.fn();
  render(true, onGone, "pop");
  act(() => vi.runAllTimers());
  render(false, onGone, "pop");
  await act(async () => {
    await Promise.resolve();
  });
  const panel = container.querySelector("aside")!;
  const slot = container.firstElementChild as HTMLElement;
  expect(panel.style.opacity).toBe("0");
  expect(panel.style.transform).toContain("scale(0.97)");
  expect(panel.style.transition).toContain("160ms");
  expect(panel.style.position).toBe("");
  expect(slot.style.width).toBe("");
  act(() => vi.advanceTimersByTime(159));
  expect(onGone).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(1));
  expect(onGone).toHaveBeenCalledOnce();
});

it("turns around mid-close from where it is, without jumping back to the start", async () => {
  const onGone = vi.fn();
  render(true, onGone, "pop");
  act(() => vi.runAllTimers());
  render(false, onGone, "pop");
  await act(async () => {
    await Promise.resolve();
  });
  act(() => vi.advanceTimersByTime(80));
  render(true, onGone, "pop");
  const panel = container.querySelector("aside")!;
  expect(panel.style.transition).not.toBe("none");
  expect(panel.style.opacity).toBe("1");
  act(() => vi.runAllTimers());
  expect(onGone).not.toHaveBeenCalled();
});
