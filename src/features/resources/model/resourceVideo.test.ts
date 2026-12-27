// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Resource } from "./resourceModel";
import type { SavedVideo } from "./resourceStore";

const fake = vi.hoisted(() => ({
  items: new Map<string, unknown>(),
  save: vi.fn(),
  invoke: vi.fn(async (_command: string, _args?: unknown): Promise<unknown> => undefined),
  removed: [] as string[],
  notices: [] as { ok: boolean; message: string }[],
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: fake.invoke }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => undefined) }));
vi.mock("./resourceNotice", () => ({
  showResourceNotice: (notice: { ok: boolean; message: string }) => fake.notices.push(notice),
}));
vi.mock("./resourceStore", () => ({
  loadResources: async () => undefined,
  getResourceState: () => ({ status: "ready", own: [...fake.items.values()] }),
  findResource: (id: string) => fake.items.get(id),
  saveResourceVideo: fake.save,
  downloadResourceImage: async (_id: string, _url: string, name: string) => ({
    file: `${name}.jpg`,
    bytes: 10,
    localOnly: false,
  }),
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
  fetchBothLabel,
  fetchItem,
  fetchMissing,
  fetchQueue,
  fetchSaved,
  startResourceFetch,
  stopFetching,
  videosDueByItself,
} from "./resourceFetch";
import { loadResourceSettings, updateVideoSettings } from "./resourceSettings";
import { explainVideoFailure, fetchVideo, turnOnVideos, videoQueue } from "./resourceVideo";

const URL = "https://www.youtube.com/watch?v=abc";
const POST = "https://x.com/asha/status/1995000000000000002";
const file = (name: string): Resource["media"][number] => ({ file: name, bytes: 9, localOnly: false });

function saved(patch: Partial<SavedVideo> = {}): SavedVideo {
  return {
    details: {
      title: "How springs feel",
      author: "Asha",
      published: "2026-12-03",
      seconds: 62,
      description: "Motion notes\n#springs",
      thumbnail: "https://i.ytimg.com/a.jpg",
    },
    subtitles: { language: "en", automatic: false, data: "WEBVTT\n\n00:00:03.000 --> 00:00:04.000\nSprings settle." },
    video: file("How springs feel.mp4"),
    error: null,
    ...patch,
  };
}

function item(id: string, patch: Partial<Resource> = {}): Resource {
  const made: Resource = {
    id,
    type: "video",
    title: URL,
    url: URL,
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
  fake.items.set(id, made);
  return made;
}
const stored = (id: string): Resource => fake.items.get(id) as Resource;
const goOnline = (value: boolean): void => {
  Object.defineProperty(navigator, "onLine", { value, configurable: true });
};

beforeEach(() => {
  stopFetching();
  fetchQueue.reset();
  videoQueue.reset();
  fake.items.clear();
  fake.save.mockReset();
  fake.invoke.mockReset().mockResolvedValue(undefined);
  fake.removed.length = 0;
  fake.notices.length = 0;
  goOnline(true);
  updateVideoSettings({ save: true, quality: 720 });
});

describe("one video (L-581)", () => {
  it("keeps the file, its details and a transcript", async () => {
    item("item-1");
    fake.save.mockResolvedValue(saved());
    expect(await fetchVideo("item-1")).toBe("done");
    expect(fake.save).toHaveBeenCalledWith("item-1", URL, 720);
    const { content, media, cover, title } = stored("item-1");
    expect([title, cover]).toEqual(["How springs feel", "preview.jpg"]);
    expect(media.map((one) => one.file)).toEqual(["How springs feel.mp4", "preview.jpg"]);
    expect(content).toMatchObject({
      status: "done",
      kind: "video",
      author: "Asha",
      published: "2026-12-03",
      video: { status: "done", file: "How springs feel.mp4", seconds: 62 },
    });
    expect(content?.text).toBe("Motion notes  \n\\#springs\n\n## Transcript\n\n**0:03** Springs settle.");
  });

  it("keeps the transcript when the file can't be had, and says why", async () => {
    item("item-1", { title: "Mine", cover: "own.png", media: [file("own.png")] });
    fake.save.mockResolvedValue(saved({ video: null, error: "Video too large" }));
    expect(await fetchVideo("item-1")).toBe("failed");
    const { content, media, cover, title } = stored("item-1");
    expect([title, cover, media.length]).toEqual(["Mine", "own.png", 1]);
    expect(content?.text).toContain("Springs settle.");
    expect(content?.video).toMatchObject({ status: "failed", error: "The video is over 1 GB, even in low quality." });
    expect(content?.video?.retry).toBeUndefined();
  });

  it("replaces an earlier file, and keeps it when a new try fails", async () => {
    const video = { status: "done", at: 1, file: "old.mp4" } as const;
    item("item-1", { media: [file("old.mp4")], cover: "c.png", content: { status: "done", at: 1, kind: "video", text: "Old", video } });
    fake.save.mockRejectedValueOnce("ERROR: [youtube] abc: Private video. Sign in");
    expect(await fetchVideo("item-1")).toBe("failed");
    expect(stored("item-1").content).toMatchObject({ text: "Old", video: { status: "done", file: "old.mp4", error: "It is private." } });
    fake.save.mockResolvedValueOnce(saved());
    expect(await fetchVideo("item-1")).toBe("done");
    expect(stored("item-1").media.map((one) => one.file)).toEqual(["How springs feel.mp4"]);
    expect(fake.removed).toEqual(["old.mp4"]);
  });

  it("adds a post's video and leaves the post's words", async () => {
    const content = { status: "done", at: 1, kind: "post", text: "Look at this" } as const;
    item("item-1", { type: "website", url: POST, title: "Asha", content });
    fake.save.mockResolvedValue(saved());
    expect(await fetchVideo("item-1")).toBe("done");
    expect(stored("item-1")).toMatchObject({ title: "Asha", content: { ...content, video: { status: "done" } } });
    expect(stored("item-1").cover).toBeUndefined();

    item("item-2", { type: "website", url: POST, content });
    fake.save.mockRejectedValue("[twitter] 1995: No video could be found in this tweet");
    expect(await fetchVideo("item-2")).toBe("done");
    expect(stored("item-2").content).toEqual(content);
  });

  it("leaves nothing behind when it is stopped", async () => {
    item("item-1");
    fake.save.mockResolvedValue(saved());
    expect(await fetchVideo("item-1", () => true)).toBe("stopped");
    expect(fake.removed).toEqual(["How springs feel.mp4"]);
    expect(stored("item-1").content).toBeUndefined();
    item("item-2", { media: [file("mine.mp4")] });
    expect(await fetchVideo("item-2")).toBe("stopped");
    expect(fake.save).toHaveBeenCalledTimes(1);
  });

  it("explains yt-dlp's messages", () => {
    const error = (text: string): string => explainVideoFailure(text).error;
    expect(error("[youtube] a: Sign in to confirm you’re not a bot. Use --cookies")).toContain("Try again later");
    expect(error("[youtube] a: Sign in to confirm your age")).toContain("age limit");
    expect(error("[Instagram] a: login required")).toContain("signed-in");
    expect(error("[youtube] a: Video unavailable")).toContain("isn’t there");
    expect(error("Unable to download webpage: HTTP Error 404: Not Found (current)")).toContain("isn’t there");
    expect(error("Video is live")).toContain("live");
    expect(error("something new")).toBe("The video couldn’t be saved.");
    expect(explainVideoFailure("<urlopen error timed out>").retry).toBe(true);
  });
});

describe("the video queue", () => {
  const web = (html: string): void => {
    fake.invoke.mockImplementation(async (command) =>
      command === "fetch_web_page"
        ? { url: "https://a.b", contentType: "application/json", data: btoa(html) }
        : undefined,
    );
  };

  it("starts on saving, beside pages, and only when it is on", async () => {
    updateVideoSettings({ save: false });
    const made = item("item-1");
    fetchSaved(made);
    fetchMissing([made]);
    expect(videoQueue.get().total).toBe(0);
    updateVideoSettings({ save: true });
    const stop = startResourceFetch(false);
    // A long download doesn't hold up a page.
    fake.save.mockReturnValue(new Promise(() => undefined));
    fetchSaved(made);
    web(JSON.stringify({ html: "<blockquote><p>Just words</p></blockquote>" }));
    fetchSaved(item("item-2", { type: "website", url: POST }));
    await vi.waitFor(() => expect(stored("item-2").content?.status).toBe("done"));
    expect(videoQueue.get().currentId).toBe("item-1");
    stopFetching();
    expect(fake.invoke).toHaveBeenCalledWith("resources_video_stop", { id: "item-1" });
    stop();
  });

  it("looks for a video when X's data only says there is media", async () => {
    web(JSON.stringify({ html: '<blockquote><p>Look <a href="https://t.co/b">pic.twitter.com/b</a></p></blockquote>' }));
    item("item-1", { type: "website", url: POST });
    expect(await fetchItem("item-1")).toBe("done");
    expect(videoQueue.get().queue).toEqual(["item-1"]);
  });

  it("says how a batch went, and waits while offline", async () => {
    const stop = startResourceFetch(false);
    fake.save.mockImplementationOnce(async () => {
      goOnline(false);
      throw new Error("<urlopen error Temporary failure in name resolution>");
    });
    fake.save.mockResolvedValueOnce(saved()).mockRejectedValueOnce("Video unavailable");
    fetchMissing([item("item-1"), item("item-2")]);
    await vi.waitFor(() => expect(videoQueue.get()).toMatchObject({ currentId: null, total: 2 }));
    goOnline(true);
    window.dispatchEvent(new Event("online"));
    await vi.waitFor(() => expect(fake.notices).toHaveLength(1));
    expect(fake.notices[0]?.message).toMatch(/^Saved 1 of 2 videos/);
    stop();
  });

  it("starts recent ones by itself, and failures that may pass", () => {
    const now = Date.now();
    const ago = (minutes: number): number => now - minutes * 60_000;
    const failed = (retry?: true): Partial<Resource> => ({
      createdAt: ago(600),
      content: { status: "failed", at: 1, kind: "video", video: { status: "failed", at: ago(500), ...(retry ? { retry } : {}) } },
    });
    const items = [
      item("item-phone", { createdAt: ago(10) }),
      item("item-new", { createdAt: ago(1) }),
      item("item-old", { createdAt: ago(60 * 24 * 30) }),
      item("item-down", failed(true)),
      item("item-gone", failed()),
    ];
    expect(videosDueByItself(items, now)).toEqual(["item-phone", "item-down"]);
    updateVideoSettings({ save: false });
    expect(videosDueByItself(items, now)).toEqual([]);
  });

  it("names the progress of both", () => {
    const state = (total: number, finished = 0) => ({ queue: [], currentId: "a", finished, total, failed: 0 });
    expect(fetchBothLabel(state(29, 2), state(4), 42, true)).toBe("Fetching 3 of 29 · video 1 of 4, 42%");
    expect(fetchBothLabel(state(0), state(1), 42, true)).toBe("Saving video 42%");
    expect(fetchBothLabel(state(0), state(1), undefined, true)).toBe("Saving video…");
    expect(fetchBothLabel(state(0), state(1), 5, false)).toBe("Waiting for the internet");
  });
});

describe("turning it on", () => {
  it("is on only once the programs are here", async () => {
    updateVideoSettings({ save: false });
    fake.invoke.mockRejectedValueOnce("Programs not downloaded: the checksum is wrong");
    await expect(turnOnVideos()).rejects.toThrow("couldn’t be downloaded");
    expect(loadResourceSettings().videos.save).toBe(false);
    await turnOnVideos();
    expect(fake.invoke).toHaveBeenLastCalledWith("resources_video_set_up");
    expect(loadResourceSettings().videos.save).toBe(true);
  });
});
