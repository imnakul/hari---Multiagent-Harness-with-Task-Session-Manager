import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { Dropdown } from "@/ui/Dropdown";
import type { MenuAction } from "@/ui/ChoiceMenu";

vi.mock("react-native", () => ({
  Text: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));
vi.mock("@/ui/Icon", () => ({ Icon: () => null }));
vi.mock("@/ui/ChoiceMenu", () => ({
  ChoiceMenu: ({ label, actions, children }: { label: string; actions: MenuAction[]; children: ReactNode }) => (
    <div>
      <div aria-label={label}>{children}</div>
      {actions.map((action) => (
        <button key={action.label} aria-pressed={action.selected} onClick={action.onPress}>{action.label}</button>
      ))}
    </div>
  ),
}));
vi.mock("@/ui/theme", () => ({
  radii: { row: 12 },
  useColors: () => ({ muted: "grey" }),
  themedStyles: (create: (colors: object) => object) => () => create({}),
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("shows the picked option with its count and reports the next one", () => {
  const onChange = vi.fn();
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    act(() =>
      root.render(
        <Dropdown
          title="Type"
          value="all"
          options={[{ value: "all", label: "All types", count: 10 }, { value: "links", label: "Links", count: 6 }]}
          onChange={onChange}
        />,
      ),
    );
    expect(container.querySelector('[aria-label="Type: All types, 10"]')?.textContent).toBe("All types10");
    const [all, links] = container.querySelectorAll("button");
    expect(all.getAttribute("aria-pressed")).toBe("true");
    expect(links.textContent).toBe("Links (6)");
    act(() => links.click());
    expect(onChange).toHaveBeenCalledWith("links");
  } finally { act(() => root.unmount()); }
});
