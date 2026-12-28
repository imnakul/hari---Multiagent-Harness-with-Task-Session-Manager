import { invoke } from "@tauri-apps/api/core";
import {
  decodePage,
  isXUrl,
  placePictures,
  readPage,
  readXPost,
  xPostDataUrl,
  xPostId,
  type PageContent,
} from "./pageContent";
import {
  canFetch,
  isVideoLink,
  needsPage,
  titleFromText,
  type Resource,
  type ResourceContent,
  type ResourceMedia,
  wantsVideo,
} from "./resourceModel";
import { showResourceNotice } from "./resourceNotice";
import { createItemQueue, queuePosition, type ItemOutcome, type ItemQueue, type ItemQueueState } from "./resourceQueue";
import {
  downloadResourceImage,
  findResource,
  getResourceState,
  loadResources,
  removeResourceFile,
  updateResource,
} from "./resourceStore";
import { fetchVideo, followVideoProgress, stopVideo, videoQueue, videosOn } from "./resourceVideo";

/**
 * Keeps what saved links say (fork, L-580): right after a save, from a page the
 * Chrome extension had open, or for everything that is missing at the press of
 * a button. In the background, like AI analysis; the result is
 * `ResourceItem.content`. Two queues work side by side, one item each: pages
 * here, and videos (L-581) in `resourceVideo`.
 */

/** A page the extension had open; it can show what the site hides from Hari. */
export type OpenPage = { html: string; url: string };

type WebPage = { url: string; contentType: string; data: string };

const TICK_MS = 60_000;
/** A new save is fetched where it was made; others wait this long first. */
const GRACE_MS = 3 * 60_000;
const RETRY_MS = 6 * 60 * 60_000;
/** Older items wait for the button, so an update doesn't open a whole library. */
const AUTOMATIC_FOR_MS = 7 * 24 * 60 * 60_000;
const MAX_PICTURES = 12;
const PICTURES_AT_ONCE = 4;

const FROM_CHROME = "Open it in Chrome and save it with Save to Hari, which reads the page you see.";

export const fetchQueue = createItemQueue();

const openPages = new Map<string, OpenPage>();
/** Taken off the queue by Stop: not started again by itself. */
const stopped = new Set<string>();
/** Batches asked for with the button, which get a message at the end. */
const asked = new Set<ItemQueue>();

function online(): boolean {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

/** A failure in words for the owner. */
class FetchError extends Error {
  constructor(
    message: string,
    readonly retry = false,
  ) {
    super(message);
  }
}

/** The app's own message for a failed page, as something to act on. */
export function explainFailure(reason: unknown): { error: string; retry: boolean } {
  if (reason instanceof FetchError) return { error: reason.message, retry: reason.retry };
  const text = reason instanceof Error ? reason.message : String(reason);
  const status = Number(/\((\d{3})\)/.exec(text)?.[1] ?? 0);
  if (status === 404 || status === 410) return { error: "The page isn’t there anymore.", retry: false };
  if (status >= 500) return { error: "The site has a problem right now.", retry: true };
  if (status) return { error: `The site didn’t give Hari this page. ${FROM_CHROME}`, retry: false };
  if (/too large/i.test(text)) return { error: "The page is too large to keep.", retry: false };
  if (/not a web page/i.test(text)) return { error: "This link opens a file, not a page.", retry: false };
  if (/private|local address|invalid/i.test(text))
    return { error: "Hari fetches only public web pages.", retry: false };
  return { error: "Couldn’t reach the site.", retry: true };
}

async function webPage(url: string): Promise<{ text: string; url: string }> {
  const page = await invoke<WebPage>("fetch_web_page", { url });
  return { text: decodePage(page.data, page.contentType), url: page.url };
}

async function readFromWeb(url: string): Promise<PageContent> {
  if (xPostId(url)) {
    const post = await webPage(xPostDataUrl(url)).catch((reason: unknown) => {
      const { error, retry } = explainFailure(reason);
      if (retry) throw new FetchError(error, true);
      throw new FetchError(`X doesn’t give out this post: it is private, deleted or for signed-in people. ${FROM_CHROME}`);
    });
    const content = await readXPost(post.text, url);
    if (content) return content;
  } else if (!isXUrl(url)) {
    const page = await webPage(url);
    const content = await readPage(page.text, page.url);
    if (content) return content;
  }
  throw new FetchError(`Hari found no text to read on the page. ${FROM_CHROME}`);
}

async function read(id: string, url: string): Promise<PageContent> {
  const open = openPages.get(id);
  openPages.delete(id);
  if (open) {
    const content = await readPage(open.html, url, open.url).catch(() => null);
    if (content) return content;
  }
  return readFromWeb(url);
}

/** Downloads the page's pictures into the item, a few at once. */
async function downloadPictures(id: string, urls: readonly string[]): Promise<Map<string, ResourceMedia>> {
  const saved = new Map<string, ResourceMedia>();
  const waiting = urls.slice(0, MAX_PICTURES).map((url, index) => ({ url, name: `page-${index + 1}` }));
  const worker = async (): Promise<void> => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      const media = await downloadResourceImage(id, next.url, next.name).catch(() => null);
      if (media) saved.set(next.url, media);
    }
  };
  await Promise.all(Array.from({ length: PICTURES_AT_ONCE }, worker));
  return new Map(urls.flatMap((url) => (saved.has(url) ? [[url, saved.get(url)!] as const] : [])));
}

function titleOf(current: Resource, page: PageContent): string {
  const unnamed = current.title === current.url || /^(?:x|twitter|x\.com)$/i.test(current.title.trim());
  if (!unnamed) return current.title;
  if (page.kind !== "post") return page.title ?? current.title;
  const words = titleFromText(page.text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1"));
  return page.author ? `${page.author}: ${words}` : words;
}

/** The item with the page in it; pictures of an earlier fetch give way to new ones. */
function withPage(current: Resource, page: PageContent, pictures: ReadonlyMap<string, ResourceMedia>, at: number): Resource {
  const added = [...pictures.values()];
  const old = new Set(added.length ? current.content?.files : []);
  const media = [...current.media.filter(({ file }) => !old.has(file)), ...added];
  const cover = current.cover && !old.has(current.cover) ? current.cover : added[0]?.file;
  const files = added.length ? added.map(({ file }) => file) : current.content?.files;
  const { cover: _cover, ...rest } = current;
  const video = current.content?.video ?? (page.video === "yes" ? { status: "waiting" as const, at } : undefined);
  const names = new Map([...pictures].map(([url, { file }]) => [url, file]));
  return {
    ...rest,
    title: titleOf(current, page),
    ...(current.description || !page.description ? {} : { description: page.description }),
    ...(current.siteName || !page.site ? {} : { siteName: page.site }),
    media,
    ...(cover ? { cover } : {}),
    content: {
      status: "done",
      at,
      kind: page.kind,
      text: placePictures(page.text, names),
      ...(page.author ? { author: page.author } : {}),
      ...(page.published ? { published: page.published } : {}),
      ...(files?.length ? { files } : {}),
      ...(page.partial ? { partial: true } : {}),
      ...(video ? { video } : {}),
    },
  };
}

/** Notes a failed try; what was kept before stays. */
function withFailure(current: Resource, failure: Pick<ResourceContent, "error" | "retry">, at: number): Resource {
  const { error, retry } = failure;
  const kept = current.content?.status === "done" ? current.content : null;
  return {
    ...current,
    content: kept
      ? { ...kept, error }
      : {
          status: "failed",
          at,
          error,
          ...(retry ? { retry } : {}),
          ...(current.content?.video ? { video: current.content.video } : {}),
        },
  };
}

const BACKGROUND = { setContent: true, keepPlace: true } as const;

/** Fetches one item's page and stores it, or why it couldn't be. */
export async function fetchItem(
  id: string,
  isStopped: () => boolean = () => false,
): Promise<ItemOutcome | "offline"> {
  await loadResources();
  const resource = findResource(id);
  if (!resource?.url || !canFetch(resource)) return "stopped";
  const { url } = resource;
  try {
    const page = await read(id, url);
    if (isStopped()) return "stopped";
    if (page.partial && resource.content?.status === "done" && !resource.content.partial)
      throw new FetchError("Only a part of it can be fetched now, so the full one was kept.");
    const pictures = await downloadPictures(id, page.pictures);
    const before = resource.content?.files ?? [];
    const saved = await updateResource(id, (current) => withPage(current, page, pictures, Date.now()), BACKGROUND);
    const inUse = new Set(saved?.media.map(({ file }) => file));
    for (const file of before)
      if (saved && !inUse.has(file)) await removeResourceFile(id, file).catch(() => undefined);
    if (saved && videosOn() && (wantsVideo(saved) || (page.video && !saved.content?.video)))
      videoQueue.enqueue([id]);
    return "done";
  } catch (reason) {
    if (isStopped()) return "stopped";
    const failure = explainFailure(reason);
    if (failure.retry && !online()) return "offline";
    await updateResource(id, (current) => withFailure(current, failure, Date.now()), BACKGROUND);
    return "failed";
  }
}

/** Fetches a link that was just saved, ahead of anything else waiting. */
export function fetchSaved(resource: Resource, open?: OpenPage): void {
  if (isVideoLink(resource)) {
    if (videosOn() && wantsVideo(resource)) saveVideo(resource.id);
    return;
  }
  if (!canFetch(resource)) return;
  // A page the owner had open is worth more than what was kept without it.
  if (open) openPages.set(resource.id, open);
  else if (!needsPage(resource)) return;
  fetchAgain(resource.id);
}

/** Fetches one item's page again, or for the first time. */
export function fetchAgain(id: string): void {
  stopped.delete(id);
  fetchQueue.enqueue([id], true);
}

/** Saves one item's video again, or for the first time. */
export function saveVideo(id: string): void {
  stopped.delete(id);
  videoQueue.enqueue([id], true);
}

const wantsVideoNow = (resource: Resource): boolean => videosOn() && wantsVideo(resource);

/** Whether an item's page or video is still on its way, or not tried yet. */
export function awaitsContent(resource: Resource): boolean {
  const { id, content } = resource;
  if (fetchQueue.statusOf(id) || videoQueue.statusOf(id)) return true;
  return (needsPage(resource) && !content) || (wantsVideoNow(resource) && content?.video?.status !== "failed");
}

/** What the button fetches; videos only once saving them is on. */
export function countMissing(resources: readonly Resource[]): number {
  return resources.filter((resource) => needsPage(resource) || wantsVideoNow(resource)).length;
}

/** Fetches every page and video that isn't kept yet, failed ones too. */
export function fetchMissing(resources: readonly Resource[]): void {
  for (const [queue, wanted] of [
    [fetchQueue, needsPage],
    [videoQueue, wantsVideoNow],
  ] as const) {
    const ids = resources.filter(wanted).map(({ id }) => id);
    for (const id of ids) stopped.delete(id);
    if (queue.enqueue(ids)) asked.add(queue);
  }
}

/** Takes one waiting item off the queues. */
export function dontFetch(id: string): void {
  stopped.add(id);
  fetchQueue.drop(id);
  videoQueue.drop(id);
}

export function stopFetching(): void {
  asked.clear();
  for (const queue of [fetchQueue, videoQueue]) {
    const { queue: waiting, currentId } = queue.get();
    for (const id of [...waiting, ...(currentId ? [currentId] : [])]) stopped.add(id);
    queue.stop();
  }
}

/** "Fetching 3 of 29"; one alone needs no count. */
export function fetchProgressLabel(state: ItemQueueState, isOnline = true): string {
  if (!state.total) return "";
  const count = state.total > 1 ? ` ${queuePosition(state)}` : "…";
  return isOnline ? `Fetching${count}` : "Waiting for the internet";
}

/** The same with videos beside it: "Fetching 3 of 29 · video 1 of 4, 42%". */
export function fetchBothLabel(
  pages: ItemQueueState,
  videos: ItemQueueState,
  percent: number | undefined,
  isOnline: boolean,
): string {
  if (!videos.total || !isOnline) return fetchProgressLabel(pages.total ? pages : videos, isOnline);
  const video = [videos.total > 1 ? queuePosition(videos) : "", percent ? `${percent}%` : ""].filter(Boolean).join(", ");
  if (pages.total) return `${fetchProgressLabel(pages)} · video ${video}`.trimEnd();
  return `Saving video ${video}`.trimEnd() + (video ? "" : "…");
}

/** Recent items that start by themselves: nobody fetched them, or the failure may have passed. */
function due(
  resources: readonly Resource[],
  now: number,
  wanted: (resource: Resource) => boolean,
  last: (resource: Resource) => Pick<ResourceContent, "at" | "retry"> | undefined,
): string[] {
  return resources
    .filter((resource) => {
      if (stopped.has(resource.id) || now - resource.createdAt > AUTOMATIC_FOR_MS || !wanted(resource)) return false;
      const tried = last(resource);
      if (!tried) return now - resource.createdAt > GRACE_MS;
      return tried.retry === true && now - tried.at > RETRY_MS;
    })
    .map(({ id }) => id);
}

/** Pages that start by themselves. */
export function dueByItself(resources: readonly Resource[], now: number): string[] {
  return due(resources, now, needsPage, ({ content }) => content);
}

/** Videos that start by themselves. */
export function videosDueByItself(resources: readonly Resource[], now: number): string[] {
  return due(resources, now, wantsVideoNow, ({ content }) =>
    content?.video?.status === "waiting" ? undefined : content?.video,
  );
}

function sayResult(verb: string, noun: string, finished: number, failed: number): void {
  const count = `${finished} ${noun}${finished === 1 ? "" : "s"}`;
  showResourceNotice(
    failed
      ? {
          ok: false,
          message: `${verb} ${finished - failed} of ${count}. Filter by “Not fetched yet” to see why the others couldn’t be.`,
        }
      : { ok: true, message: `${verb} ${count}.` },
  );
}

type Lane = {
  queue: ItemQueue;
  work: (id: string, isStopped: () => boolean) => Promise<ItemOutcome | "offline">;
  due: (resources: readonly Resource[], now: number) => string[];
  verb: string;
  noun: string;
  /** Ends the work outside this window, too. */
  onStop?: () => void;
};

const LANES: readonly Lane[] = [
  { queue: fetchQueue, work: fetchItem, due: dueByItself, verb: "Fetched", noun: "page" },
  { queue: videoQueue, work: fetchVideo, due: videosDueByItself, verb: "Saved", noun: "video", onStop: stopVideo },
];

/** Works one queue, an item at a time; returns what ends it. */
function runLane({ queue, work, verb, noun, onStop }: Lane): () => void {
  let draining = false;
  let stopRequested = false;

  const drain = async (): Promise<void> => {
    if (draining) return;
    draining = true;
    try {
      while (running && online()) {
        const id = queue.takeNext();
        if (!id) return;
        stopRequested = false;
        const outcome = await work(id, () => stopRequested).catch((error: unknown) => {
          console.warn("Could not keep a saved link", error);
          return "failed" as const;
        });
        // It goes on when the connection is back.
        if (outcome === "offline") {
          queue.putBack();
          return;
        }
        const state = queue.get();
        if (!state.queue.length && outcome !== "stopped" && asked.delete(queue))
          sayResult(verb, noun, state.finished + 1, state.failed + (outcome === "failed" ? 1 : 0));
        queue.finish(id, outcome);
      }
    } finally {
      draining = false;
    }
  };

  const wake = (): void => void drain();
  const stopQueue = queue.subscribe(wake);
  const stopStop = queue.onStop(() => {
    stopRequested = true;
    onStop?.();
  });
  window.addEventListener("online", wake);
  wake();
  return () => {
    window.removeEventListener("online", wake);
    stopQueue();
    stopStop();
  };
}

let running = false;

/**
 * Works the queue while a workspace window is open; `automatic` (one window)
 * also looks for recent links nobody fetched: saved offline, on the phone or
 * just before Hari closed.
 */
export function startResourceFetch(automatic: boolean): () => void {
  if (running || typeof window === "undefined") return () => {};
  running = true;
  const lanes = LANES.map(runLane);
  const stopProgress = followVideoProgress();

  const tick = async (): Promise<void> => {
    const idle = LANES.filter(({ queue }) => !queue.get().total);
    if (!automatic || !online() || !idle.length) return;
    if (getResourceState().status !== "ready") await loadResources();
    const dueIn = (lane: Lane): string[] => lane.due(getResourceState().own, Date.now());
    if (!idle.some((lane) => dueIn(lane).length)) return;
    // Another window may have fetched them since this one read the folder.
    await loadResources(true);
    for (const lane of idle) lane.queue.enqueue(dueIn(lane));
  };
  const timer = window.setInterval(() => void tick(), TICK_MS);
  return () => {
    running = false;
    window.clearInterval(timer);
    for (const stop of lanes) stop();
    stopProgress();
  };
}
