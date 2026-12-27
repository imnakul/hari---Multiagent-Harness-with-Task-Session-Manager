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
  needsFetch,
  titleFromText,
  type Resource,
  type ResourceContent,
  type ResourceMedia,
} from "./resourceModel";
import { showResourceNotice } from "./resourceNotice";
import { createItemQueue, queuePosition, type ItemOutcome, type ItemQueueState } from "./resourceQueue";
import {
  downloadResourceImage,
  findResource,
  getResourceState,
  loadResources,
  removeResourceFile,
  updateResource,
} from "./resourceStore";

/**
 * Keeps what saved links say (fork, L-580): right after a save, from a page the
 * Chrome extension had open, or for everything that is missing at the press of
 * a button. One item at a time, in the background, like AI analysis; the
 * result is `ResourceItem.content`.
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
/** Whether the batch was asked for with the button, which gets a message at the end. */
let asked = false;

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
    },
  };
}

/** Notes a failed try; what was kept before stays. */
function withFailure(current: Resource, failure: Pick<ResourceContent, "error" | "retry">, at: number): Resource {
  const { error, retry } = failure;
  const kept = current.content?.status === "done" ? current.content : null;
  return {
    ...current,
    content: kept ? { ...kept, error } : { status: "failed", at, error, ...(retry ? { retry } : {}) },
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
  if (!canFetch(resource)) return;
  // A page the owner had open is worth more than what was kept without it.
  if (open) openPages.set(resource.id, open);
  else if (!needsFetch(resource)) return;
  stopped.delete(resource.id);
  fetchQueue.enqueue([resource.id], true);
}

/** Fetches one item again, or for the first time. */
export function fetchAgain(id: string): void {
  stopped.delete(id);
  fetchQueue.enqueue([id], true);
}

/** Fetches every link whose page isn't kept yet, failed ones too. */
export function fetchMissing(resources: readonly Resource[]): void {
  const ids = resources.filter(needsFetch).map(({ id }) => id);
  for (const id of ids) stopped.delete(id);
  if (fetchQueue.enqueue(ids)) asked = true;
}

/** Takes one waiting item off the queue. */
export function dontFetch(id: string): void {
  stopped.add(id);
  fetchQueue.drop(id);
}

export function stopFetching(): void {
  const { queue, currentId } = fetchQueue.get();
  for (const id of [...queue, ...(currentId ? [currentId] : [])]) stopped.add(id);
  asked = false;
  fetchQueue.stop();
}

/** "Fetching 3 of 29"; one alone needs no count. */
export function fetchProgressLabel(state: ItemQueueState, isOnline = true): string {
  if (!state.total) return "";
  const count = state.total > 1 ? ` ${queuePosition(state)}` : "…";
  return isOnline ? `Fetching${count}` : "Waiting for the internet";
}

/** What starts by itself: recent links nobody fetched, and failures that may have passed. */
export function dueByItself(resources: readonly Resource[], now: number): string[] {
  return resources
    .filter((resource) => {
      if (!needsFetch(resource) || stopped.has(resource.id)) return false;
      if (now - resource.createdAt > AUTOMATIC_FOR_MS) return false;
      const { content } = resource;
      if (!content) return now - resource.createdAt > GRACE_MS;
      return content.retry === true && now - content.at > RETRY_MS;
    })
    .map(({ id }) => id);
}

function sayResult(finished: number, failed: number): void {
  const pages = `${finished} ${finished === 1 ? "page" : "pages"}`;
  showResourceNotice(
    failed
      ? {
          ok: false,
          message: `Fetched ${finished - failed} of ${pages}. Filter by “Not fetched yet” to see why the others couldn’t be.`,
        }
      : { ok: true, message: `Fetched ${pages}.` },
  );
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
  let draining = false;
  let stopRequested = false;

  const drain = async (): Promise<void> => {
    if (draining) return;
    draining = true;
    try {
      while (running && online()) {
        const id = fetchQueue.takeNext();
        if (!id) return;
        stopRequested = false;
        const outcome = await fetchItem(id, () => stopRequested).catch((error: unknown) => {
          console.warn("Could not keep a saved page", error);
          return "failed" as const;
        });
        // It goes on when the connection is back.
        if (outcome === "offline") {
          fetchQueue.putBack();
          return;
        }
        const { finished, failed, queue } = fetchQueue.get();
        if (!queue.length && asked && outcome !== "stopped") {
          asked = false;
          sayResult(finished + 1, failed + (outcome === "failed" ? 1 : 0));
        }
        fetchQueue.finish(id, outcome);
      }
    } finally {
      draining = false;
    }
  };

  const tick = async (): Promise<void> => {
    if (!automatic || !online() || fetchQueue.get().total) return;
    const due = (): string[] => dueByItself(getResourceState().own, Date.now());
    if (getResourceState().status !== "ready") await loadResources();
    if (!due().length) return;
    // Another window may have fetched them since this one read the folder.
    await loadResources(true);
    fetchQueue.enqueue(due());
  };

  const wake = (): void => void drain();
  const stopQueue = fetchQueue.subscribe(wake);
  const stopStop = fetchQueue.onStop(() => (stopRequested = true));
  window.addEventListener("online", wake);
  const timer = window.setInterval(() => void tick(), TICK_MS);
  wake();
  return () => {
    running = false;
    window.clearInterval(timer);
    window.removeEventListener("online", wake);
    stopQueue();
    stopStop();
  };
}
