// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import {
  capText,
  decodePage,
  isXUrl,
  placePictures,
  readPage,
  readXPost,
  xPostDate,
  xPostId,
} from "./pageContent";

const PARAGRAPH =
  "Small teams ship faster when the plan fits on one page, because everyone can hold all of it in their head at once and nobody waits for a meeting.";

const ARTICLE = `<!doctype html><html><head>
  <title>One page plans | Example Blog</title>
  <meta property="og:site_name" content="Example Blog">
  <meta name="author" content="Asha Rao">
  <meta property="article:published_time" content="2026-11-02T08:00:00Z">
</head><body>
  <nav><a href="/">Home</a><a href="/pricing">Pricing</a><a href="/login">Log in</a></nav>
  <article><h1>One page plans</h1>
    <p>${PARAGRAPH}</p>
    <p><img src="/img/plan.png" alt="A plan"></p>
    <h2>Why it works</h2><p>${PARAGRAPH}</p>
    <ul><li>Short</li><li>Shared</li></ul>
    <script>window.stolen = true</script>
  </article>
  <footer>Subscribe to our newsletter</footer>
</body></html>`;

const post = (name: string, id: string, text: string, extra = ""): string => `
  <div data-testid="cellInnerDiv"><article data-testid="tweet">
    <div data-testid="User-Name"><a href="/${name}"><span>${name} Name</span></a><a href="/${name}">@${name}</a>
      <a href="/${name}/status/${id}"><time datetime="2026-12-01T10:00:00.000Z">Dec 1</time></a></div>
    <div data-testid="tweetText" lang="en"><span>${text}</span></div>${extra}
  </article></div>`;

const PICTURE =
  '<div data-testid="tweetPhoto"><img alt="Image" src="https://pbs.twimg.com/media/AbC?format=jpg&name=small"></div>';

const LINK = "https://x.com/asha/status/1995000000000000002";

describe("addresses", () => {
  it("knows an X post", () => {
    expect(xPostId("https://x.com/asha/status/123?s=20")).toBe("123");
    expect(xPostId("https://mobile.twitter.com/asha/status/123/photo/1")).toBe("123");
    expect(xPostId("https://x.com/i/web/status/123")).toBe("123");
    expect(xPostId("https://x.com/asha")).toBeNull();
    expect(xPostId("https://notx.com/asha/status/123")).toBeNull();
    expect(isXUrl("https://x.com/asha")).toBe(true);
    expect(xPostDate("1995000000000000002")?.slice(0, 10)).toBe("2025-11-30");
    expect(xPostDate("20")).toBeUndefined();
  });

  it("decodes the page's own charset", () => {
    const cafe = btoa("caf\xe9");
    expect(decodePage(cafe, "text/html; charset=ISO-8859-1")).toBe("café");
    expect(decodePage(btoa('<meta charset="windows-1252">caf\xe9'), "text/html")).toContain("café");
    expect(decodePage(btoa("plain"), "text/html; charset=nope")).toBe("plain");
  });
});

describe("a page", () => {
  it("keeps the article, its author and pictures, without menus", async () => {
    const content = await readPage(ARTICLE, "https://blog.example.com/plans");
    expect(content).toMatchObject({
      kind: "article",
      title: "One page plans",
      author: "Asha Rao",
      site: "Example Blog",
      pictures: ["https://blog.example.com/img/plan.png"],
    });
    expect(content?.published).toContain("2026-11-02");
    expect(content?.text).toContain(PARAGRAPH);
    expect(content?.text).toContain("## Why it works");
    expect(content?.text).not.toMatch(/Pricing|newsletter|stolen/);
  });

  it("has nothing to keep when the page is only a script", async () => {
    expect(await readPage("<body><div id=root></div><noscript>Turn on JavaScript</noscript></body>", "https://a.example/")).toBeNull();
    const checkpoint = `<title>Just a moment...</title><body><p>${PARAGRAPH}</p></body>`;
    expect(await readPage(checkpoint, "https://a.example/")).toBeNull();
  });
});

describe("an open X page", () => {
  it("keeps the saved post, not the one it answers or its replies", async () => {
    const html = `<body><main>
      ${post("bob", "1995000000000000001", "What do you use for plans?")}
      ${post("asha", "1995000000000000002", "One page. That is all.", PICTURE)}
      ${post("asha", "1995000000000000003", "And a second page if you must.")}
      ${post("carl", "1995000000000000004", "Buy my course")}
    </main></body>`;
    const content = await readPage(html, LINK);
    expect(content).toMatchObject({ kind: "post", site: "X", author: "@asha" });
    expect(content?.text).toContain("One page. That is all.");
    expect(content?.text).toContain("And a second page if you must.");
    expect(content?.text).not.toMatch(/What do you use|Buy my course/);
    expect(content?.pictures).toHaveLength(1);
    expect(content?.partial).toBeUndefined();
  });

  it("takes one post out of a timeline", async () => {
    const html = `<body>${post("asha", "1995000000000000009", "Newer")}
      ${post("asha", "1995000000000000002", "One page.", '<button data-testid="tweet-text-show-more-link">Show more</button>')}
      ${post("asha", "1995000000000000001", "Older")}</body>`;
    const content = await readPage(html, LINK, "https://x.com/asha");
    expect(content?.text).toContain("One page.");
    expect(content?.text).not.toMatch(/Newer|Older/);
    expect(content?.partial).toBe(true);
  });

  it("is null when the page doesn't show the post", async () => {
    expect(await readPage(`<body>${post("bob", "1", "Hi")}</body>`, LINK)).toBeNull();
  });
});

describe("X's own data", () => {
  const data = (html: string): string =>
    JSON.stringify({ author_name: "Asha Rao", author_url: "https://twitter.com/asha", html: `<blockquote class="twitter-tweet">${html}</blockquote>` });

  it("gives the text, author and date", async () => {
    const content = await readXPost(
      data('<p lang="en" dir="ltr">One page.<br><br>With <a href="https://twitter.com/hashtag/plans">#plans</a> <a href="https://t.co/a">https://t.co/a</a></p>&mdash; Asha'),
      LINK,
    );
    expect(content).toMatchObject({ kind: "post", author: "Asha Rao (@asha)", site: "X" });
    expect(content?.text).toContain("One page.");
    expect(content?.text).toContain("#plans");
    expect(content?.text).toContain("https://t.co/a");
    expect(content?.partial).toBeUndefined();
  });

  it("says when pictures or the end are missing", async () => {
    const pictures = await readXPost(data('<p>Look <a href="https://t.co/b">pic.twitter.com/b</a></p>'), LINK);
    expect(pictures).toMatchObject({ text: "Look", partial: true });
    expect((await readXPost(data("<p>A very long post that goes on…</p>"), LINK))?.partial).toBe(true);
    expect(await readXPost("<html>", LINK)).toBeNull();
    expect(await readXPost("{}", LINK)).toBeNull();
  });
});

describe("long pages and pictures", () => {
  it("cuts between paragraphs", () => {
    const { text, cut } = capText(`${"a".repeat(80)}\n\n${"b".repeat(80)}`, 100);
    expect(cut).toBe(true);
    expect(text).toBe(`${"a".repeat(80)}\n\n*Cut here: the page is longer than Hari keeps.*`);
    expect(capText("short", 100)).toEqual({ text: "short", cut: false });
  });

  it("shows downloaded pictures from the item and links the others", () => {
    const text = "![One](<https://a.example/1.png>) and ![](<https://a.example/2.png>)";
    expect(placePictures(text, new Map([["https://a.example/1.png", "page-1.png"]]))).toBe(
      "![One](page-1.png) and [Picture](<https://a.example/2.png>)",
    );
  });
});
