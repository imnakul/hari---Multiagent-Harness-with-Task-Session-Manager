// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Resource, ResourceContent } from "../../features/resources/model/resourceModel";

const store = vi.hoisted(() => ({
  own: [] as unknown[],
  listeners: new Set<() => void>(),
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => undefined) }));
vi.mock("../../features/resources/model/resourceStore", () => ({
  allResources: () => store.own,
  findResource: (id: string) => (store.own as Resource[]).find((one) => one.id === id),
  getResourceState: () => ({ status: "ready", own: store.own, root: "/lib" }),
  loadResources: async () => undefined,
  saveResource: vi.fn(async () => undefined),
  subscribeResources: (listener: () => void) => {
    store.listeners.add(listener);
    return () => store.listeners.delete(listener);
  },
}));

import { getAnalysisQueue, resetAnalysisQueue } from "../../features/resources/model/resourceAnalysis";
import { fetchQueue } from "../../features/resources/model/resourceFetch";
import { updateAnalysisSettings, updateVideoSettings } from "../../features/resources/model/resourceSettings";
import { videoQueue } from "../../features/resources/model/resourceVideo";
import { CONTENT_WAIT_MS, useResourceAnalysis } from "./useResourceAnalysis";

function put(patch: Partial<Resource>): void {
  const made: Resource = {
    id: "item-1",
    type: "website",
    title: "One",
    url: "https://a.b/post",
    tags: [],
    comments: [],
    media: [],
    source: "page",
    createdAt: 1,
    updatedAt: 1,
    notes: "",
    dir: "/lib/items/1",
    ...patch,
  };
  store.own = [...(store.own as Resource[]).filter(({ id }) => id !== made.id), made];
  for (const listener of store.listeners) listener();
}

const page: ResourceContent = { status: "done", at: 1, text: "Words" };
const analysing = (): string | null => getAnalysisQueue().currentId;
let root: Root;

/** The hook's host: a run that never ends, so the item stays the current one. */
function Probe(): null {
  useResourceAnalysis({
    sessions: () => [],
    add: () => undefined,
    run: () => new Promise(() => undefined),
    remove: async () => undefined,
    cli: () => new Promise(() => undefined),
    automatic: true,
  });
  return null;
}

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  store.own = [];
  fetchQueue.reset();
  videoQueue.reset();
  resetAnalysisQueue();
  updateAnalysisSettings({ autoNew: true });
  updateVideoSettings({ save: true });
  root = createRoot(document.createElement("div"));
  await act(async () => root.render(createElement(Probe)));
});

afterEach(async () => {
  await act(async () => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("analysing new saves (L-582)", () => {
  it("waits for the page's text", () => {
    put({});
    expect(analysing()).toBeNull();
    fetchQueue.enqueue(["item-1"]);
    fetchQueue.takeNext();
    put({ content: page });
    expect(analysing()).toBeNull();
    fetchQueue.finish("item-1", "done");
    expect(analysing()).toBe("item-1");
  });

  it("waits for a video's transcript, however long it takes", async () => {
    const url = "https://youtu.be/abc";
    put({ type: "video", url });
    videoQueue.enqueue(["item-1"]);
    videoQueue.takeNext();
    await vi.advanceTimersByTimeAsync(CONTENT_WAIT_MS * 3);
    expect(analysing()).toBeNull();
    put({ type: "video", url, content: { ...page, kind: "video", video: { status: "done", at: 1 } } });
    videoQueue.finish("item-1", "done");
    expect(analysing()).toBe("item-1");
  });

  it("goes on when the page can't be had, or nothing fetches it", async () => {
    put({ content: { status: "failed", at: 1 } });
    expect(analysing()).toBe("item-1");
    resetAnalysisQueue();
    put({ id: "item-2" });
    expect(analysing()).toBeNull();
    await vi.advanceTimersByTimeAsync(CONTENT_WAIT_MS + 60_000);
    expect([analysing(), ...getAnalysisQueue().queue]).toContain("item-2");
  });

  it("starts at once for something with no page to fetch", () => {
    put({ type: "idea", url: undefined, text: "A thought" });
    expect(analysing()).toBe("item-1");
  });
});
