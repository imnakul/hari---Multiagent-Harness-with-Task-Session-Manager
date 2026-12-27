import { useEffect, useState, type ReactNode } from "react";
import { Toggle } from "../../../shared/ui/Toggle";
import { LoaderCircle } from "../../../shared/ui/icons";
import { Group, Row, Segmented } from "../../settings/ui/SettingsView";
import { formatBytes } from "../model/resourceModel";
import { updateVideoSettings, useResourceSettings, VIDEO_QUALITIES } from "../model/resourceSettings";
import {
  readVideoTools,
  removeVideoTools,
  turnOnVideos,
  useVideoProgress,
  type VideoTools,
} from "../model/resourceVideo";

const BUTTON =
  "flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-content/15 px-2.5 text-[12px] text-content/80 outline-none transition-[background-color,transform] duration-150 hover:bg-content/10 hover:text-content focus-visible:ring-1 focus-visible:ring-accent active:scale-96 disabled:opacity-40";

const QUALITIES = VIDEO_QUALITIES.map((quality) => ({ value: String(quality), label: `${quality}p` }));

/** Settings → Resources → Videos (fork, L-581): keep them, how sharp, and the programs for it. */
export function ResourceVideoSettings(): ReactNode {
  const { save, quality } = useResourceSettings().videos;
  const progress = useVideoProgress();
  const settingUp = progress !== null && progress.id === null;
  const [tools, setTools] = useState<VideoTools | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    if (settingUp) return;
    void readVideoTools()
      .then(setTools)
      .catch(() => setTools(null));
  }, [settingUp, save]);

  const attempt = async (work: () => Promise<unknown>): Promise<void> => {
    setMessage(null);
    try {
      await work();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const remove = async (): Promise<void> => {
    setRemoving(true);
    await attempt(async () => setTools(await removeVideoTools()));
    setRemoving(false);
  };

  const unsupported = tools?.supported === false;
  return (
    <Group
      id="resources-videos"
      title="Videos"
      description="Keeps the video of a saved link or X post, with its description and transcript. Works for YouTube, Vimeo, X, Instagram, TikTok and many other sites. Save only what you may keep: some sites restrict downloads in their terms."
    >
      <Row
        label="Save videos"
        description={
          message ??
          (unsupported
            ? "Doesn’t work on this kind of computer."
            : settingUp
              ? `Downloading the programs… ${progress.percent}%`
              : tools && !tools.ready
                ? `First downloads yt-dlp, Deno and ffmpeg, about ${formatBytes(tools.downloadBytes)}, once.`
                : "New links right after saving; older ones with Fetch on the Resources page.")
        }
      >
        {settingUp ? (
          <LoaderCircle aria-hidden className="size-3.5 text-content/60 motion-safe:animate-spin" />
        ) : (
          <Toggle
            label="Save videos"
            on={save}
            disabled={unsupported}
            onChange={(on) => void attempt(async () => (on ? turnOnVideos() : updateVideoSettings({ save: false })))}
          />
        )}
      </Row>
      {save ? (
        <Row
          label="Quality"
          description="At most this sharp. A video over 1 GB is saved in lower quality."
        >
          <Segmented
            label="Video quality"
            value={String(quality)}
            options={QUALITIES}
            className="w-52"
            onChange={(value) =>
              updateVideoSettings({ quality: VIDEO_QUALITIES.find((known) => String(known) === value) ?? 720 })
            }
          />
        </Row>
      ) : null}
      {tools?.ready ? (
        <Row
          label="Programs"
          description={`${formatBytes(tools.bytes)} on this computer. yt-dlp updates itself, since sites change often. Removing them keeps your videos.`}
        >
          <button type="button" disabled={removing || settingUp} className={BUTTON} onClick={() => void remove()}>
            Remove
          </button>
        </Row>
      ) : null}
    </Group>
  );
}
