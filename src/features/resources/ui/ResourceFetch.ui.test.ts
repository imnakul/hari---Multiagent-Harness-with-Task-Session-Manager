// @vitest-environment happy-dom
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Resource } from "../model/resourceModel";

vi.mock("../../sessions/ui/AgentMarkdown", () => ({
  AgentMarkdown: ({ text }: { text: string }) => createElement("div", { "data-text": "" }, text),
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => undefined) }));

import { fetchQueue, stopFetching } from "../model/resourceFetch";
import { updateVideoSettings } from "../model/resourceSettings";
import { videoQueue } from "../model/resourceVideo";
import { ResourceContentSection } from "./ResourceContentSection";
import { FetchButton } from "./ResourceFetchButton";
import { ResourceFetchMark } from "./ResourceFetchMark";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const link = (id: string, patch: Partial<Resource> = {}): Resource => ({
  id,
  type: "website",
  title: "A post",
  url: `https://blog.example.com/${id}`,
  tags: [],
  comments: [],
  media: [],
  source: "page",
  createdAt: 1,
  updatedAt: 1,
  notes: "",
  dir: `/items/${id}`,
  ...patch,
});

let root: Root;
let host: HTMLElement;
const show = (node: ReactNode): void => act(() => root.render(node));
const button = (label: string): HTMLButtonElement => {
  const found = [...host.querySelectorAll("button")].find(
    (one) => one.textContent?.trim() === label || one.getAttribute("aria-label") === label,
  );
  if (!found) throw new Error(`No "${label}" in ${host.textContent}`);
  return found;
};

beforeEach(() => {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => {
    root.unmount();
    stopFetching();
    fetchQueue.reset();
    videoQueue.reset();
    updateVideoSettings({ save: false });
  });
  host.remove();
});

describe("fetching from the Resources page (L-580)", () => {
  const failed = { status: "failed", at: 1, error: "The page isn’t there anymore." } as const;
  const done = { status: "done", at: 1, kind: "article", text: "The whole text", author: "Asha" } as const;

  it("counts what is missing, then shows progress and Stop", () => {
    const items = [link("item-1"), link("item-2", { content: failed }), link("item-3", { content: done })];
    show(createElement(FetchButton, { resources: items }));
    act(() => button("Fetch 2 links that aren’t saved in full yet").click());
    expect(host.textContent).toContain("Fetching 1 of 2");
    act(() => button("Stop fetching").click());
    expect(fetchQueue.get().total).toBe(0);
  });

  it("has no button when nothing is missing", () => {
    show(createElement(FetchButton, { resources: [link("item-3", { content: done })] }));
    expect(host.textContent).toBe("");
  });

  it("marks an item as fetched, failed or waiting, and not at all before", () => {
    const mark = (resource: Resource): string => {
      show(createElement(ResourceFetchMark, { resource }));
      return host.textContent ?? "";
    };
    expect(mark(link("item-1"))).toBe("");
    expect(mark(link("item-1", { content: done }))).toBe("Full text saved");
    expect(mark(link("item-1", { content: failed }))).toBe("Couldn’t be fetched");
    act(() => void fetchQueue.enqueue(["item-1"]));
    expect(mark(link("item-1", { content: failed }))).toBe("Waiting to be fetched");
  });

  it("says why an item failed and tries it again", () => {
    show(createElement(ResourceContentSection, { resource: link("item-1", { content: failed }) }));
    expect(host.textContent).toContain(failed.error);
    act(() => button("Try again").click());
    expect(fetchQueue.get().queue).toEqual(["item-1"]);
    act(() => button("Remove from queue").click());
    expect(fetchQueue.get().queue).toEqual([]);
  });

  it("shows the text, folded when it is long", () => {
    show(createElement(ResourceContentSection, { resource: link("item-1", { content: done }) }));
    expect(host.textContent).toContain("Full text · Asha");
    expect(host.querySelector("[data-text]")?.textContent).toBe(done.text);
    const text = `${"start ".repeat(200)}\n\n${"middle ".repeat(200)}\n\nThe end`;
    show(createElement(ResourceContentSection, { resource: link("item-2", { content: { ...done, at: 2, text } }) }));
    expect(host.textContent).not.toContain("The end");
    act(() => button("Show the whole article").click());
    expect(host.textContent).toContain("The end");
  });

  describe("videos (L-581)", () => {
    const url = "https://youtu.be/abc";
    const media = [{ file: "Springs.mp4", bytes: 9, localOnly: false }];
    const saved = {
      status: "done",
      at: 1,
      kind: "video",
      text: "**0:03** Springs settle.",
      author: "Asha",
      video: { status: "done", at: 1, file: "Springs.mp4", seconds: 62 },
    } as const;

    it("counts videos only once saving them is on", () => {
      const items = [link("item-1"), link("item-2", { url })];
      show(createElement(FetchButton, { resources: items }));
      expect(host.textContent).toBe("Fetch1");
      act(() => updateVideoSettings({ save: true }));
      expect(host.textContent).toBe("Fetch2");
      act(() => button("Fetch 2 links that aren’t saved in full yet").click());
      expect(host.textContent).toContain("Fetching… · video");
      act(() => button("Stop fetching").click());
      expect([fetchQueue.get().total, videoQueue.get().total]).toEqual([0, 0]);
    });

    it("offers to turn saving videos on, then to save this one", () => {
      show(createElement(ResourceContentSection, { resource: link("item-2", { url }) }));
      expect(button("Turn on saving videos").disabled).toBe(false);
      expect(host.textContent).toContain("three free programs");
      act(() => updateVideoSettings({ save: true }));
      expect(host.textContent).not.toContain("three free programs");
      act(() => button("Save video").click());
      expect(videoQueue.get().queue).toEqual(["item-2"]);
      expect(host.textContent).toContain("Video waiting to be saved");
    });

    it("shows a kept video's length and transcript, and one that was removed", () => {
      show(createElement(ResourceContentSection, { resource: link("item-2", { url, media, content: saved }) }));
      expect(host.textContent).toContain("Video saved · 1:02");
      expect(host.textContent).toContain("Springs settle.");
      show(createElement(ResourceContentSection, { resource: link("item-2", { url, content: saved }) }));
      expect(host.textContent).toContain("Video removed");
    });

    it("says why a post's video failed, beside its text", () => {
      const content = { ...done, kind: "post", video: { status: "failed", at: 1, error: "It is private." } } as const;
      const resource = link("item-3", { url: "https://x.com/asha/status/12", content });
      show(createElement(ResourceContentSection, { resource }));
      expect(host.textContent).toContain("Full text · Asha");
      expect(host.textContent).toContain("It is private.");
      show(createElement(ResourceFetchMark, { resource }));
      expect(host.textContent).toBe("Couldn’t be fetched");
    });
  });
});
