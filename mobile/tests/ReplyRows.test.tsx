import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Markdown } from "@/features/sessions/Markdown";
import { LatestReplies, publishReplyPicks, ReplyAnswers, ReplyId } from "@/features/sessions/replyPicks";
import { TranscriptConversation } from "@/features/sessions/transcriptConversation";

const disk = vi.hoisted(() => new Map<string, string>());
vi.mock("expo-sqlite/kv-store", () => ({
  default: {
    getItemSync: (key: string) => disk.get(key) ?? null,
    setItem: (key: string, value: string) => {
      disk.set(key, value);
      return Promise.resolve();
    },
  },
}));
vi.mock("react-native", () => ({
  Platform: { select: (all: { default: string }) => all.default },
  StyleSheet: { hairlineWidth: 1 },
  View: ({
    children,
    accessibilityLabel,
    accessibilityState,
  }: {
    children?: ReactNode;
    accessibilityLabel?: string;
    accessibilityState?: { checked?: boolean };
  }) => (
    <div aria-label={accessibilityLabel} data-checked={accessibilityState && String(!!accessibilityState.checked)}>
      {children}
    </div>
  ),
  Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  Pressable: ({
    children,
    onPress,
    accessibilityLabel,
    accessibilityState,
  }: {
    children?: ReactNode;
    onPress?: () => void;
    accessibilityLabel?: string;
    accessibilityState?: { checked?: boolean };
  }) => (
    <button
      type="button"
      aria-label={accessibilityLabel}
      data-checked={String(!!accessibilityState?.checked)}
      onClick={onPress}
    >
      {children}
    </button>
  ),
}));
vi.mock("@/ui/haptics", () => ({ selectionAsync: vi.fn(() => Promise.resolve()) }));
vi.mock("@/ui/Icon", () => ({ Icon: () => null }));
vi.mock("@/ui/Collapsible", () => ({
  Collapsible: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? children : null),
}));
vi.mock("@/ui/SideScroll", () => ({
  SideScroll: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/ui/theme", () => ({
  radii: { pill: 999, card: 22, row: 12 },
  useColors: () => ({}),
  withAlpha: (color: string) => color,
  themedStyles: (fn: (colors: object) => object) => () => fn({}),
}));
vi.mock("@/features/files/FileTypeIcon", () => ({ FileTypeIcon: () => null }));
vi.mock("@/features/share/openLink", () => ({ chooseLinkOpen: vi.fn() }));
vi.mock("@/features/tools/LinkCard", () => ({ BlockLinkCards: () => null }));
vi.mock("@/features/tools/ReplyTools", () => ({
  BlockToolButtons: ({ before }: { before?: ReactNode }) => <>{before}</>,
}));

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  disk.clear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const ASK = "1. Which one?\n   - A. Keep it\n   - B. Remove it";
const show = (text: string, latest = "r1", marks = true) =>
  act(() =>
    root.render(
      <TranscriptConversation value="chat">
        <LatestReplies value={latest}>
          <ReplyAnswers value={(id) => (id === "r1" ? ["1B"] : [])}>
            <ReplyId value="r1">
              <Markdown text={text} marks={marks} />
            </ReplyId>
          </ReplyAnswers>
        </LatestReplies>
      </TranscriptConversation>,
    ),
  );
const row = (label: string) => container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

it("taps an option of the latest reply into the message box, and shows what is picked", () => {
  const toggle = vi.fn();
  show(ASK);
  expect(row("1A: Keep it")).toBeNull();
  let undo = () => {};
  act(() => {
    undo = publishReplyPicks("chat", { picks: ["1B"], toggle });
  });
  expect(row("1B: Remove it")!.dataset.checked).toBe("true");
  expect(row("1A: Keep it")!.dataset.checked).toBe("false");
  act(() => row("1A: Keep it")!.click());
  expect(toggle).toHaveBeenCalledWith("1", "A");
  // The agent started working: the rows are only text again.
  act(() => undo());
  expect(row("1A: Keep it")).toBeNull();
  expect(container.textContent).toContain("Keep it");
});

it("keeps an older reply's boxes, ticked for what you chose and not tappable", () => {
  const undo = publishReplyPicks("chat", { picks: [], toggle: vi.fn() });
  show(ASK, "r2");
  expect(container.querySelector("button")).toBeNull();
  const boxes = [...container.querySelectorAll<HTMLElement>("[data-checked]")];
  expect(boxes.map((box) => [box.getAttribute("aria-label"), box.dataset.checked])).toEqual([
    ["1A: Keep it", "false"],
    ["1B: Remove it", "true"],
  ]);
  show(ASK, "r1", false);
  expect(container.querySelector("button")).toBeNull();
  expect(container.textContent).toContain("A. Keep it");
  undo();
});

it("ticks a checklist item and keeps it", () => {
  show("- [ ] Build it\n- [x] Read it");
  expect(row("Read it")!.dataset.checked).toBe("true");
  act(() => row("Build it")!.click());
  expect(row("Build it")!.dataset.checked).toBe("true");
  act(() => row("Read it")!.click());
  expect(row("Read it")!.dataset.checked).toBe("false");
  expect(disk.get("hari.visualChecks")).toContain("[0,1]");
});

it("draws an openui block, shows its code on request, and falls back to code", () => {
  show('```openui\nroot = Card([Stat("Passing", "565", "+12"), Badge("Done", "success")], "Tests")\n```');
  expect(container.textContent).toContain("Passing");
  expect(container.textContent).not.toContain("root =");
  const code = [...container.querySelectorAll("button")].find((item) => item.textContent === "Show code")!;
  act(() => code.click());
  expect(container.textContent).toContain("root = Card(");
  show("```openui\nroot = Nothing()\n```");
  expect(container.textContent).toContain("root = Nothing()");
  expect(container.textContent).not.toContain("Show code");
});

it("draws every kind of part without a crash", () => {
  show(
    [
      "```openui",
      "root = Stack([a, b, c, d, e, f, g, h, i, j, k, l, m])",
      'a = Flow(["One", "Two"], "row")',
      'b = Table(["Name", "Count"], [["x", "1"]])',
      'c = Bars([["x", 3], ["y", 5]], "ms")',
      'd = Progress("Done", 3, 5)',
      'e = Checklist(["Try it"], "To do")',
      'f = Callout("Careful", "warning")',
      'g = List(["one"], true)',
      'h = Endpoint("GET", "/api", "Reads", "token")',
      'i = Tree(["src/app.ts"])',
      'j = Timeline([["Mon", "Started"]])',
      'k = KeyValue([["Port", "3000"]])',
      'l = Heading("Title")',
      'm = Text("Words")',
      "```",
    ].join("\n"),
  );
  for (const word of ["One", "Count", "Done", "Try it", "Careful", "/api", "app.ts", "Started", "3000", "Title", "Words"])
    expect(container.textContent).toContain(word);
});
