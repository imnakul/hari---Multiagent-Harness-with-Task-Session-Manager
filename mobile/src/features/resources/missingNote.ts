import { hasVideoFile, isVideoLink, opensPage, type Resource } from "./shared/resourceModel";

/** What to say about an item whose text or video isn't on the phone; null for others. */
export function missingNote(resource: Resource): string | null {
  const { content } = resource;
  const video = content?.video;
  if (isVideoLink(resource) || video) {
    if (hasVideoFile(resource) || video?.status === "done") return null;
    return video?.error
      ? `Video not saved. ${video.error}`
      : "Video not saved yet. Your computer saves it when Save videos is on in Settings, Resources there.";
  }
  if (content?.text || !opensPage(resource)) return null;
  return content?.error
    ? `Full text not saved. ${content.error}`
    : "Full text not saved yet. Your computer fetches it while Hari is open there.";
}
