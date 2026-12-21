// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentMarkdown } from "./AgentMarkdown";

vi.mock("../../../platform/tauri/clipboard", () => ({
  copyText: vi.fn(async () => {}),
  copyFormattedText: vi.fn(async () => {}),
}));

let container: HTMLDivElement;
let root: Root;

function hover(element: Element) {
  const event = new MouseEvent("pointerover", { bubbles: true });
  Object.defineProperty(event, "pointerType", { value: "mouse" });
  act(() => element.dispatchEvent(event));
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root.render(
      createElement(AgentMarkdown, {
        text: "## Done\n\n- first point that runs long\n- second point\n\nAfter.",
      }),
    ),
  );
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("HoverBlockActions (L-550)", () => {
  it("puts the row in the reply root and fades the hovered list under it", () => {
    const markdown = container.querySelector<HTMLElement>(".agent-markdown")!;
    const list = container.querySelector("ul")!;
    hover(list.querySelector("li")!);

    const row = container.querySelector<HTMLElement>("[data-hover-actions]")!;
    expect(row).not.toBeNull();
    // Outside the list, so the list's fade mask never hides the buttons.
    expect(row.parentElement).toBe(markdown);
    expect(list.contains(row)).toBe(false);
    expect(list.getAttribute("data-hover-actions-host")).toBe("list");
    expect(markdown.hasAttribute("data-hover-actions-root")).toBe(true);
    expect(markdown.style.getPropertyValue("--hover-actions-width")).toMatch(/px$/);
    expect(markdown.style.getPropertyValue("--hover-actions-band")).toMatch(/px$/);
    expect(row.style.right).toMatch(/px$/);
  });

  it("clears the fade and sizes when the pointer leaves the reply", () => {
    const markdown = container.querySelector<HTMLElement>(".agent-markdown")!;
    const heading = container.querySelector("h2")!;
    hover(heading);
    expect(heading.getAttribute("data-hover-actions-host")).toBe("section");

    act(() => markdown.parentElement!.dispatchEvent(new Event("pointerleave")));

    expect(container.querySelector("[data-hover-actions]")).toBeNull();
    expect(heading.hasAttribute("data-hover-actions-host")).toBe(false);
    expect(markdown.hasAttribute("data-hover-actions-root")).toBe(false);
    expect(markdown.style.getPropertyValue("--hover-actions-width")).toBe("");
  });
});
