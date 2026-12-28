import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useSyncExternalStore } from "react";
import { capText } from "./pageContent";
import {
  hasVideoFile,
  isVideoLink,
  type Resource,
  type ResourceContent,
  type ResourceMedia,
  type ResourceVideo,
} from "./resourceModel";
import { createItemQueue, type ItemOutcome } from "./resourceQueue";
import { loadResourceSettings, updateVideoSettings } from "./resourceSettings";
import {
  downloadResourceImage,
  findResource,
  loadResources,
  removeResourceFile,
  saveResourceVideo,
  updateResource,
  type SavedVideo,
} from "./resourceStore";
import { plainMarkdown, transcriptOf } from "./transcript";

/**
 * Keeps the videos of saved links and posts (fork, L-581): the file, its
 * description and a transcript. The app runs yt-dlp for it; `resourceFetch`
 * runs this queue beside the one for pages, so a long download never holds up
 * a post saved meanwhile.
 */

export const videoQueue = createItemQueue();

export function videosOn(): boolean {
  return loadResourceSettings().videos.save;
}

// ---- Progress ----

/** `id` is null while the programs download. */
export type VideoProgress = { id: string | null; percent: number };

let progress: VideoProgress | null = null;
const listeners = new Set<() => void>();

function setProgress(next: VideoProgress | null): void {
  progress = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getVideoProgress(): VideoProgress | null {
  return progress;
}

export function useVideoProgress(): VideoProgress | null {
  return useSyncExternalStore(subscribe, getVideoProgress);
}

/** Follows the app's downloads; returns what ends it. */
export function followVideoProgress(): () => void {
  const following = listen<VideoProgress>("monocode-resource-video", ({ payload }) => setProgress(payload)).catch(
    () => undefined,
  );
  return () => void following.then((stop) => stop?.());
}

// ---- Turning it on ----

export type VideoTools = { supported: boolean; ready: boolean; bytes: number; downloadBytes: number };

export function readVideoTools(): Promise<VideoTools> {
  return invoke<VideoTools>("resources_video_tools");
}

export function removeVideoTools(): Promise<VideoTools> {
  updateVideoSettings({ save: false });
  return invoke<VideoTools>("resources_video_remove_tools");
}

let turningOn: Promise<void> | null = null;

/** Downloads the programs, once, and turns video saving on. */
export function turnOnVideos(): Promise<void> {
  turningOn ??= (async () => {
    setProgress({ id: null, percent: 0 });
    try {
      await invoke<VideoTools>("resources_video_set_up");
      updateVideoSettings({ save: true });
    } catch (reason) {
      throw new Error(explainVideoFailure(reason).error);
    } finally {
      setProgress(null);
      turningOn = null;
    }
  })();
  return turningOn;
}

// ---- Failures ----

type Failure = { error: string; retry: boolean };

const FAILURES: readonly (readonly [RegExp, string, boolean])[] = [
  [/programs not downloaded|could not start yt-dlp/i, "The programs that save videos couldn’t be downloaded or started.", true],
  [/doesn't work on this kind/i, "Saving videos doesn’t work on this computer.", false],
  [/too large/i, "The video is over 1 GB, even in low quality.", false],
  [/no space left|not enough space|disk full/i, "There isn’t enough space on the disk.", true],
  [/is live|live event|premieres? in|will begin/i, "It is live or hasn’t started. Try again when it has ended.", true],
  [/not a bot/i, "The site wants a sign-in from this connection right now. Try again later.", true],
  [/confirm your age|age.restricted/i, "It has an age limit, so the site gives it only to signed-in people.", false],
  [/members.only|join this channel|\bpremium\b|\bpurchase|\brent(?:al)?\b/i, "It is only for paying members.", false],
  [/private/i, "It is private.", false],
  [/\bDRM\b/i, "It is copy-protected.", false],
  [/not available in your|geo.?restrict|your country/i, "It isn’t available in your country.", false],
  [/\blog ?in|\bsign ?in|cookies|registered users/i, "The site gives it only to signed-in people.", false],
  [/unavailable|been removed|terminated|not exist|HTTP Error (?:404|410)/i, "The video isn’t there anymore.", false],
  [/HTTP Error 4\d\d/i, "The site didn’t give Hari this video.", true],
  [/unsupported url|no video|no media/i, "Hari found no video at this link.", false],
  [/timed out|resolve|connect|network|urlopen|reset|HTTP Error 5\d\d/i, "Couldn’t reach the site.", true],
];

const NO_VIDEO = /no video could be found|no media found|there(?:'|’)s no video/i;

/** yt-dlp's message as something the owner can act on. */
export function explainVideoFailure(reason: unknown): Failure {
  const text = reason instanceof Error ? reason.message : String(reason);
  const found = FAILURES.find(([pattern]) => pattern.test(text));
  return found ? { error: found[1], retry: found[2] } : { error: "The video couldn’t be saved.", retry: true };
}

// ---- One video ----

/** Its description and transcript, as one text. */
export function videoText({ details, subtitles }: SavedVideo): { text: string; cut: boolean } {
  const transcript = subtitles ? transcriptOf(subtitles.data) : "";
  const about = details.description ? plainMarkdown(details.description).replace(/([^\n])\n(?=[^\n])/g, "$1  \n") : "";
  return capText([about, transcript && `## Transcript\n\n${transcript}`].filter(Boolean).join("\n\n"));
}

/** A title that only repeats the link or names the site. */
function unnamed({ title, url }: Resource): boolean {
  return title === url || /^(?:[-\s]*youtube|tiktok(?: - make your day)?|vimeo|instagram|loom|dailymotion|untitled)$/i.test(title.trim());
}

function withVideo(
  current: Resource,
  saved: SavedVideo,
  failure: Failure | null,
  preview: ResourceMedia | null,
  at: number,
): Resource {
  const old = current.content;
  const { details } = saved;
  const seconds = details.seconds ?? old?.video?.seconds;
  const video: ResourceVideo = {
    status: saved.video ? "done" : "failed",
    at,
    ...(saved.video ? { file: saved.video.file } : {}),
    ...(seconds ? { seconds } : {}),
    ...(failure ? { error: failure.error, ...(failure.retry ? { retry: true } : {}) } : {}),
  };
  const added = [saved.video, preview].filter((media) => media !== null);
  const names = new Set([...added.map(({ file }) => file), ...(saved.video && old?.video?.file ? [old.video.file] : [])]);
  const base: Resource = {
    ...current,
    media: [...current.media.filter(({ file }) => !names.has(file)), ...added],
    ...(preview && !current.cover ? { cover: preview.file } : {}),
  };
  // A post keeps its own words.
  if (!isVideoLink(current)) return { ...base, content: { ...(old ?? { status: "failed", at }), video } };

  const fresh = videoText(saved);
  const text = fresh.text || old?.text;
  const content: ResourceContent = {
    status: text || saved.video ? "done" : "failed",
    at,
    kind: "video",
    ...(text ? { text } : {}),
    ...(details.author ? { author: details.author } : {}),
    ...(details.published ? { published: details.published } : {}),
    ...(fresh.text ? (fresh.cut ? { partial: true } : {}) : old?.partial ? { partial: true } : {}),
    video,
  };
  const summary = details.description?.replace(/\s+/g, " ").trim().slice(0, 300);
  return {
    ...base,
    title: unnamed(current) && details.title ? details.title : current.title,
    ...(current.description || !summary ? {} : { description: summary }),
    content,
  };
}

/** Notes a try that got nothing; what was kept before stays. */
function withFailedVideo(current: Resource, { error, retry }: Failure, at: number): Resource {
  const old = current.content;
  const why = { error, ...(retry ? { retry } : {}) };
  const video: ResourceVideo = old?.video?.status === "done" ? { ...old.video, error } : { ...old?.video, status: "failed", at, ...why };
  const base: ResourceContent = old ?? { status: "failed", at, ...(isVideoLink(current) ? { kind: "video" } : {}) };
  return { ...current, content: { ...base, video } };
}

function withoutVideo(current: Resource): Resource {
  if (!current.content?.video) return current;
  const { video: _video, ...content } = current.content;
  return { ...current, content };
}

const BACKGROUND = { setContent: true, keepPlace: true } as const;

/** Saves one item's video, or why it couldn't be. */
export async function fetchVideo(id: string, isStopped: () => boolean = () => false): Promise<ItemOutcome | "offline"> {
  await loadResources();
  const resource = findResource(id);
  if (!resource?.url || resource.dir === null) return "stopped";
  // The owner added the video while this one waited.
  if (hasVideoFile(resource) && resource.content?.video?.status !== "done") return "stopped";
  const before = resource.content?.video?.file;
  const offline = (failure: Failure): boolean => failure.retry && navigator.onLine === false;
  setProgress({ id, percent: 0 });
  try {
    const saved = await saveResourceVideo(id, resource.url, loadResourceSettings().videos.quality);
    const failure = saved.video ? null : explainVideoFailure(saved.error);
    if (isStopped() || (failure && offline(failure))) {
      if (saved.video) await removeResourceFile(id, saved.video.file).catch(() => undefined);
      return isStopped() ? "stopped" : "offline";
    }
    const { thumbnail } = saved.details;
    const preview =
      thumbnail && !resource.cover && isVideoLink(resource)
        ? await downloadResourceImage(id, thumbnail, "preview").catch(() => null)
        : null;
    const stored = await updateResource(id, (current) => withVideo(current, saved, failure, preview, Date.now()), BACKGROUND);
    if (before && saved.video && before !== saved.video.file && stored)
      await removeResourceFile(id, before).catch(() => undefined);
    return failure ? "failed" : "done";
  } catch (reason) {
    if (isStopped()) return "stopped";
    const failure = explainVideoFailure(reason);
    if (offline(failure)) return "offline";
    // A post whose media turns out to be only pictures.
    if (!isVideoLink(resource) && NO_VIDEO.test(String(reason))) {
      await updateResource(id, withoutVideo, BACKGROUND);
      return "done";
    }
    console.warn("Could not save a video", reason);
    await updateResource(id, (current) => withFailedVideo(current, failure, Date.now()), BACKGROUND);
    return "failed";
  } finally {
    setProgress(null);
  }
}

/** Ends the download that is running. */
export function stopVideo(): void {
  const { currentId } = videoQueue.get();
  if (currentId) void invoke("resources_video_stop", { id: currentId }).catch(() => undefined);
}
