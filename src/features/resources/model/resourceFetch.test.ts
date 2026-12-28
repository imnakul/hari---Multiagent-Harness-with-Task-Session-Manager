// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Resource } from "./resourceModel";

const fake = vi.hoisted(() => ({
  items: new Map<string, unknown>(),
  web: vi.fn(),
  removed: [] as string[],
  notices: [] as { ok: boolean; message: string }[],
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (_command: string, { url }: { url: string }) => fake.web(url),
}));
vi.mock("./resourceNotice", () => ({
  showResourceNotice: (notice: { ok: boolean; message: string }) => fake.notices.push(notice),
}));
vi.mock("./resourceStore", () => ({
  loadResources: async () => undefined,
  getResourceState: () => ({ status: "ready", own: [...fake.items.values()] }),
  findResource: (id: string) => fake.items.get(id),
  downloadResourceImage: async (_id: string, url: string, name: string) => {
    if (url.includes("broken")) throw new Error("404");
    return { file: `${name}.png`, bytes: 10, localOnly: false };
  },
  removeResourceFile: async (_id: string, file: string) => void fake.removed.push(file),
  updateResource: async (id: string, change: (current: Resource) => Resource) => {
    const current = fake.items.get(id) as Resource | undefined;
    if (!current) return null;
    const next = change(current);
    fake.items.set(id, next);
    return next;
  },
}));

import {
  dueByItself,
  explainFailure,
  fetchItem,
  fetchMissing,
  fetchProgressLabel,
  fetchQueue,
  fetchSaved,
  startResourceFetch,
  stopFetching,
} from "./resourceFetch";

const WORDS = "Small teams ship faster when the plan fits on one page, since everyone can hold all of it at once.";
const page = (body: string): object => ({
  url: "https://blog.example.com/plans",
  contentType: "text/html; charset=utf-8",
  data: btoa(`<title>Plans</title><body><article><h1>Plans</h1><p>${WORDS}</p>${body}<p>${WORDS}</p></article></body>`),
});

function link(id: string, patch: Partial<Resource> = {}): Resource {
  const item: Resource = {
    id,
    type: "website",
    title: "https://blog.example.com/plans",
    url: "https://blog.example.com/plans",
    tags: [],
    comments: [],
    media: [],
    source: "page",
    createdAt: Date.now(),
    updatedAt: 1,
    notes: "",
    dir: `/items/${id}`,
    ...patch,
  };
  fake.items.set(id, item);
  return item;
}
const stored = (id: string): Resource => fake.items.get(id) as Resource;
const goOnline = (value: boolean): void => {
  Object.defineProperty(navigator, "onLine", { value, configurable: true });
};

beforeEach(() => {
  stopFetching();
  fetchQueue.reset();
  fake.items.clear();
  fake.web.mockReset();
  fake.removed.length = 0;
  fake.notices.length = 0;
  goOnline(true);
});

describe("one link (L-580)", () => {
  it("keeps the text and pictures, and names an item that has only its link", async () => {
    link("item-1");
    fake.web.mockResolvedValue(page('<p><img src="/a.png" alt="A"></p><p><img src="/broken.png" alt="B"></p>'));
    expect(await fetchItem("item-1")).toBe("done");
    const { content, media, cover, title } = stored("item-1");
    expect(content).toMatchObject({ status: "done", kind: "article", files: ["page-1.png"] });
    expect(content?.text).toContain("![A](page-1.png)");
    expect(content?.text).toContain("[B](<https://blog.example.com/broken.png>)");
    expect(media.map(({ file }) => file)).toEqual(["page-1.png"]);
    expect([cover, title]).toEqual(["page-1.png", "Plans"]);
  });

  it("says why it failed, and keeps what an earlier fetch got", async () => {
    link("item-1", { title: "Mine" });
    fake.web.mockRejectedValue("Link preview request failed (403)");
    expect(await fetchItem("item-1")).toBe("failed");
    expect(stored("item-1").content).toMatchObject({ status: "failed" });
    expect(stored("item-1").content?.error).toContain("Save to Hari");

    link("item-2", { content: { status: "done", at: 1, text: "Old" } });
    expect(await fetchItem("item-2")).toBe("failed");
    expect(stored("item-2").content).toMatchObject({ status: "done", text: "Old", at: 1 });
    expect(stored("item-2").content?.error).toBeTruthy();
  });

  it("does not swap a whole post for the part X gives out", async () => {
    link("item-1", { url: "https://x.com/asha/status/1995000000000000002", content: { status: "done", at: 1, text: "All of it" } });
    fake.web.mockResolvedValue({
      url: "https://publish.x.com/oembed",
      contentType: "application/json",
      data: btoa(JSON.stringify({ html: '<blockquote><p>All <a href="https://t.co/b">pic.twitter.com/b</a></p></blockquote>' })),
    });
    expect(await fetchItem("item-1")).toBe("failed");
    expect(stored("item-1").content?.text).toBe("All of it");
    expect(fake.web).toHaveBeenCalledWith(expect.stringContaining("https://publish.x.com/oembed?url="));
  });

  it("replaces the pictures of an earlier fetch", async () => {
    const old = { file: "page-1-2.png", bytes: 1, localOnly: false };
    link("item-1", { media: [old], cover: old.file, content: { status: "done", at: 1, text: "Old", files: [old.file] } });
    fake.web.mockResolvedValue(page('<p><img src="/a.png" alt="A"></p>'));
    await fetchItem("item-1");
    expect(stored("item-1").media.map(({ file }) => file)).toEqual(["page-1.png"]);
    expect(stored("item-1").cover).toBe("page-1.png");
    expect(fake.removed).toEqual([old.file]);
  });

  it("explains failures and which may pass", () => {
    expect(explainFailure("Link preview request failed (404)")).toEqual({ error: "The page isn’t there anymore.", retry: false });
    expect(explainFailure("Link preview request failed (503)").retry).toBe(true);
    expect(explainFailure("Could not load link preview")).toEqual({ error: "Couldn’t reach the site.", retry: true });
    expect(explainFailure("Not a web page").error).toContain("file");
  });
});

describe("the queue", () => {
  it("fetches a save at once from the open page, without the web", async () => {
    const stop = startResourceFetch(false);
    const item = link("item-1");
    fetchSaved(item, { html: atob((page("") as { data: string }).data), url: item.url! });
    await vi.waitFor(() => expect(stored("item-1").content?.status).toBe("done"));
    expect(fake.web).not.toHaveBeenCalled();
    expect(fake.notices).toHaveLength(0);
    stop();
  });

  it("fetches everything missing and says how it went", async () => {
    const stop = startResourceFetch(false);
    fake.web.mockImplementation(async (url: string) => {
      if (url.includes("gone")) throw new Error("Link preview request failed (404)");
      return page("");
    });
    fetchMissing([
      link("item-1"),
      link("item-2", { url: "https://blog.example.com/gone" }),
      link("item-3", { content: { status: "done", at: 1, text: "Kept" } }),
      link("item-4", { type: "image" }),
    ]);
    expect(fetchProgressLabel(fetchQueue.get())).toBe("Fetching 1 of 2");
    await vi.waitFor(() => expect(fake.notices).toHaveLength(1));
    expect(fake.notices[0]?.message).toMatch(/^Fetched 1 of 2 pages/);
    expect(stored("item-3").content?.at).toBe(1);
    expect(fetchQueue.get().total).toBe(0);
    stop();
  });

  it("waits while offline and goes on when the connection is back", async () => {
    const stop = startResourceFetch(false);
    fake.web.mockImplementationOnce(async () => {
      goOnline(false);
      throw new Error("Could not load link preview");
    });
    fake.web.mockResolvedValue(page(""));
    fetchSaved(link("item-1"));
    await vi.waitFor(() => expect(fetchQueue.get()).toMatchObject({ queue: ["item-1"], currentId: null }));
    expect(stored("item-1").content).toBeUndefined();
    expect(fetchProgressLabel(fetchQueue.get(), false)).toBe("Waiting for the internet");
    goOnline(true);
    window.dispatchEvent(new Event("online"));
    await vi.waitFor(() => expect(stored("item-1").content?.status).toBe("done"));
    stop();
  });

  it("starts by itself only for recent links nobody fetched", () => {
    const now = Date.now();
    const minutes = (count: number): number => now - count * 60_000;
    const failed = (at: number, retry?: boolean): Partial<Resource> => ({
      createdAt: minutes(600),
      content: { status: "failed", at, error: "x", ...(retry ? { retry } : {}) },
    });
    const due = dueByItself(
      [
        link("item-new", { createdAt: minutes(1) }),
        link("item-phone", { createdAt: minutes(10) }),
        link("item-old", { createdAt: minutes(60 * 24 * 30) }),
        link("item-down", failed(minutes(500), true)),
        link("item-just", failed(minutes(5), true)),
        link("item-gone", failed(minutes(500))),
      ],
      now,
    );
    expect(due).toEqual(["item-phone", "item-down"]);
  });

  it("Stop leaves the rest for the button, not for the next minute", () => {
    const item = link("item-1", { createdAt: Date.now() - 600_000 });
    fetchMissing([item]);
    stopFetching();
    expect(fetchQueue.get().total).toBe(0);
    expect(dueByItself([item], Date.now())).toEqual([]);
    fetchMissing([item]);
    expect(fetchQueue.get().total).toBe(1);
  });
});
