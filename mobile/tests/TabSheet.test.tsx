import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TabSheet } from "@/features/tabs/TabSheet";

vi.mock("react-native", async () => {
  const { MockModal } = await import("./modalMock");
  const View = ({ children, style }: { children?: ReactNode; style?: object }) => (
    <div data-style={JSON.stringify(style ?? null)}>{children}</div>
  );
  return {
    Modal: MockModal,
    View,
    Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
    Pressable: ({ children, onPress }: { children?: ReactNode; onPress?: () => void }) => (
      <button type="button" onClick={onPress}>
        {children}
      </button>
    ),
  };
});
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock("@/ui/SheetGlass", () => ({ SheetGlass: () => <i data-sheet-glass /> }));
vi.mock("@/ui/theme", () => {
  const colors = { content: "white", faint: "gray", sheet: "black" };
  return { themedStyles: (fn: (colors: object) => object) => () => fn(colors) };
});

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

it("draws the Schedule sheet's glass instead of the solid sheet colour (L-519)", () => {
  act(() =>
    root.render(
      <TabSheet open title="New session" onClose={() => {}}>
        <span>Projects</span>
      </TabSheet>,
    ),
  );
  const glass = container.querySelector("[data-sheet-glass]");
  expect(glass).not.toBeNull();
  // The glass is the sheet's first layer, under the handle and the title.
  const sheet = glass?.parentElement;
  expect(sheet?.firstElementChild).toBe(glass);
  expect(sheet?.getAttribute("data-style")).not.toContain('"backgroundColor":"black"');
  expect(container.textContent).toContain("New session");
});
