import type { ReactNode } from "react";
import { CheckCircle } from "../../../shared/ui/icons";
import { fetchQueue } from "../model/resourceFetch";
import { canFetch, isVideoLink, type Resource } from "../model/resourceModel";
import { videoQueue } from "../model/resourceVideo";
import { ItemMark, type ItemMarkState } from "./ItemMark";

/** Whether a link's page and video are kept (L-580, L-581): live queues first, then item.json. */
export function useFetchMark(resource: Resource): ItemMarkState {
  const pages = fetchQueue.use();
  const videos = videoQueue.use();
  const { content } = resource;
  const video = isVideoLink(resource);
  if (!content && !video && !canFetch(resource)) return null;
  const live = [fetchQueue.statusOf(resource.id, pages), videoQueue.statusOf(resource.id, videos)];
  if (live.includes("running")) return "running";
  if (live.includes("queued")) return "queued";
  if (content?.video?.status === "failed") return "failed";
  return content?.status ?? null;
}

const LABELS = {
  running: "Fetching now",
  queued: "Waiting to be fetched",
  done: "Full text saved",
  failed: "Couldn’t be fetched",
};

/** A small mark on a card: spinner, waiting, a tick for fetched, or failed. */
export function ResourceFetchMark({ resource }: { resource: Resource }): ReactNode {
  const labels = resource.content?.video?.status === "done" ? { ...LABELS, done: "Video saved" } : LABELS;
  return <ItemMark state={useFetchMark(resource)} labels={labels} doneIcon={CheckCircle} />;
}
