import {
  cleanTags,
  mediaKind,
  RESOURCE_TYPES,
  TYPE_META,
  typeForFile,
  type Resource,
  type ResourceType,
} from "./resourceModel";
import { xPostId } from "./pageContent";
import { saveImageUrl, saveLink } from "./resourceSave";
import {
  downloadResourceImage,
  draftResource,
  findResource,
  importResourceFile,
  loadResources,
  saveResource,
} from "./resourceStore";

/**
 * Saving what the "Save to Hari" Chrome extension sends (fork, L-547). The
 * Rust side checks the caller and hands over the page details and, when the
 * extension could fetch it, the file on disk.
 */

export type BrowserSaveKind = "image" | "video" | "selection" | "link" | "page";

export type PageDetails = {
  title: string;
  siteName: string;
  description: string;
  image: string;
  poster: string;
  /** A small data URL the extension fetched; empty when it couldn't. */
  favicon: string;
  keywords: string[];
};

export type BrowserSave = {
  kind: BrowserSaveKind;
  pageUrl: string;
  pageTitle: string;
  linkUrl: string;
  srcUrl: string;
  selectionText: string;
  /** The open page itself, for its text (L-580); empty when it wasn't sent. */
  html: string;
  details: PageDetails;
};

export type BrowserSaveReply = {
  id: string;
  title: string;
  type: ResourceType;
  duplicate: boolean;
  tags: string[];
  /** For the toast's Type menu. */
  types: { value: ResourceType; label: string }[];
  /** Why the file isn't attached, when the page link was saved instead. */
  note?: string;
};

const KINDS: readonly BrowserSaveKind[] = [
  "image",
  "video",
  "selection",
  "link",
  "page",
];

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function webUrl(value: unknown): string {
  const raw = text(value, 4096);
  try {
    const url = new URL(raw);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

/** The extension's message, checked field by field; null when unusable. */
export function parseBrowserSave(raw: unknown): BrowserSave | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const kind = KINDS.find((k) => k === value.kind);
  if (!kind) return null;
  const details = (
    value.details && typeof value.details === "object" ? value.details : {}
  ) as Record<string, unknown>;
  const favicon = text(details.favicon, 40_000);
  const save: BrowserSave = {
    kind,
    pageUrl: webUrl(value.pageUrl),
    pageTitle: text(value.pageTitle, 300),
    linkUrl: webUrl(value.linkUrl),
    srcUrl: webUrl(value.srcUrl),
    selectionText: text(value.selectionText, 100_000),
    html: text(value.html, 4_000_000),
    details: {
      title: text(details.title, 300),
      siteName: text(details.siteName, 120),
      description: text(details.description, 1000),
      image: webUrl(details.image),
      poster: webUrl(details.poster),
      favicon: favicon.startsWith("data:image/") ? favicon : "",
      keywords: Array.isArray(details.keywords)
        ? details.keywords.map((k) => text(k, 60)).filter(Boolean).slice(0, 30)
        : [],
    },
  };
  if (kind === "selection" && !save.selectionText) return null;
  if (kind === "link" && !save.linkUrl) return null;
  if (kind === "page" && !save.pageUrl) return null;
  return save;
}

/** Up to five of the page's own keywords, as tags. */
export function extensionTags(keywords: readonly string[]): string[] {
  return cleanTags(
    keywords
      .flatMap((k) => k.split(","))
      .map((k) => k.trim())
      .filter((k) => k.length > 1 && k.length <= 30),
  ).slice(0, 5);
}

/**
 * A link that scrolls to the selected text (a text fragment). Long
 * selections use their first and last few words.
 */
export function textFragmentUrl(pageUrl: string, selection: string): string {
  if (!pageUrl) return "";
  const words = selection.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (words.length === 0) return pageUrl;
  const encode = (part: string): string =>
    encodeURIComponent(part).replace(/-/g, "%2D");
  const fragment =
    words.length <= 8
      ? encode(words.join(" "))
      : `${encode(words.slice(0, 4).join(" "))},${encode(words.slice(-4).join(" "))}`;
  const base = pageUrl.split("#")[0] ?? pageUrl;
  return `${base}#:~:text=${fragment}`;
}

/** A title for a selection: its first line, cut at a word. */
export function selectionTitle(selection: string): string {
  const line = selection.trim().split(/\n/)[0]?.trim() ?? "";
  if (line.length <= 80) return line || "Selected text";
  const cut = line.slice(0, 80);
  const space = cut.lastIndexOf(" ");
  return `${space > 40 ? cut.slice(0, space) : cut}…`;
}

function pageTitle(save: BrowserSave): string {
  return save.details.title || save.pageTitle || save.pageUrl;
}

/** Fills what the app's own preview missed (sign-in pages, blocked fetches). */
async function withPageDetails(
  resource: Resource,
  save: BrowserSave,
  cover: string,
): Promise<Resource> {
  let next = { ...(findResource(resource.id) ?? resource) };
  const { details } = save;
  if (!next.description && details.description)
    next.description = details.description;
  if (!next.siteName && details.siteName) next.siteName = details.siteName;
  if (!next.favicon && details.favicon) next.favicon = details.favicon;
  if ((next.title === next.url || !next.title.trim()) && pageTitle(save))
    next.title = pageTitle(save);
  if (!next.cover && cover) {
    try {
      const media = await downloadResourceImage(next.id, cover, "preview");
      next = { ...next, media: [...next.media, media], cover: media.file };
    } catch {
      // no picture; the card shows the icon
    }
  }
  return saveResource(next);
}

function reply(resource: Resource, duplicate: boolean, note?: string): BrowserSaveReply {
  return {
    id: resource.id,
    title: resource.title,
    type: resource.type,
    duplicate,
    tags: resource.tags,
    types: RESOURCE_TYPES.map((value) => ({ value, label: TYPE_META[value].label })),
    ...(note ? { note } : {}),
  };
}

/** A web page saved as a link, with the page's own details as a fallback. */
async function savePage(
  url: string,
  save: BrowserSave,
  type: ResourceType | undefined,
  tags: string[],
  note?: string,
): Promise<BrowserSaveReply> {
  const { resource, duplicate } = await saveLink(url, {
    source: "extension",
    tags,
    ...(type ? { type } : {}),
    ...(url === save.pageUrl && pageTitle(save) ? { title: pageTitle(save) } : {}),
    // A link's own page isn't open, but an X post can be read off a timeline.
    ...(save.html && (url === save.pageUrl || xPostId(url))
      ? { open: { html: save.html, url: save.pageUrl } }
      : {}),
  });
  if (duplicate) return reply(resource, true);
  const cover =
    url === save.pageUrl ? save.details.poster || save.details.image : "";
  return reply(await withPageDetails(resource, save, cover), false, note);
}

/** Saves one extension request; `file` is the fetched picture or video. */
export async function saveFromExtension(
  raw: unknown,
  file: string | null,
): Promise<BrowserSaveReply> {
  const save = parseBrowserSave(raw);
  if (!save) throw new Error("The extension sent something Hari can't save.");
  await loadResources();
  const tags = extensionTags(save.details.keywords);
  const { details } = save;

  if (save.kind === "selection") {
    const words = save.selectionText;
    const resource = draftResource({
      type: "text",
      title: selectionTitle(words),
      text: words,
      source: "extension",
      tags,
      ...(save.pageUrl ? { url: textFragmentUrl(save.pageUrl, words) } : {}),
      ...(details.siteName ? { siteName: details.siteName } : {}),
      ...(details.favicon ? { favicon: details.favicon } : {}),
    });
    return reply(await saveResource(resource), false);
  }

  if (save.kind === "link") return savePage(save.linkUrl, save, undefined, tags);
  if (save.kind === "page") return savePage(save.pageUrl, save, undefined, tags);

  const media: ResourceType = save.kind === "video" ? "video" : "image";
  if (file) {
    const name = file.split(/[\\/]/).pop() || "file";
    let resource = draftResource({
      type: typeForFile(name) === "file" ? media : typeForFile(name),
      title: pageTitle(save) || name.replace(/\.[^.]+$/, ""),
      source: "extension",
      tags,
      ...(save.pageUrl ? { url: save.pageUrl } : {}),
      ...(details.description ? { description: details.description } : {}),
      ...(details.siteName ? { siteName: details.siteName } : {}),
      ...(details.favicon ? { favicon: details.favicon } : {}),
    });
    const entry = await importResourceFile(resource.id, file);
    resource = {
      ...resource,
      media: [entry],
      ...(mediaKind(entry.file) !== "file" ? { cover: entry.file } : {}),
    };
    resource = await saveResource(resource);
    // A video's picture for the card: the poster, else the page's preview.
    const still = media === "video" ? details.poster || details.image : "";
    if (still) {
      try {
        const poster = await downloadResourceImage(resource.id, still, "poster");
        resource = await saveResource({
          ...resource,
          media: [...resource.media, poster],
          cover: poster.file,
        });
      } catch {
        // the video itself stays the cover
      }
    }
    return reply(resource, false);
  }

  if (media === "image" && save.srcUrl) {
    try {
      const resource = await saveImageUrl(save.srcUrl, {
        source: "extension",
        tags,
        ...(pageTitle(save) ? { title: pageTitle(save) } : {}),
        ...(save.pageUrl ? { pageUrl: save.pageUrl } : {}),
      });
      return reply(
        await saveResource({
          ...resource,
          ...(details.siteName ? { siteName: details.siteName } : {}),
          ...(details.favicon ? { favicon: details.favicon } : {}),
          ...(details.description ? { description: details.description } : {}),
        }),
        false,
      );
    } catch {
      // falls back to the page below
    }
  }
  if (!save.pageUrl) throw new Error("Couldn't fetch that and the page has no address.");
  return savePage(
    save.pageUrl,
    save,
    media,
    tags,
    media === "video"
      ? "Streaming video can't be downloaded; saved the page with its picture."
      : "Couldn't download the picture; saved the page instead.",
  );
}

export type BrowserUpdate = { id: string; type?: string; tags?: unknown };

/** The toast's Type and tags, applied to the item it just saved. */
export async function updateFromExtension(raw: unknown): Promise<BrowserSaveReply> {
  const update = (raw && typeof raw === "object" ? raw : {}) as BrowserUpdate;
  await loadResources();
  const current = typeof update.id === "string" ? findResource(update.id) : undefined;
  if (!current) throw new Error("That item is no longer in Resources.");
  const type = RESOURCE_TYPES.find((t) => t === update.type) ?? current.type;
  const tags = Array.isArray(update.tags)
    ? cleanTags(update.tags.filter((t): t is string => typeof t === "string"))
    : current.tags;
  const saved = await saveResource({ ...current, type, tags });
  return reply(saved, false);
}
