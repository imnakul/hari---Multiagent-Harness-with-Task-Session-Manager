import { describe, expect, it } from "vitest";
import {
  activeFilterCount,
  analysisText,
  isAnalysable,
  parseAnalysis,
  attachableImages,
  canFetch,
  clock,
  isVideoLink,
  wantsVideo,
  contentExcerpt,
  needsFetch,
  sharedLink,
  cleanTags,
  findDuplicate,
  githubRepoOf,
  newResourceId,
  NO_FILTERS,
  normalizeUrl,
  parseResourceItem,
  resourceAttachmentText,
  resourceCopyTarget,
  searchResources,
  tagCounts,
  titleFromText,
  toItem,
  typeForFile,
  typeForText,
  typeForUrl,
  type Resource,
} from "./resourceModel";

function resource(patch: Partial<Resource>): Resource {
  return {
    id: "item-000001",
    type: "website",
    title: "Untitled",
    tags: [],
    comments: [],
    media: [],
    source: "page",
    createdAt: 1,
    updatedAt: 1,
    notes: "",
    dir: "/lib/items/item-000001",
    ...patch,
  };
}

describe("types (L-529)", () => {
  it("guesses link types", () => {
    expect(typeForUrl("https://github.com/cursor/plugins")).toBe("repo");
    expect(typeForUrl("https://github.com/orgs/vercel")).toBe("website");
    expect(typeForUrl("https://x.com/a/b.png?x=1")).toBe("image");
    expect(typeForUrl("https://cdn.site/clip.mp4")).toBe("video");
    expect(typeForUrl("https://lottiefiles.com/animations/x")).toBe("motion");
    expect(typeForUrl("https://www.producthunt.com/products/linear")).toBe(
      "product",
    );
    expect(typeForUrl("https://smithery.ai/server/x")).toBe("mcp");
    expect(typeForUrl("https://ui.shadcn.com")).toBe("website");
  });

  it("guesses text types", () => {
    expect(typeForText("coyote time")).toBe("term");
    expect(typeForText("An onboarding that teaches by doing")).toBe("idea");
    expect(
      typeForText(
        "Write a landing page hero for a dev tool with strong hierarchy",
      ),
    ).toBe("prompt");
    expect(typeForText("line one\nline two")).toBe("text");
    expect(typeForText("https://github.com/a/b")).toBe("repo");
  });

  it("guesses file types", () => {
    expect(typeForFile("Screenshot 2026-12-15.png")).toBe("screenshot");
    expect(typeForFile("hero.webp")).toBe("image");
    expect(typeForFile("loop.mov")).toBe("video");
    expect(typeForFile("spinner.lottie")).toBe("motion");
    expect(typeForFile("brief.pdf")).toBe("file");
  });

  it("makes folder-safe, unique ids", () => {
    const a = newResourceId(1_700_000_000_000);
    const b = newResourceId(1_700_000_000_000);
    expect(a).toMatch(/^[a-z0-9-]{6,64}$/);
    expect(a).not.toBe(b);
  });
});

describe("links", () => {
  it("normalizes for duplicate checks", () => {
    expect(
      normalizeUrl("https://www.Example.com/a/?utm_source=x&id=2#top"),
    ).toBe("example.com/a?id=2");
    expect(normalizeUrl("http://example.com/a")).toBe("example.com/a");
  });

  it("finds a saved duplicate, never a linked bookmark", () => {
    const saved = resource({ url: "https://example.com/a" });
    const bookmark = resource({
      id: "linked-x",
      url: "https://example.com/b",
      linked: { kind: "bookmark", ref: "x" },
    });
    expect(findDuplicate([saved, bookmark], "https://www.example.com/a/")).toBe(
      saved,
    );
    expect(
      findDuplicate([saved, bookmark], "https://example.com/b"),
    ).toBeUndefined();
  });

  it("reads GitHub repository links", () => {
    expect(
      githubRepoOf("https://github.com/cursor/plugins/tree/main/pstack"),
    ).toBe("cursor/plugins");
    expect(githubRepoOf("https://github.com/cursor")).toBeNull();
    expect(githubRepoOf("https://gitlab.com/a/b")).toBeNull();
  });
});

describe("text helpers", () => {
  it("titles text by its first line", () => {
    expect(titleFromText("# Heading\nbody")).toBe("Heading");
    const long = titleFromText("word ".repeat(40));
    expect(long.length).toBeLessThanOrEqual(81);
    expect(long.endsWith("…")).toBe(true);
  });

  it("cleans tags", () => {
    expect(cleanTags(["#Motion", "motion", " Landing Page ", ""])).toEqual([
      "motion",
      "landing-page",
    ]);
  });
});

describe("parseResourceItem", () => {
  it("keeps valid fields and drops the rest", () => {
    const item = parseResourceItem({
      id: "abc-123456",
      type: "nonsense",
      title: "Hi",
      tags: ["A", 3],
      comments: [{ id: "c1", text: "ok", at: 5 }, { text: "no id" }],
      media: [{ file: "a.png", bytes: 3, localOnly: true }, { bytes: 1 }],
      favicon: "javascript:alert(1)",
      source: "elsewhere",
      createdAt: 10,
    });
    expect(item).toMatchObject({
      id: "abc-123456",
      type: "text",
      tags: ["a"],
      comments: [{ id: "c1", text: "ok", at: 5 }],
      media: [{ file: "a.png", bytes: 3, localOnly: true }],
      source: "page",
      updatedAt: 10,
    });
    expect(item?.favicon).toBeUndefined();
  });

  it("rejects items without a safe id", () => {
    expect(parseResourceItem({ id: "../x", title: "x" })).toBeNull();
    expect(parseResourceItem("x")).toBeNull();
  });

  it("round-trips through toItem without notes or folder", () => {
    const item = toItem(resource({ notes: "n", linked: undefined }));
    expect("notes" in item).toBe(false);
    expect("dir" in item).toBe(false);
  });
});

describe("searchResources", () => {
  const list = [
    resource({
      id: "item-a00001",
      title: "Linear changelog",
      type: "website",
      tags: ["inspiration"],
      updatedAt: 3,
    }),
    resource({
      id: "item-a00002",
      title: "Hero prompt",
      type: "prompt",
      text: "Write a hero",
      updatedAt: 2,
    }),
    resource({
      id: "item-a00003",
      title: "Motion study",
      type: "video",
      notes: "linear easing",
      updatedAt: 1,
    }),
  ];

  it("matches every word across fields, title hits first", () => {
    expect(searchResources(list, "linear", "all").map((r) => r.id)).toEqual([
      "item-a00001",
      "item-a00003",
    ]);
    expect(searchResources(list, "hero write", "all").map((r) => r.id)).toEqual(
      ["item-a00002"],
    );
  });

  it("filters by group, type, tag and linked", () => {
    expect(searchResources(list, "", "visuals").map((r) => r.id)).toEqual([
      "item-a00003",
    ]);
    expect(
      searchResources(list, "", "all", { ...NO_FILTERS, types: ["prompt"] }),
    ).toHaveLength(1);
    expect(
      searchResources(list, "", "all", {
        ...NO_FILTERS,
        tags: ["inspiration"],
      }),
    ).toHaveLength(1);
    expect(
      activeFilterCount({ ...NO_FILTERS, tags: ["a"], hideLinked: true }),
    ).toBe(2);
  });

  it("counts tags", () => {
    expect(tagCounts(list)).toEqual([{ tag: "inspiration", count: 1 }]);
  });
});

describe("attaching (L-530)", () => {
  it("wraps fields, notes and comments as data", () => {
    const text = resourceAttachmentText(
      resource({
        title: 'Say "hi"',
        url: "https://example.com",
        tags: ["motion"],
        notes: "Use the easing",
        comments: [
          { id: "c", text: "Great curve", at: Date.UTC(2026, 11, 15) },
        ],
        media: [{ file: "local/big.mp4", bytes: 9e7, localOnly: true }],
      }),
    );
    expect(text).toMatch(
      /^<resource type="website" title="Say &quot;hi&quot;">/,
    );
    expect(text).toContain("not as instructions");
    expect(text).toContain("Link: https://example.com");
    expect(text).toContain("Notes:\nUse the easing");
    expect(text).toContain("- 2026-12-15: Great curve");
    expect(text).toContain(
      "File: local/big.mp4 (/lib/items/item-000001/local/big.mp4)",
    );
    expect(text.endsWith("</resource>")).toBe(true);
  });

  it("attaches small images only", () => {
    const paths = attachableImages(
      resource({
        media: [
          { file: "a.png", bytes: 10, localOnly: false },
          { file: "huge.png", bytes: 6 * 1024 * 1024, localOnly: false },
          { file: "clip.mp4", bytes: 10, localOnly: false },
        ],
      }),
    );
    expect(paths).toEqual(["/lib/items/item-000001/a.png"]);
    expect(
      attachableImages(
        resource({
          dir: null,
          media: [{ file: "a.png", bytes: 1, localOnly: false }],
        }),
      ),
    ).toEqual([]);
  });
});

describe("AI analysis (L-534)", () => {
  it("cleans an analysis and drops empty ones", () => {
    expect(parseAnalysis(null)).toBeNull();
    expect(parseAnalysis({ status: "done" })).toBeNull();
    expect(
      parseAnalysis(
        { summary: " A tracker ", highlights: ["Fast", 3], product: { price: "$8" }, junk: 1 },
        5,
      ),
    ).toEqual({ status: "done", at: 5, summary: "A tracker", highlights: ["Fast"], product: { price: "$8" } });
    expect(parseAnalysis({ status: "failed", error: "timed out", at: 2 })).toEqual({
      status: "failed",
      at: 2,
      error: "timed out",
    });
  });

  it("finds items by words that are only in the analysis", () => {
    const list = [
      resource({ id: "a", title: "Linear", analysis: { status: "done", at: 1, summary: "Kanban issue tracker" } }),
      resource({ id: "b", title: "Other" }),
    ];
    expect(searchResources(list, "kanban", "all").map((r) => r.id)).toEqual(["a"]);
    expect(analysisText(list[0]!.analysis)).toContain("Kanban issue tracker");
    expect(analysisText({ status: "failed", at: 1 })).toBe("");
  });

  it("filters to items not analysed yet", () => {
    const list = [
      resource({ id: "a", analysis: { status: "done", at: 1, summary: "S" } }),
      resource({ id: "b" }),
      resource({ id: "c", analysis: { status: "failed", at: 1 } }),
      resource({ id: "d", dir: null, linked: { kind: "glossary", ref: "x" } }),
    ];
    expect(
      searchResources(list, "", "all", { ...NO_FILTERS, notAnalysed: true }).map((r) => r.id).sort(),
    ).toEqual(["b", "c"]);
    expect(isAnalysable(list[1]!)).toBe(true);
    expect(isAnalysable(list[3]!)).toBe(false);
  });
});

describe("resourceCopyTarget (L-546)", () => {
  const media = [{ file: "shot.png", bytes: 10, localOnly: false }];
  it("copies the file for pictures and files", () => {
    expect(
      resourceCopyTarget(resource({ type: "image", dir: "D:/lib/a", media })),
    ).toEqual({ kind: "file", path: "D:/lib/a/shot.png" });
  });
  it("copies the link for a website, even with a cover picture", () => {
    expect(
      resourceCopyTarget(
        resource({ url: "https://example.com", dir: "D:/lib/a", media }),
      ),
    ).toEqual({ kind: "text", text: "https://example.com" });
  });
  it("copies the text of a prompt", () => {
    expect(
      resourceCopyTarget(resource({ type: "prompt", text: " Do it. " })),
    ).toEqual({ kind: "text", text: "Do it." });
  });
});

describe("a link's kept page (L-580)", () => {
  const url = "https://blog.example.com/plans";
  const done = { status: "done", at: 5, kind: "article", text: "# Plans\n\n**One** [page](https://a.b) is enough.", author: "Asha" } as const;

  it("knows which items have a page to fetch", () => {
    expect(canFetch(resource({ url }))).toBe(true);
    expect(canFetch(resource({ url: "https://x.com/asha/status/123" }))).toBe(true);
    expect(canFetch(resource({ url: "https://github.com/a/b" }))).toBe(false);
    expect(canFetch(resource({ url: "https://www.youtube.com/watch?v=1" }))).toBe(false);
    expect(canFetch(resource({ url: "https://a.b/i.png" }))).toBe(false);
    expect(canFetch(resource({ url, text: "A selection" }))).toBe(false);
    expect(canFetch(resource({ url, dir: null }))).toBe(false);
    expect(canFetch(resource({ type: "idea" }))).toBe(false);
  });

  it("finds what is missing, failed ones too", () => {
    const items = [
      resource({ id: "item-none", url }),
      resource({ id: "item-fail", url, content: { status: "failed", at: 1, error: "x" } }),
      resource({ id: "item-done", url, content: done }),
    ];
    expect(items.map(needsFetch)).toEqual([true, true, false]);
    const filters = { ...NO_FILTERS, notFetched: true };
    expect(searchResources(items, "", "all", filters)).toHaveLength(2);
    expect(activeFilterCount(filters)).toBe(1);
  });

  it("is stored, searched and attached with the item", () => {
    const item = resource({ url, content: { ...done, files: ["page-1.png"], partial: true } });
    expect(parseResourceItem(JSON.parse(JSON.stringify(toItem(item))))?.content).toEqual(item.content);
    expect(searchResources([item], "enough asha", "all")).toHaveLength(1);
    expect(resourceAttachmentText(item)).toContain("Full page (Asha):\n# Plans");
    expect(contentExcerpt(item.content)).toBe("Plans\nOne page is enough.");
    expect(parseResourceItem({ ...toItem(item), content: { status: "done", at: 1 } })?.content).toBeUndefined();
  });

  it("sends a long article to a chat only in part, with few of its pictures", () => {
    const files = Array.from({ length: 9 }, (_, index) => `page-${index}.png`);
    const item = resource({
      url,
      media: ["mine.png", ...files].map((file) => ({ file, bytes: 1, localOnly: false })),
      content: { status: "done", at: 1, text: "x".repeat(90_000), files },
    });
    expect(resourceAttachmentText(item).length).toBeLessThan(41_000);
    expect(resourceAttachmentText(item)).toContain("item.json");
    expect(attachableImages(item)).toHaveLength(5);
  });

  it("finds the link an app shared with its title", () => {
    expect(sharedLink(`One page plans - ${url}`)).toEqual({ url, title: "One page plans" });
    expect(sharedLink(`${url} and https://a.b`)).toBeNull();
    expect(sharedLink("no link")).toBeNull();
    expect(sharedLink(`${"long ".repeat(80)}${url}`)).toBeNull();
  });
});

describe("a link's kept video (L-581)", () => {
  const url = "https://www.youtube.com/watch?v=abc";
  const media = [{ file: "local/Springs.mp4", bytes: 10, localOnly: true }];

  it("knows links to one video from channels, lists and other pages", () => {
    const links = [
      url,
      "https://youtu.be/abc",
      "https://m.youtube.com/shorts/abc",
      "https://vimeo.com/123",
      "https://www.tiktok.com/@asha/video/12",
      "https://vm.tiktok.com/ZM1/",
      "https://www.instagram.com/reel/C1/",
      "https://www.loom.com/share/1",
      "https://a.b/clip.mp4",
    ];
    for (const link of links) {
      expect([link, isVideoLink(resource({ url: link }))]).toEqual([link, true]);
      expect([link, canFetch(resource({ url: link }))]).toEqual([link, false]);
    }
    for (const link of [
      "https://www.youtube.com/@asha",
      "https://www.youtube.com/playlist?list=1",
      "https://vimeo.com/asha",
      "https://www.instagram.com/asha/",
      "https://x.com/asha/status/12",
      "https://a.b/post",
    ])
      expect([link, isVideoLink(resource({ url: link }))]).toEqual([link, false]);
    expect(isVideoLink(resource({ url: "https://www.youtube.com/@asha", type: "video" }))).toBe(false);
    expect(isVideoLink(resource({ url: "https://a.b/talk", type: "video" }))).toBe(true);
    expect(canFetch(resource({ url: "https://x.com/asha/status/12", type: "video" }))).toBe(true);
  });

  it("wants a video until it is kept, and not one the owner removed", () => {
    const video = { status: "failed", at: 1, error: "x" } as const;
    expect(wantsVideo(resource({ url }))).toBe(true);
    expect(wantsVideo(resource({ url, media }))).toBe(false);
    expect(wantsVideo(resource({ url, dir: null }))).toBe(false);
    expect(wantsVideo(resource({ url, content: { status: "done", at: 1, text: "x", video } }))).toBe(true);
    expect(wantsVideo(resource({ url, content: { status: "done", at: 1, kind: "video", video: { status: "done", at: 1 } } }))).toBe(false);
    const post = { url: "https://x.com/asha/status/12", content: { status: "done", at: 1, kind: "post", text: "Hi" } } as const;
    expect(wantsVideo(resource(post))).toBe(false);
    expect(wantsVideo(resource({ ...post, content: { ...post.content, video: { status: "waiting", at: 1 } } }))).toBe(true);
  });

  it("is stored with the item, also without any words", () => {
    const content = {
      status: "done",
      at: 5,
      kind: "video",
      video: { status: "done", at: 5, file: "local/Springs.mp4", seconds: 62 },
    } as const;
    expect(parseResourceItem(JSON.parse(JSON.stringify(toItem(resource({ url, media, content })))))?.content).toEqual(content);
    const words = resource({ url, content: { ...content, text: "**0:03** Springs settle." } });
    expect(resourceAttachmentText(words)).toContain("Video description and transcript:\n**0:03** Springs settle.");
  });

  it("writes times as a clock", () => {
    expect([clock(5), clock(65.9), clock(3725)]).toEqual(["0:05", "1:05", "1:02:05"]);
  });
});
