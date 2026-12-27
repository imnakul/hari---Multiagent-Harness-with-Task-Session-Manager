import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({
  items: new Map<string, Record<string, unknown>>(),
  next: 0,
}));

vi.mock("./resourceStore", () => ({
  loadResources: vi.fn(async () => undefined),
  findResource: (id: string) => store.items.get(id),
  draftResource: (patch: Record<string, unknown>) => ({
    id: `r${++store.next}`,
    title: "Untitled",
    tags: [],
    media: [],
    comments: [],
    ...patch,
  }),
  saveResource: vi.fn(async (item: Record<string, unknown>) => {
    store.items.set(item.id as string, item);
    return item;
  }),
  importResourceFile: vi.fn(async (_id: string, path: string) => ({
    file: path.split(/[\\/]/).pop(),
    name: "file",
  })),
  downloadResourceImage: vi.fn(async (_id: string, _url: string, name: string) => ({
    file: `${name}.jpg`,
    name,
  })),
}));

vi.mock("./resourceSave", () => ({
  saveLink: vi.fn(async (url: string, options: Record<string, unknown>) => {
    const item = {
      id: `r${++store.next}`,
      title: (options.title as string) || url,
      url,
      type: (options.type as string) || "link",
      tags: options.tags ?? [],
      media: [],
      comments: [],
    };
    store.items.set(item.id, item);
    return { resource: item, duplicate: false };
  }),
  saveImageUrl: vi.fn(async () => {
    throw new Error("blocked");
  }),
}));

import {
  extensionTags,
  parseBrowserSave,
  saveFromExtension,
  selectionTitle,
  textFragmentUrl,
  updateFromExtension,
} from "./browserSave";
import { saveLink } from "./resourceSave";

const details = {
  title: "A page",
  siteName: "Example",
  description: "About it",
  image: "https://example.com/og.jpg",
  poster: "",
  favicon: "data:image/png;base64,AAAA",
  keywords: ["Design, Motion", "x"],
};

beforeEach(() => {
  store.items.clear();
  store.next = 0;
});

describe("parseBrowserSave", () => {
  it("keeps web addresses only and drops a non-image icon", () => {
    const save = parseBrowserSave({
      kind: "page",
      pageUrl: "https://example.com/a",
      srcUrl: "javascript:alert(1)",
      details: { ...details, favicon: "<svg>", image: "file:///c:/x" },
    });
    expect(save?.srcUrl).toBe("");
    expect(save?.details.favicon).toBe("");
    expect(save?.details.image).toBe("");
  });

  it("refuses unknown kinds and empty selections", () => {
    expect(parseBrowserSave({ kind: "tab", pageUrl: "https://a.b" })).toBeNull();
    expect(parseBrowserSave({ kind: "selection", selectionText: "  " })).toBeNull();
    expect(parseBrowserSave(null)).toBeNull();
  });
});

describe("helpers", () => {
  it("links short and long selections to their text", () => {
    expect(textFragmentUrl("https://a.b/p#top", "hello world")).toBe(
      "https://a.b/p#:~:text=hello%20world",
    );
    expect(
      textFragmentUrl("https://a.b/p", "one two three four five six seven eight nine-ten"),
    ).toBe("https://a.b/p#:~:text=one%20two%20three%20four,six%20seven%20eight%20nine%2Dten");
  });

  it("splits keywords into at most five tags", () => {
    expect(extensionTags(["Design, Motion", "x", "a", "b", "c", "d"])).toEqual([
      "design",
      "motion",
    ]);
    expect(extensionTags(["aa,bb,cc,dd,ee,ff"])).toHaveLength(5);
  });

  it("titles a selection from its first line", () => {
    expect(selectionTitle("First line\nsecond")).toBe("First line");
    expect(selectionTitle("word ".repeat(40)).endsWith("…")).toBe(true);
  });
});

describe("saveFromExtension", () => {
  it("saves selected text with a link back to it", async () => {
    const reply = await saveFromExtension(
      { kind: "selection", pageUrl: "https://a.b/p", selectionText: "Quote here", details },
      null,
    );
    const item = store.items.get(reply.id)!;
    expect(item.type).toBe("text");
    expect(item.text).toBe("Quote here");
    expect(item.url).toBe("https://a.b/p#:~:text=Quote%20here");
    expect(item.source).toBe("extension");
    expect(reply.types.length).toBeGreaterThan(3);
  });

  it("attaches a fetched picture as the cover", async () => {
    const reply = await saveFromExtension(
      { kind: "image", pageUrl: "https://a.b/p", srcUrl: "https://a.b/i.png", details },
      "C:\\tmp\\in\\photo.png",
    );
    const item = store.items.get(reply.id)!;
    expect(item.type).toBe("image");
    expect(item.cover).toBe("photo.png");
    expect(item.title).toBe("A page");
  });

  it("falls back to the page when the picture can't be downloaded", async () => {
    const reply = await saveFromExtension(
      { kind: "image", pageUrl: "https://a.b/p", srcUrl: "https://a.b/i.png", details },
      null,
    );
    expect(reply.note).toMatch(/saved the page/);
    const item = store.items.get(reply.id)!;
    expect(item.url).toBe("https://a.b/p");
    expect(item.type).toBe("image");
    expect(item.cover).toBe("preview.jpg");
    expect(item.favicon).toBe(details.favicon);
  });

  it("hands over the open page's text, but not another page's (L-580)", async () => {
    const page = { kind: "page", pageUrl: "https://a.b/p", html: "<p>Hi</p>", details };
    const opened = (): unknown => vi.mocked(saveLink).mock.lastCall?.[1].open;
    await saveFromExtension(page, null);
    expect(opened()).toEqual({ html: "<p>Hi</p>", url: "https://a.b/p" });
    await saveFromExtension({ ...page, kind: "link", linkUrl: "https://c.d/" }, null);
    expect(opened()).toBeUndefined();
    await saveFromExtension({ ...page, kind: "link", linkUrl: "https://x.com/a/status/12" }, null);
    expect(opened()).toEqual({ html: "<p>Hi</p>", url: "https://a.b/p" });
  });

  it("rejects what it can't read", async () => {
    await expect(saveFromExtension({ kind: "nope" }, null)).rejects.toThrow();
  });
});

describe("updateFromExtension", () => {
  it("changes the type and tags, ignoring unknown types", async () => {
    store.items.set("r9", { id: "r9", title: "T", type: "link", tags: ["a"], media: [] });
    const reply = await updateFromExtension({ id: "r9", type: "video", tags: ["New Tag"] });
    expect(reply.type).toBe("video");
    expect(reply.tags).toEqual(["new-tag"]);
    const again = await updateFromExtension({ id: "r9", type: "bogus" });
    expect(again.type).toBe("video");
  });

  it("says when the item is gone", async () => {
    await expect(updateFromExtension({ id: "missing" })).rejects.toThrow(/no longer/);
  });
});
