import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { Directory, File, FileMode, Paths } from "expo-file-system";
import { useEffect, useSyncExternalStore } from "react";

import { getCloudSync, readCloudFile } from "@/features/cloud/cloudSync";
import { linkSync, type LinkComputer } from "@/features/cloud/linkSync";
import { parseDownloadPiece } from "@/features/share/shareModel";

import { getResources, resourceSource } from "./resourceStore";
import { formatBytes, mediaKind, type Resource, type ResourceMedia } from "./shared/resourceModel";

/*
 * Fork (Hari, L-579): the files of saved items. The list's small pictures are
 * fetched by themselves and stay on the phone, so it looks the same offline.
 * A whole file comes when it is opened: from the computer over the phone link
 * when it is there, else from the online copy. Android clears those when it
 * needs the space.
 */

/** Files are kept online in parts of this size (`PART_BYTES` in `resource_cloud.rs`). */
export const PART_BYTES = 4 * 1024 * 1024;
/** A picture up to this size opens by itself; anything larger waits for a tap. */
export const AUTO_OPEN_BYTES = 8 * 1024 * 1024;
/** A picture without a small copy is shown from the file itself up to this size. */
const WHOLE_PREVIEW_BYTES = 1024 * 1024;
/** Room left free on the phone after a download. */
const SPACE_MARGIN_BYTES = 64 * 1024 * 1024;
const PREVIEWS_AT_ONCE = 3;

export const resourceLink = linkSync(resourceSource, "resources.sync");

const previews = () => new Directory(Paths.document, "hari-resources");
const files = () => new Directory(Paths.cache, "hari-resources");

const short = (text: string): string => bytesToHex(sha256(utf8ToBytes(text))).slice(0, 16);
/** The size is part of it, so a replaced file is a new one. */
const localName = (id: string, media: ResourceMedia): string => `${id}.${short(`${media.file}\n${media.bytes}`)}`;
const onlineId = (id: string, media: ResourceMedia): string => `resources/${id}/${media.file}\n${media.bytes}`;

const previewFile = (id: string, media: ResourceMedia) => new File(previews(), `${localName(id, media)}.img`);
/** In a folder of its own, so other apps see the file's real name. */
const wholeFile = (id: string, media: ResourceMedia) =>
  new File(files(), localName(id, media), media.file.split("/").pop() ?? "file");

/** The picture shown in lists: the chosen one, else the first. As the computer picks it. */
export function coverMedia({ cover, media }: Resource): ResourceMedia | null {
  // The computer draws these; others (SVG, AVIF) have no small copy.
  const drawn = media.filter(({ file }) => /\.(png|jpe?g|gif|webp)$/i.test(file));
  return (
    drawn.find(({ file }) => file === cover) ??
    drawn[0] ??
    media.find(({ file }) => mediaKind(file) === "image" && !/\.svg$/i.test(file)) ??
    null
  );
}

// ---- Small pictures ----

type Preview = { uri: string } | "loading" | "missing";
const shown = new Map<string, Preview>();
const waiting: { key: string; id: string; media: ResourceMedia }[] = [];
let fetching = 0;
const previewListeners = new Set<() => void>();
const onPreview = (listener: () => void): (() => void) => {
  previewListeners.add(listener);
  return () => {
    previewListeners.delete(listener);
  };
};

function setPreview(key: string, next: Preview): void {
  shown.set(key, next);
  for (const listener of previewListeners) listener();
}

async function readPreview(id: string, media: ResourceMedia): Promise<Uint8Array | null> {
  const whole = media.bytes <= WHOLE_PREVIEW_BYTES;
  const computer = resourceLink.computer();
  if (computer) {
    try {
      const ask = { id, file: media.file };
      const small = parseDownloadPiece(await computer.command<unknown>("resources.file", { ...ask, preview: true }));
      if (small.data.length) return small.data;
      if (whole) return parseDownloadPiece(await computer.command<unknown>("resources.file", { ...ask, offset: 0 })).data;
    } catch (reason) {
      // The file can still be online.
      if (!getCloudSync().on) throw reason;
    }
  }
  if (!getCloudSync().on) return null;
  const online = onlineId(id, media);
  return (await readCloudFile(`${online}\npreview`)) ?? (whole ? readCloudFile(online) : null);
}

function fetchPreviews(): void {
  while (fetching < PREVIEWS_AT_ONCE) {
    // The row that asked last is the one on screen.
    const next = waiting.pop();
    if (!next) return;
    const { key, id, media } = next;
    fetching += 1;
    readPreview(id, media)
      .then((data) => {
        if (!data?.length) return setPreview(key, "missing");
        previews().create({ idempotent: true, intermediates: true });
        const file = previewFile(id, media);
        file.write(data);
        setPreview(key, { uri: file.uri });
      })
      .catch((reason: unknown) => {
        console.warn("Resources: no preview", reason);
        setPreview(key, "missing");
      })
      .finally(() => {
        fetching -= 1;
        fetchPreviews();
      });
  }
}

/** Asks again for the pictures that weren't there, after a sync or a new connection. */
export function retryPreviews(): void {
  for (const [key, preview] of shown) if (preview === "missing") shown.delete(key);
  for (const listener of previewListeners) listener();
}

function askPreview(key: string, id: string, media: ResourceMedia): void {
  if (shown.has(key)) return;
  const file = previewFile(id, media);
  if (file.exists) return setPreview(key, { uri: file.uri });
  setPreview(key, "loading");
  waiting.push({ key, id, media });
  fetchPreviews();
}

/** The item's small picture; null when it has none, or none could be had yet. */
export function useResourcePreview(resource: Resource): { uri: string | null; loading: boolean } {
  const media = coverMedia(resource);
  const key = media ? localName(resource.id, media) : "";
  const preview = useSyncExternalStore(onPreview, () => shown.get(key));
  useEffect(() => {
    if (media && !preview) askPreview(key, resource.id, media);
  }, [key, media, preview, resource.id]);
  return { uri: typeof preview === "object" ? preview.uri : null, loading: media !== null && (!preview || preview === "loading") };
}

// ---- Whole files ----

export type FileState =
  | { status: "none" }
  | { status: "loading"; progress: number }
  | { status: "ready"; uri: string }
  | { status: "failed"; message: string };

const NONE: FileState = { status: "none" };
const states = new Map<string, FileState>();
const fileListeners = new Set<() => void>();
const onFile = (listener: () => void): (() => void) => {
  fileListeners.add(listener);
  return () => {
    fileListeners.delete(listener);
  };
};

function setFile(key: string, next: FileState): void {
  states.set(key, next);
  for (const listener of fileListeners) listener();
}

function fileState(id: string, media: ResourceMedia): FileState {
  const key = localName(id, media);
  const known = states.get(key);
  if (known) return known;
  const file = wholeFile(id, media);
  const found: FileState = file.exists ? { status: "ready", uri: file.uri } : NONE;
  states.set(key, found);
  return found;
}

export function useResourceFile(id: string, media: ResourceMedia): FileState {
  return useSyncExternalStore(onFile, () => fileState(id, media));
}

/** One stretch of a file from `offset` on; null when this place doesn't have it. */
type ReadPart = (offset: number) => Promise<Uint8Array | null>;

const fromComputer =
  (computer: LinkComputer, id: string, media: ResourceMedia): ReadPart =>
  async (offset) => {
    const piece = parseDownloadPiece(
      await computer.command<unknown>("resources.file", { id, file: media.file, offset }),
    );
    if (piece.size !== media.bytes) throw new Error("This file changed on the computer.");
    return piece.data;
  };

const fromCloud =
  (id: string, media: ResourceMedia): ReadPart =>
  (offset) => {
    const part = offset / PART_BYTES;
    return readCloudFile(part ? `${onlineId(id, media)}\n${part}` : onlineId(id, media));
  };

/**
 * Writes `media` into `target` from its parts and goes on where an earlier try
 * stopped. `step`: the place gives whole parts only, so that is where it goes on.
 */
async function fill(target: File, media: ResourceMedia, step: number, read: ReadPart, note: (done: number) => void) {
  const handle = target.open(FileMode.ReadWrite);
  try {
    let offset = Math.floor(Math.min(target.size ?? 0, Math.max(0, media.bytes - 1)) / step) * step;
    handle.offset = offset;
    note(offset);
    while (offset < media.bytes) {
      const data = await read(offset);
      if (!data) return false;
      if (!data.length || offset + data.length > media.bytes) throw new Error("This file is damaged or incomplete.");
      handle.writeBytes(data);
      offset += data.length;
      note(offset);
    }
    return true;
  } finally {
    handle.close();
  }
}

function checkSpace(needed: number): void {
  const free = Paths.availableDiskSpace;
  if (Number.isFinite(free) && free > 0 && free < needed + SPACE_MARGIN_BYTES) {
    throw new Error(`Not enough space on the phone: ${formatBytes(free)} free, this needs ${formatBytes(needed)}.`);
  }
}

async function download(id: string, media: ResourceMedia, key: string): Promise<string> {
  const whole = wholeFile(id, media);
  const part = new File(files(), `${key}.part`);
  files().create({ idempotent: true, intermediates: true });
  if (!part.exists) part.create();
  checkSpace(media.bytes - (part.size ?? 0));
  const note = (done: number) =>
    setFile(key, { status: "loading", progress: media.bytes ? done / media.bytes : 1 });
  let done = false;
  let fault: unknown = null;
  const computer = resourceLink.computer();
  if (computer) {
    try {
      done = await fill(part, media, 1, fromComputer(computer, id, media), note);
    } catch (reason) {
      fault = reason;
    }
  }
  if (!done && getCloudSync().on) {
    fault = null;
    done = await fill(part, media, PART_BYTES, fromCloud(id, media), note);
  }
  if (fault) throw fault;
  if (!done) {
    throw new Error(
      getCloudSync().on
        ? "This file isn’t online yet. Connect to your computer, or try again later."
        : "Connect to your computer to get this file.",
    );
  }
  whole.parentDirectory.create({ idempotent: true, intermediates: true });
  if (whole.exists) whole.delete();
  part.moveSync(whole);
  return whole.uri;
}

/** Gets a file once, however often it is asked for. How it goes shows in its state. */
export async function getResourceFile(id: string, media: ResourceMedia): Promise<string | null> {
  const key = localName(id, media);
  const now = fileState(id, media);
  if (now.status === "loading") return null;
  // Android may have cleared it since.
  if (now.status === "ready" && wholeFile(id, media).exists) return now.uri;
  setFile(key, { status: "loading", progress: 0 });
  try {
    const uri = await download(id, media, key);
    setFile(key, { status: "ready", uri });
    return uri;
  } catch (reason) {
    setFile(key, { status: "failed", message: reason instanceof Error ? reason.message : String(reason) });
    return null;
  }
}

/** A second copy of a file that is here, for Android to take to Downloads. */
export function copyResourceFile(id: string, media: ResourceMedia): string {
  checkSpace(media.bytes * 2);
  const folder = new Directory(Paths.cache, "hari-resources-out");
  folder.create({ idempotent: true, intermediates: true });
  const copy = new File(folder, localName(id, media));
  if (copy.exists) copy.delete();
  wholeFile(id, media).copySync(copy);
  return copy.uri;
}

/** Removes the pictures and files of items that are gone, or were replaced. */
export function tidyResourceFiles(): void {
  const { items, error } = getResources();
  if (error) return;
  const keep = new Set(items.flatMap(({ id, media }) => media.map((file) => localName(id, file))));
  try {
    for (const folder of [previews(), files()]) {
      if (!folder.exists) continue;
      for (const entry of folder.list()) {
        // `<item>.<hash>`, with an ending or without.
        const name = entry.name.split(".").slice(0, 2).join(".");
        if (keep.has(name) || states.get(name)?.status === "loading") continue;
        entry.delete();
        shown.delete(name);
        states.delete(name);
      }
    }
  } catch (reason) {
    console.warn("Resources: could not tidy up its files", reason);
  }
}
