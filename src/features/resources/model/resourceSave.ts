import { invoke } from "@tauri-apps/api/core";
import { fetchRichLinkPreview } from "../../sessions/model/linkPreview";
import {
  cleanTags,
  findDuplicate,
  githubRepoOf,
  isWebLink,
  mediaKind,
  newResourceId,
  sharedLink,
  titleFromText,
  typeForFile,
  typeForText,
  typeForUrl,
  type RepoDetails,
  type Resource,
  type ResourceSource,
  type ResourceType,
} from "./resourceModel";
import { fetchSaved, type OpenPage } from "./resourceFetch";
import {
  allResources,
  downloadResourceImage,
  draftResource,
  importResourceFile,
  loadResources,
  saveResource,
  writeResourceFile,
} from "./resourceStore";

/**
 * Saving into Resources from anywhere (fork, L-530): a link (with its
 * preview and, for GitHub, the repo's details), a piece of text, files, a
 * pasted image, or whatever the clipboard holds.
 */

export type SaveOptions = {
  source: ResourceSource;
  title?: string;
  type?: ResourceType;
  /** Becomes the first comment (or a comment on the existing item). */
  note?: string;
  tags?: string[];
  /** The link's page as the browser had it open (L-580). */
  open?: OpenPage;
};

export type SaveResult = { resource: Resource; duplicate: boolean };

function comment(text: string, at = Date.now()) {
  return { id: newResourceId(at), text: text.trim(), at };
}

/**
 * Saves a link and starts keeping its page (L-580); the same link again adds
 * the note to the saved one, and fetches its page if that failed before.
 */
export async function saveLink(
  url: string,
  options: SaveOptions,
): Promise<SaveResult> {
  await loadResources();
  const existing = findDuplicate(allResources(), url);
  if (existing) {
    const next = {
      ...existing,
      tags: cleanTags([...existing.tags, ...(options.tags ?? [])]),
      comments: options.note?.trim()
        ? [...existing.comments, comment(options.note)]
        : existing.comments,
    };
    const resource = await saveResource(next);
    fetchSaved(resource, options.open);
    return { resource, duplicate: true };
  }
  const type = options.type ?? typeForUrl(url);
  let draft = draftResource({
    type,
    title: options.title?.trim() || url,
    url,
    source: options.source,
    tags: cleanTags(options.tags ?? []),
    comments: options.note?.trim() ? [comment(options.note)] : [],
  });
  // Save first so the item exists even when the page is slow or offline.
  draft = await saveResource(draft);
  const resource = await enrichLink(draft);
  fetchSaved(resource, options.open);
  return { resource, duplicate: false };
}

/** Adds the page's title, description, icon and preview image, and repo details. */
export async function enrichLink(resource: Resource): Promise<Resource> {
  if (!resource.url) return resource;
  let next = { ...resource };
  const repo = githubRepoOf(resource.url);
  const [preview, details] = await Promise.all([
    fetchRichLinkPreview(resource.url, 960).catch(() => null),
    repo
      ? invoke<RepoDetails>("resources_github_repo", { repo }).catch(() => null)
      : Promise.resolve(null),
  ]);
  if (preview) {
    if (preview.title && (next.title === next.url || !next.title.trim()))
      next.title = preview.title.trim();
    if (preview.description) next.description = preview.description.trim();
    if (preview.siteName) next.siteName = preview.siteName.trim();
    if (
      preview.faviconDataUrl?.startsWith("data:image/") &&
      preview.faviconDataUrl.length < 40_000
    )
      next.favicon = preview.faviconDataUrl;
    if (preview.imageDataUrl?.startsWith("data:image/")) {
      try {
        const media = await writeResourceFile(
          next.id,
          "preview.jpg",
          preview.imageDataUrl,
        );
        next = { ...next, media: [...next.media, media], cover: media.file };
      } catch {
        // no picture; the card shows the icon instead
      }
    }
  }
  if (details) {
    next.repo = {
      ...(details.stars !== null && details.stars !== undefined
        ? { stars: details.stars }
        : {}),
      ...(details.language ? { language: details.language } : {}),
      ...(details.description ? { description: details.description } : {}),
    };
    if (!next.description && details.description)
      next.description = details.description;
    if (repo && next.title === next.url) next.title = repo;
  }
  if (next.title === next.url && repo) next.title = repo;
  return saveResource(next);
}

/** Saves text: a link becomes a link item, anything else a text-like item. */
export async function saveText(
  text: string,
  options: SaveOptions,
): Promise<SaveResult> {
  const trimmed = text.trim();
  if (!trimmed) throw new Error("There is no text to save.");
  if (isWebLink(trimmed)) return saveLink(trimmed, options);
  const shared = options.source === "phone" ? sharedLink(trimmed) : null;
  if (shared) return saveLink(shared.url, { ...(shared.title ? { title: shared.title } : {}), ...options });
  const type = options.type ?? typeForText(trimmed);
  const short = type === "term" || type === "keyword";
  const resource = draftResource({
    type,
    title: options.title?.trim() || titleFromText(trimmed),
    ...(short && !options.title ? {} : { text: trimmed }),
    source: options.source,
    tags: cleanTags(options.tags ?? []),
    comments: options.note?.trim() ? [comment(options.note)] : [],
  });
  return { resource: await saveResource(resource), duplicate: false };
}

/** One item per file on disk, copied into the library. */
export async function saveFiles(
  paths: readonly string[],
  options: SaveOptions,
): Promise<Resource[]> {
  const saved: Resource[] = [];
  for (const path of paths) {
    const name = path.split(/[\\/]/).pop() || "file";
    let resource = draftResource({
      type: options.type ?? typeForFile(name),
      title: options.title?.trim() || name.replace(/\.[^.]+$/, ""),
      source: options.source,
      tags: cleanTags(options.tags ?? []),
      comments: options.note?.trim() ? [comment(options.note)] : [],
    });
    const media = await importResourceFile(resource.id, path);
    resource = {
      ...resource,
      media: [media],
      ...(mediaKind(media.file) !== "file" ? { cover: media.file } : {}),
    };
    saved.push(await saveResource(resource));
  }
  return saved;
}

/** A picture held in memory (a pasted screenshot), as base64 or a data URL. */
export async function saveImageData(
  data: string,
  name: string,
  options: SaveOptions,
): Promise<Resource> {
  let resource = draftResource({
    type: options.type ?? "screenshot",
    title: options.title?.trim() || name.replace(/\.[^.]+$/, ""),
    source: options.source,
    tags: cleanTags(options.tags ?? []),
    comments: options.note?.trim() ? [comment(options.note)] : [],
  });
  const media = await writeResourceFile(resource.id, name, data);
  resource = { ...resource, media: [media], cover: media.file };
  return saveResource(resource);
}

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk)
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  return btoa(binary);
}

/** Saves a `File` the webview holds (drop or paste without a disk path). */
export async function saveBlob(
  file: File,
  options: SaveOptions,
): Promise<Resource> {
  const data = toBase64(await file.arrayBuffer());
  let resource = draftResource({
    type: options.type ?? typeForFile(file.name),
    title:
      options.title?.trim() ||
      file.name.replace(/\.[^.]+$/, "") ||
      "Pasted file",
    source: options.source,
    tags: cleanTags(options.tags ?? []),
  });
  const media = await writeResourceFile(
    resource.id,
    file.name || "pasted.png",
    data,
  );
  resource = {
    ...resource,
    media: [media],
    ...(mediaKind(media.file) !== "file" ? { cover: media.file } : {}),
  };
  return saveResource(resource);
}

/**
 * Copy, then Ctrl+Alt+L (L-530): copied files first, then a copied picture,
 * then copied text or a link. Throws "The clipboard is empty" otherwise.
 */
export async function captureClipboard(
  source: ResourceSource = "hotkey",
): Promise<Resource[]> {
  const paths = await invoke<string[]>("clipboard_file_paths").catch(
    () => [] as string[],
  );
  const files = Array.isArray(paths) ? paths.filter((path) => path.trim()) : [];
  if (files.length > 0) return saveFiles(files, { source });
  const image = await invoke<ArrayBuffer>("clipboard_image").catch(() => null);
  if (image && image.byteLength > 0) {
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    return [
      await saveImageData(toBase64(image), `screenshot-${stamp}.png`, {
        source,
        type: "screenshot",
      }),
    ];
  }
  const text = await invoke<string>("clipboard_text").catch(() => "");
  if (text.trim()) return [(await saveText(text, { source })).resource];
  throw new Error("The clipboard is empty.");
}

/** Downloads a picture from the web into a new image item (Browser → Save image). */
export async function saveImageUrl(
  url: string,
  options: SaveOptions & { pageUrl?: string },
): Promise<Resource> {
  const name = (() => {
    try {
      return decodeURIComponent(
        new URL(url).pathname.split("/").pop() || "image",
      );
    } catch {
      return "image";
    }
  })();
  let resource = draftResource({
    type: options.type ?? "image",
    title: options.title?.trim() || name.replace(/\.[^.]+$/, "") || "Image",
    url: options.pageUrl ?? url,
    source: options.source,
    tags: cleanTags(options.tags ?? []),
    comments: options.note?.trim() ? [comment(options.note)] : [],
  });
  const media = await downloadResourceImage(resource.id, url, name);
  resource = { ...resource, media: [media], cover: media.file };
  return saveResource(resource);
}
