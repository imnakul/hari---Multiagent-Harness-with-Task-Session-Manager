// @vitest-environment happy-dom
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Block } from "../model/session";
import { AgentMarkdown } from "./AgentMarkdown";
import { ReplyBlockId } from "./ReplyChoices";
import { useReplyPicks } from "./useReplyPicks";
import { ToolDetailSession } from "./useToolDetail";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const REPLY = `**One decision for you**

1. **Where should it show?** Two places fit.
   - **A. In the reply (recommended):** nearest to what you read. See [docs](https://example.com).
   - B. Above the box

   *My take:* A.
2. Which colour?
   - A. Blue — recommended
   - B. Green

- [ ] Test it
- [x] Build it

*Common practice:* most apps do this.`;

let root: Root;
let container: HTMLDivElement;
let text = "";
let setText: (next: string) => void;
let setBlocks: (next: Block[]) => void;

const block = (id: string, role: Block["role"], value = ""): Block => ({ id, role, text: value });

function Chat({ reply = REPLY }: { reply?: string }) {
  const [value, setValue] = useState("");
  const [blocks, change] = useState([block("u", "user", "hi"), block("a", "assistant", reply)]);
  text = value;
  setText = setValue;
  setBlocks = change;
  useReplyPicks({ sessionId: "s", blocks, blocked: false, text: value, apply: setValue });
  return createElement(
    ToolDetailSession.Provider,
    { value: "s" },
    createElement(
      ReplyBlockId.Provider,
      { value: "a" },
      createElement(AgentMarkdown, { text: reply, linkPreviews: true, replyMarks: true }),
    ),
  );
}

const rows = () => [...container.querySelectorAll<HTMLElement>("[data-reply-option]")];
const row = (token: string) => rows().find((item) => item.dataset.replyOption === token)!;
const pressed = () =>
  rows()
    .filter((item) => item.querySelector('[aria-pressed="true"]'))
    .map((item) => item.dataset.replyOption);

async function open(reply?: string): Promise<void> {
  await act(async () => root.render(createElement(Chat, reply ? { reply } : {})));
}

beforeEach(() => {
  localStorage.clear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe("options in the latest reply (L-573)", () => {
  it("writes, swaps and takes back a pick, and keeps typed text", async () => {
    await open();
    expect(rows().map((item) => item.dataset.replyOption)).toEqual(["1A", "1B", "2A", "2B"]);
    await act(async () => row("1A").click());
    expect(text).toBe("1A ");
    expect(pressed()).toEqual(["1A"]);
    await act(async () => row("2B").querySelector("button")!.click());
    expect(text).toBe("1A 2B ");
    await act(async () => setText("1A 2B and keep it small"));
    await act(async () => row("1B").click());
    expect(text).toBe("1B 2B\nand keep it small");
    expect(pressed()).toEqual(["1B", "2B"]);
    await act(async () => row("1B").click());
    await act(async () => row("2B").click());
    expect(text).toBe("and keep it small");
  });

  it("follows edits in the box and leaves links alone", async () => {
    await open();
    await act(async () => setText("2A"));
    expect(pressed()).toEqual(["2A"]);
    await act(async () => setText(""));
    expect(pressed()).toEqual([]);
    const link = row("1A").querySelector("a")!;
    link.addEventListener("click", (event) => event.preventDefault());
    await act(async () => link.click());
    expect(text).toBe("");
  });

  it("goes back to normal text once you send", async () => {
    await open();
    await act(async () =>
      setBlocks([block("u", "user", "hi"), block("a", "assistant", REPLY), block("u2", "user", "1A")]),
    );
    expect(rows()).toHaveLength(0);
    expect(container.textContent).toContain("A. In the reply");
  });

  it("puts a reason under the options, not into the last one", async () => {
    await open("1. Which one?\n   - A. Keep it\n   - B. Remove it\n   *Research:* people keep it.");
    expect(row("1B").textContent).not.toContain("people keep it");
    const reason = container.querySelector(".reply-reason")!;
    expect(reason.textContent).toBe("Research people keep it.");
    expect(reason.querySelector('[data-reply-label="research"]')).not.toBeNull();
  });

  it("does the same for options written as plain lines", async () => {
    await open("Which one do you want?\nA. Keep it\nB. Remove it\nMy take: A.");
    expect(rows()).toHaveLength(2);
    expect(row("Option B").textContent).not.toContain("My take");
    expect(container.querySelector(".reply-reason")!.textContent).toBe("My take A.");
  });

  it("takes options written as plain lines, and a question with no number", async () => {
    await open("Which one do you want?\n\nA. Red\nB. Green\nC. Blue");
    expect(rows().map((item) => item.dataset.replyOption)).toEqual(["Option A", "Option B", "Option C"]);
    await act(async () => row("Option C").click());
    expect(text).toBe("Option C ");
    await act(async () => row("Option A").click());
    expect(text).toBe("Option A ");
  });

  it("tells apart two questions with the same options by their number", async () => {
    await open("1. Push?\n   - A. Yes\n   - B. No\n2. Release?\n   - A. Yes\n   - B. No");
    expect(rows().map((item) => item.dataset.replyOption)).toEqual(["1A", "1B", "2A", "2B"]);
  });

  it("leaves ordinary lists and lettered notes as they are", async () => {
    await open("1. Read the file\n2. Fix it\n\nParts:\n- A. First part\n- B. Second part");
    expect(rows()).toHaveLength(0);
  });
});

describe("labels and checklists (L-574)", () => {
  const markup = (reply: string, streaming = false) =>
    renderToStaticMarkup(
      createElement(AgentMarkdown, { text: reply, linkPreviews: true, replyMarks: true, streaming }),
    );
  const labels = (html: string) =>
    [...html.matchAll(/data-reply-label="(\w+)">([^<]*)</g)].map((match) => `${match[1]}:${match[2]}`);

  it("colours the known labels only", () => {
    expect(labels(markup(REPLY))).toEqual([
      "decision:One decision for you",
      "recommended:Recommended",
      "take:My take",
      "recommended:Recommended",
      "practice:Common practice",
    ]);
    expect(
      labels(markup("## Your calls\n\n## Research\n\nIt is recommended to rest. My take on this is mixed.\n\nResearch: a study.")),
    ).toEqual(["decision:Your calls", "research:Research"]);
  });

  it("marks nothing while the reply streams", () => {
    expect(labels(markup(REPLY, true))).toEqual([]);
  });

  it("ticks a box and remembers it", async () => {
    await open();
    const boxes = () => [...container.querySelectorAll('[role="checkbox"]')] as HTMLElement[];
    const states = () => boxes().map((box) => box.getAttribute("aria-checked"));
    expect(states()).toEqual(["false", "true"]);
    await act(async () => boxes()[0]!.click());
    await act(async () => boxes()[1]!.click());
    expect(states()).toEqual(["true", "false"]);
    await act(async () => root.unmount());
    root = createRoot(container);
    await open();
    expect(states()).toEqual(["true", "false"]);
  });
});
