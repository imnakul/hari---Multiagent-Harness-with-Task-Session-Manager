import type { ReactNode } from "react";
import { CheckCircle } from "../../../shared/ui/icons";
import { fetchQueue } from "../model/resourceFetch";
import { canFetch, type Resource } from "../model/resourceModel";
import { ItemMark, type ItemMarkState } from "./ItemMark";

/** Whether a link's page is kept (L-580): live queue first, then item.json. */
export function useFetchMark(resource: Resource): ItemMarkState {
  const queue = fetchQueue.use();
  const kept = resource.content?.status ?? null;
  if (kept !== "done" && !canFetch(resource)) return null;
  return fetchQueue.statusOf(resource.id, queue) ?? kept;
}

const LABELS = {
  running: "Fetching its page now",
  queued: "Waiting to be fetched",
  done: "Full text saved",
  failed: "Its page couldn’t be fetched",
};

/** A small mark on a card: spinner, waiting, a tick for fetched, or failed. */
export function ResourceFetchMark({ resource }: { resource: Resource }): ReactNode {
  return <ItemMark state={useFetchMark(resource)} labels={LABELS} doneIcon={CheckCircle} />;
}
