import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useSyncExternalStore } from "react";
import {
  loadBookmarks,
  subscribeBookmarks,
} from "../../browser/model/browserBookmarks";
import {
  loadPromptMemory,
  subscribePromptMemory,
} from "../../prompt-improve/model/promptImproveStore";
import {
  newResourceId,
  parseResourceItem,
  toItem,
  type Resource,
  type ResourceItem,
  type ResourceMedia,
} from "./resourceModel";
import {
  loadResourceSettings,
  subscribeResourceSettings,
} from "./resourceSettings";

/**
 * The Resources library in memory (fork, L-529): loaded from the folder on
 * first use, written back on every change, plus read-only items from the
 * Improve glossary and Browser bookmarks (L-529 "show them in place"). Saved
 * prompts stay on their own page (L-534): the Prompts tab is only prompts
 * saved into Resources. One store per window; other windows reload on the
 * change event.
 */

export const RESOURCES_CHANGED_EVENT = "monocode:resources-changed";
/** Items or files came from another device through online sync (L-578). */
const ARRIVED_EVENT = "monocode://resources-changed";

type Record = { item: unknown; notes: string; dir: string };

export type ResourceState = {
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
  root: string | null;
  own: Resource[];
  linked: Resource[];
};

let state: ResourceState = {
  status: "idle",
  error: null,
  root: null,
  own: [],
  linked: [],
};
const listeners = new Set<() => void>();
let loading: Promise<void> | null = null;

function emit(next: Partial<ResourceState>): void {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

export function getResourceState(): ResourceState {
  return state;
}

export function subscribeResources(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Folder-backed items first, then the linked ones. */
export function allResources(current: ResourceState = state): Resource[] {
  return [...current.own, ...current.linked];
}

function linkedResources(): Resource[] {
  const out: Resource[] = [];
  const memory = loadPromptMemory();
  for (const [key, project] of Object.entries(memory.projects)) {
    for (const line of project.glossary.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const [term = "", ...rest] = trimmed.split(/\s*[=:—–]\s*/);
      const meaning = rest.join(" = ").trim();
      out.push({
        id: `linked-term-${key}-${term}`
          .toLowerCase()
          .replace(/[^a-z0-9-]/g, "-")
          .slice(0, 64),
        type: "term",
        title: term || trimmed,
        ...(meaning ? { text: meaning } : {}),
        tags: [project.name.toLowerCase().replace(/\s+/g, "-")].filter(Boolean),
        comments: [],
        media: [],
        source: "glossary",
        createdAt: 0,
        updatedAt: 0,
        notes: "",
        dir: null,
        linked: { kind: "glossary", ref: key },
      });
    }
  }
  for (const bookmark of loadBookmarks()) {
    out.push({
      id: `linked-bookmark-${bookmark.url}`
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, "-")
        .slice(0, 64),
      type: "website",
      title: bookmark.title || bookmark.url,
      url: bookmark.url,
      tags: [],
      comments: [],
      media: [],
      source: "bookmarks",
      createdAt: 0,
      updatedAt: 0,
      notes: "",
      dir: null,
      linked: { kind: "bookmark", ref: bookmark.url },
    });
  }
  return out;
}

function refreshLinked(): void {
  emit({ linked: linkedResources() });
}

function toResource(record: Record): Resource | null {
  const item = parseResourceItem(record.item);
  return item ? { ...item, notes: record.notes ?? "", dir: record.dir } : null;
}

/** Loads (or reloads) the folder. Safe to call often: one load at a time. */
export function loadResources(force = false): Promise<void> {
  if (loading) return loading;
  if (state.status === "ready" && !force) return Promise.resolve();
  if (state.status !== "ready") emit({ status: "loading", error: null });
  loading = (async () => {
    try {
      const { root } = await invoke<{ root: string; items: string }>(
        "resources_init",
        {
          root: loadResourceSettings().root || null,
        },
      );
      const records = await invoke<Record[]>("resources_list", { root });
      const own = records
        .map(toResource)
        .filter((item): item is Resource => item !== null)
        .sort((a, b) => b.updatedAt - a.updatedAt);
      emit({
        status: "ready",
        error: null,
        root,
        own,
        linked: linkedResources(),
      });
    } catch (error) {
      emit({
        status: "error",
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      loading = null;
    }
  })();
  return loading;
}

async function rootOrLoad(): Promise<string> {
  if (!state.root || state.status !== "ready") await loadResources();
  if (!state.root)
    throw new Error(state.error ?? "The Resources folder could not be opened.");
  return state.root;
}

function announce(): void {
  if (typeof window !== "undefined")
    window.dispatchEvent(new CustomEvent(RESOURCES_CHANGED_EVENT));
}

/** A library item by id, as the store has it now. */
export function findResource(id: string): Resource | undefined {
  return state.own.find((item) => item.id === id);
}

type SaveMode = { setAnalysis?: boolean; setContent?: boolean; keepPlace?: boolean };

/** Files the owner took off an item (`id/file`), so no save brings them back. */
const removedFiles = new Set<string>();

/** `incoming`, with the files a page brought that an older copy doesn't know. */
function withFetchedFiles(incoming: Resource, stored: Resource): ResourceMedia[] {
  const known = new Set(incoming.media.map((media) => media.file));
  const { files = [], video } = stored.content ?? {};
  const fetched = new Set([...files, ...(video?.file ? [video.file] : [])]);
  return [
    ...incoming.media,
    ...stored.media.filter(
      ({ file }) =>
        fetched.has(file) && !known.has(file) && !removedFiles.has(`${stored.id}/${file}`),
    ),
  ];
}

async function write(
  resource: Resource,
  { setAnalysis = false, setContent = false, keepPlace = false }: SaveMode,
): Promise<Resource> {
  if (resource.linked) throw new Error("Edit this in its own page.");
  const root = await rootOrLoad();
  const stored = findResource(resource.id);
  const { analysis: newAnalysis, content: newContent, ...rest } = resource;
  const analysis = setAnalysis || !stored ? newAnalysis : stored.analysis;
  const content = setContent || !stored ? newContent : stored.content;
  const next: Resource = {
    ...rest,
    ...(stored && !setContent ? { media: withFetchedFiles(resource, stored) } : {}),
    ...(analysis ? { analysis } : {}),
    ...(content ? { content } : {}),
    updatedAt: keepPlace && stored ? stored.updatedAt : Date.now(),
  };
  const dir = await invoke<string>("resources_write", {
    root,
    item: toItem(next),
    notes: next.notes,
  });
  const saved = { ...next, dir };
  const placed = keepPlace && state.own.some((item) => item.id === saved.id);
  emit({
    own: placed
      ? state.own.map((item) => (item.id === saved.id ? saved : item))
      : [saved, ...state.own.filter((item) => item.id !== saved.id)],
  });
  announce();
  return saved;
}

let turn: Promise<unknown> = Promise.resolve();

/** One write after another, so each starts from what the last one stored. */
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = turn.then(work, work);
  turn = next.catch(() => undefined);
  return next;
}

/**
 * Writes an item (new or changed) and puts it first. The stored AI analysis
 * wins over the one in `resource` unless `setAnalysis` is true, and the kept
 * page unless `setContent` is, so an editor holding an older copy never wipes
 * a result written meanwhile. `keepPlace` (a background run) leaves the item
 * where it is in the list.
 */
export function saveResource(resource: Resource, mode: SaveMode = {}): Promise<Resource> {
  return inTurn(() => write(resource, mode));
}

/** Changes the item as it is when its turn comes; null when it was deleted. */
export function updateResource(
  id: string,
  change: (current: Resource) => Resource,
  mode: SaveMode = {},
): Promise<Resource | null> {
  return inTurn(async () => {
    const current = findResource(id);
    return current ? write(change(current), mode) : null;
  });
}

/** Moves an item to the library's `.trash`. */
export async function deleteResource(id: string): Promise<void> {
  const root = await rootOrLoad();
  await invoke("resources_delete", { root, id });
  emit({ own: state.own.filter((item) => item.id !== id) });
  announce();
}

/** Copies a file on disk into an item's folder. */
export async function importResourceFile(
  id: string,
  source: string,
): Promise<ResourceMedia> {
  const root = await rootOrLoad();
  return invoke<ResourceMedia>("resources_import_file", { root, id, source });
}

/** Writes base64 (or a data URL) into an item's folder. */
export async function writeResourceFile(
  id: string,
  name: string,
  data: string,
): Promise<ResourceMedia> {
  const root = await rootOrLoad();
  return invoke<ResourceMedia>("resources_write_file", {
    root,
    id,
    name,
    data,
  });
}

/** Downloads a public web picture into an item's folder. */
export async function downloadResourceImage(
  id: string,
  url: string,
  name: string,
): Promise<ResourceMedia> {
  const root = await rootOrLoad();
  return invoke<ResourceMedia>("resources_download_image", {
    root,
    id,
    url,
    name,
  });
}

/** What came with a video, from the app's `resources_video_save` (L-581). */
export type SavedVideo = {
  details: {
    title: string | null;
    author: string | null;
    published: string | null;
    seconds: number | null;
    description: string | null;
    thumbnail: string | null;
  };
  /** `data` is WebVTT. */
  subtitles: { language: string; automatic: boolean; data: string } | null;
  video: ResourceMedia | null;
  /** Why there is no video, when the rest could be had. */
  error: string | null;
};

/** Saves a link's video into an item's folder, at most `height` lines high. */
export async function saveResourceVideo(id: string, url: string, height: number): Promise<SavedVideo> {
  const root = await rootOrLoad();
  return invoke<SavedVideo>("resources_video_save", { root, id, url, height });
}

export async function removeResourceFile(
  id: string,
  file: string,
): Promise<void> {
  removedFiles.add(`${id}/${file}`);
  const root = await rootOrLoad();
  await invoke("resources_remove_file", { root, id, file });
}

/** A fresh item, not saved yet. */
export function draftResource(
  patch: Partial<ResourceItem> & Pick<ResourceItem, "type">,
): Resource {
  const now = Date.now();
  return {
    id: newResourceId(now),
    title: "Untitled",
    tags: [],
    comments: [],
    media: [],
    source: "page",
    createdAt: now,
    updatedAt: now,
    notes: "",
    dir: null,
    ...patch,
  };
}

const arrivals = new Set<() => void>();

/** Hears when files came from another device, to show a picture that was missing. */
export function subscribeArrivals(listener: () => void): () => void {
  arrivals.add(listener);
  return () => arrivals.delete(listener);
}

async function takeArrivals(): Promise<void> {
  // A load under way may have read the folder too early.
  await loading;
  await loadResources(true);
  for (const listener of arrivals) listener();
  announce();
}

let wired = false;

function wire(): void {
  if (wired || typeof window === "undefined") return;
  wired = true;
  subscribeBookmarks(refreshLinked);
  subscribePromptMemory(refreshLinked);
  Promise.resolve()
    .then(() => listen(ARRIVED_EVENT, () => void takeArrivals()))
    .catch(() => undefined);
  let lastRoot = loadResourceSettings().root;
  subscribeResourceSettings(() => {
    const root = loadResourceSettings().root;
    if (root === lastRoot) return;
    lastRoot = root;
    emit({ status: "idle", root: null, own: [] });
    void loadResources(true);
  });
}

/** The library for a view; `enabled` false loads nothing (closed pickers). */
export function useResources(enabled = true): ResourceState {
  const current = useSyncExternalStore(subscribeResources, getResourceState);
  useEffect(() => {
    if (!enabled) return;
    wire();
    void loadResources();
  }, [enabled]);
  return current;
}
