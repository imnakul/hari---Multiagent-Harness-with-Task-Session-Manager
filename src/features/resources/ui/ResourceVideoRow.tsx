import { useState, type ReactNode } from "react";
import { CheckCircle, CircleDashed, Download, Loader } from "../../../shared/ui/icons";
import { dontFetch, saveVideo, stopFetching } from "../model/resourceFetch";
import { clock, hasVideoFile, isVideoLink, type Resource } from "../model/resourceModel";
import { useResourceSettings } from "../model/resourceSettings";
import { turnOnVideos, useVideoProgress, videoQueue } from "../model/resourceVideo";
import { SECTION_BUTTON } from "./ResourceAnalysisSection";
import { useOnline } from "./ResourceFetchButton";

/**
 * Whether the video of a saved link or post is kept (L-581), with Save, Try
 * again and Stop. The first time it offers to turn video saving on, which
 * downloads the programs for it.
 */
export function ResourceVideoRow({ resource }: { resource: Resource }): ReactNode {
  const { save, quality } = useResourceSettings().videos;
  const queue = videoQueue.use();
  const progress = useVideoProgress();
  const online = useOnline();
  const [setUpError, setSetUpError] = useState<string | null>(null);
  const video = resource.content?.video;
  if (!video && (!isVideoLink(resource) || hasVideoFile(resource))) return null;

  const state = videoQueue.statusOf(resource.id, queue);
  const settingUp = progress !== null && progress.id === null;
  const here = progress?.id === resource.id && progress.percent ? ` ${progress.percent}%` : "";
  const removed = video?.status === "done" && !hasVideoFile(resource);
  const kept = video?.status === "done" && !removed;
  const length = video?.seconds ? ` · ${clock(video.seconds)}` : "";
  const status = settingUp
    ? `Getting ready to save videos… ${progress.percent}%`
    : state === "running"
      ? `Saving the video…${here}`
      : state === "queued"
        ? online
          ? "Video waiting to be saved"
          : "Waiting for the internet"
        : kept
          ? `Video saved${length}`
          : removed
            ? "Video removed"
            : video?.status === "failed"
              ? "The video couldn’t be saved"
              : `Video not saved yet${length}`;
  const error = setUpError ?? (state ? null : video?.error);

  const turnOn = async (): Promise<void> => {
    setSetUpError(null);
    try {
      await turnOnVideos();
      saveVideo(resource.id);
    } catch (reason) {
      setSetUpError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  return (
    <>
      <div className="flex items-center gap-2">
        <span className="flex min-w-0 flex-1 items-center gap-1.5 text-[12px] text-content/55">
          {state === "running" || settingUp ? (
            <Loader aria-hidden className="size-3.5 shrink-0 text-accent motion-safe:animate-spin" />
          ) : kept ? (
            <CheckCircle aria-hidden className="size-3.5 shrink-0" strokeWidth={1.7} />
          ) : (
            <CircleDashed aria-hidden className="size-3.5 shrink-0" strokeWidth={1.7} />
          )}
          <span className="truncate tabular-nums">{status}</span>
        </span>
        {settingUp ? null : state ? (
          <button
            type="button"
            onClick={() => (state === "running" ? stopFetching() : dontFetch(resource.id))}
            className={SECTION_BUTTON}
          >
            {state === "running" ? "Stop" : "Remove from queue"}
          </button>
        ) : (
          <button
            type="button"
            disabled={!online}
            title={online ? undefined : "You’re offline"}
            onClick={() => (save ? saveVideo(resource.id) : void turnOn())}
            className={SECTION_BUTTON}
          >
            <Download aria-hidden className="size-3.5" strokeWidth={1.7} />
            {!save ? "Turn on saving videos" : kept || removed ? "Save again" : video?.status === "failed" ? "Try again" : "Save video"}
          </button>
        )}
      </div>
      {!save && !settingUp && !kept ? (
        <p className="text-[12px] text-content/50 [text-wrap:pretty]">
          Keeps videos on this computer, up to {quality}p. Hari first downloads three free programs, about 120 MB, once.
          Change it in Settings → Resources.
        </p>
      ) : null}
      {error ? (
        <p role={setUpError ? "alert" : undefined} className="text-[12px] text-amber-400/80 [text-wrap:pretty]">
          {error}
        </p>
      ) : null}
    </>
  );
}
