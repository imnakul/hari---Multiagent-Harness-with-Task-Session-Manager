import type { ResourceContent } from "./resourceModel";

/**
 * Reads what a web page or an X post says (fork, L-580). Defuddle finds the
 * article and leaves out menus and ads. A page arrives as text and is parsed
 * into a document that runs no scripts and loads nothing. Only Defuddle's
 * `parse()` is used: `parseAsync()` may ask other companies' services for the
 * page, which would tell them what was saved.
 */

export type PageContent = {
  kind: NonNullable<ResourceContent["kind"]>;
  /** Markdown; pictures are still web addresses. */
  text: string;
  title?: string;
  description?: string;
  site?: string;
  author?: string;
  published?: string;
  partial?: boolean;
  /** Whether an X post has a video; from X's own data it is only known that it has media. */
  video?: "yes" | "maybe";
  /** Addresses of the pictures in `text`, in order. */
  pictures: string[];
};

/** Less than this is a menu or a "turn on JavaScript" line, not a page. */
const MIN_TEXT = 80;
/** One record goes online as JSON of at most 400 KB, notes included. */
const MAX_STORED_BYTES = 220_000;
/** Titles of a site's "are you a person?" page, which comes in place of the real one. */
const CHECKPOINT =
  /client challenge|just a moment|attention required|access denied|verify(?:ing)? (?:that )?you|are you (?:a )?(?:human|robot)|security check|captcha/i;
const MAX_CHECKPOINT = 1000;
const CUT_NOTE = "*Cut here: the page is longer than Hari keeps.*";
const PICTURE = /!\[((?:\\.|[^\]\\])*)\]\(\s*<?([^\s)>]+)>?(?:\s+"[^"]*")?\s*\)/g;
const X_HOST = /^(?:www\.|mobile\.|m\.)?(?:x|twitter)\.com$/i;

export function isXUrl(url: string): boolean {
  try {
    return X_HOST.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

/** The id of the X post a link opens, or null. */
export function xPostId(url: string): string | null {
  if (!isXUrl(url)) return null;
  return /^\/(?:i\/web|i|\w{1,15})\/status(?:es)?\/(\d{1,25})(?:\/|$)/.exec(new URL(url).pathname)?.[1] ?? null;
}

/** X's own public data about one post; no account or key. */
export function xPostDataUrl(url: string): string {
  const query = new URLSearchParams({ url, omit_script: "1", dnt: "1", hide_thread: "1" });
  return `https://publish.x.com/oembed?${query}`;
}

/** An X post's id holds the moment it was made (since November 2010). */
export function xPostDate(id: string): string | undefined {
  if (id.length < 15) return undefined;
  return new Date(Number(BigInt(id) >> 22n) + 1_288_834_974_657).toISOString();
}

/** The page's bytes as text, in the charset the site or the page names. */
export function decodePage(data: string, contentType: string): string {
  const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
  const start = new TextDecoder("latin1").decode(bytes.subarray(0, 2048));
  const charset =
    /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ??
    /<meta[^>]+charset=["']?([\w-]+)/i.exec(start)?.[1] ??
    "utf-8";
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

function storedBytes(text: string): number {
  return new TextEncoder().encode(JSON.stringify(text)).length;
}

/** Cuts a very long page between paragraphs, so it still syncs online. */
export function capText(text: string, max = MAX_STORED_BYTES): { text: string; cut: boolean } {
  if (storedBytes(text) <= max) return { text, cut: false };
  let low = 0;
  let high = text.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (storedBytes(text.slice(0, middle)) <= max) low = middle;
    else high = middle - 1;
  }
  const edge = text.lastIndexOf("\n\n", low);
  return { text: `${text.slice(0, edge > low / 2 ? edge : low).trimEnd()}\n\n${CUT_NOTE}`, cut: true };
}

/** Makes picture addresses whole and lists them; ones that aren't on the web go. */
function takePictures(markdown: string, base: string): { text: string; pictures: string[] } {
  const pictures = new Set<string>();
  const text = markdown.replace(PICTURE, (_all, alt: string, src: string) => {
    try {
      const { href, protocol } = new URL(src, base);
      if (protocol !== "https:" && protocol !== "http:") return "";
      pictures.add(href);
      return `![${alt}](<${href}>)`;
    } catch {
      return "";
    }
  });
  return { text, pictures: [...pictures] };
}

/**
 * The text with its downloaded pictures shown from the item's own files; one
 * that wasn't downloaded stays as a link.
 */
export function placePictures(text: string, files: ReadonlyMap<string, string>): string {
  return text.replace(PICTURE, (_all, alt: string, src: string) => {
    const file = files.get(src);
    return file ? `![${alt}](${encodeURIComponent(file)})` : `[${alt.trim() || "Picture"}](<${src}>)`;
  });
}

function clean(value: string | null | undefined, max: number): string | undefined {
  return value?.replace(/\s+/g, " ").trim().slice(0, max) || undefined;
}

type Reading = Omit<PageContent, "kind" | "pictures">;

function contentOf(kind: PageContent["kind"], reading: Reading, base: string): PageContent {
  const { text: whole, cut } = capText(reading.text.trim());
  const { text, pictures } = takePictures(whole, base);
  return {
    kind,
    text,
    pictures,
    ...(reading.title ? { title: reading.title } : {}),
    ...(reading.description ? { description: reading.description } : {}),
    ...(reading.site ? { site: reading.site } : {}),
    ...(reading.author ? { author: reading.author } : {}),
    ...(reading.published ? { published: reading.published } : {}),
    ...(reading.partial || cut ? { partial: true } : {}),
    ...(reading.video ? { video: reading.video } : {}),
  };
}

/** Loaded when the first page is read, so it doesn't slow the app's start. */
const reader = () => import("defuddle/full");

/**
 * Leaves only the saved post (and, on its own page, what follows it) in an
 * open X page: the page shows the posts it answers above it, and a timeline
 * has many. Returns the post, or null when the page doesn't show it.
 */
function keepPost(page: Document, id: string, alone: boolean): Element | null {
  const own = new RegExp(`/status/${id}(?:$|[/?#])`);
  const posts = [...page.querySelectorAll("article")].filter((post) => !post.parentElement?.closest("article"));
  const linked = posts.filter((post) =>
    [...post.querySelectorAll("a[href]")].some((link) => own.test(link.getAttribute("href") ?? "")),
  );
  // Its date links to it; elsewhere the link is a quote or a mention.
  const dated = linked.find((post) =>
    [...post.querySelectorAll("a[href]")].some(
      (link) => own.test(link.getAttribute("href") ?? "") && link.querySelector("time"),
    ),
  );
  const target = dated ?? linked[0];
  if (!target) return null;
  if (alone) {
    page.body.replaceChildren(target);
    return target;
  }
  for (const post of posts.slice(0, posts.indexOf(target))) post.remove();
  return target;
}

/** What an open or fetched page says; null when it has no text to keep. */
export async function readPage(html: string, url: string, openedAt = url): Promise<PageContent | null> {
  const page = new DOMParser().parseFromString(html, "text/html");
  const postId = xPostId(url);
  let partial = false;
  let video = false;
  if (postId) {
    const post = keepPost(page, postId, xPostId(openedAt) !== postId);
    if (!post) return null;
    partial = post.querySelector('[data-testid="tweet-text-show-more-link"]') !== null;
    video = post.querySelector("video, [data-testid='videoPlayer'], [data-testid='videoComponent']") !== null;
  }
  const { default: Defuddle } = await reader();
  const found = new Defuddle(page, {
    url,
    markdown: true,
    useAsync: false,
    includeReplies: postId ? false : "extractors",
  }).parse();
  const text = found.content.trim();
  if (postId ? !text : text.replace(PICTURE, "").trim().length < MIN_TEXT) return null;
  if (text.length < MAX_CHECKPOINT && CHECKPOINT.test(page.title)) return null;
  return contentOf(
    postId ? "post" : "article",
    {
      text,
      title: clean(found.title, 300),
      description: clean(found.description, 1000),
      site: postId ? "X" : clean(found.site, 120),
      author: clean(found.author, 200),
      published: postId ? xPostDate(postId) : clean(found.published, 100),
      partial,
      ...(video ? { video: "yes" as const } : {}),
    },
    url,
  );
}

function field(data: object, name: string): string {
  const value: unknown = Reflect.get(data, name);
  return typeof value === "string" ? value : "";
}

/**
 * An X post from X's own data. It has no pictures and cuts long posts, so
 * those come back as partial.
 */
export async function readXPost(json: string, url: string): Promise<PageContent | null> {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null) return null;
  const page = new DOMParser().parseFromString(field(data, "html"), "text/html");
  const body = page.querySelector("blockquote p");
  if (!body) return null;
  let partial = false;
  let media = false;
  for (const link of body.querySelectorAll("a")) {
    const label = link.textContent ?? "";
    if (/^pic\.(?:x|twitter)\.com\//.test(label)) {
      partial = true;
      media = true;
      link.remove();
    } else if (/^[@#$]/.test(label)) link.replaceWith(label);
  }
  if (/…\s*$/.test(body.textContent ?? "")) partial = true;
  const { createMarkdownContent } = await reader();
  const text = createMarkdownContent(body.outerHTML, url).trim();
  if (!text && !partial) return null;
  const name = clean(field(data, "author_name"), 100);
  const handle = /\/(\w{1,15})\/?$/.exec(field(data, "author_url"))?.[1];
  const id = xPostId(url);
  return contentOf(
    "post",
    {
      text: text || "*This post is only pictures or a video.*",
      site: "X",
      author: [name, handle ? `(@${handle})` : ""].filter(Boolean).join(" ") || undefined,
      published: id ? xPostDate(id) : undefined,
      partial,
      ...(media ? { video: "maybe" as const } : {}),
    },
    url,
  );
}
