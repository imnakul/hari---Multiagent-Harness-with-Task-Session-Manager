import { useEffect, useRef, useSyncExternalStore, type ReactElement } from "react";
import {
  getWallpaperVideoSrc,
  subscribeWallpaperVideo,
} from "../../features/settings/model/appearance";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

/**
 * Fork (L-464): the live wallpaper, a muted looping video in the wallpaper
 * layer of the app shell. It pauses while the window is hidden and holds its
 * first frame when the system asks for reduced motion.
 */
export function WallpaperVideo(): ReactElement | null {
  const src = useSyncExternalStore(subscribeWallpaperVideo, getWallpaperVideoSrc, () => null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const motion = window.matchMedia(REDUCED_MOTION);
    const sync = () => {
      if (document.hidden || motion.matches) {
        video.pause();
        return;
      }
      video.play().catch((error: unknown) => {
        // A pause or source change interrupts play(); the next sync retries.
        if (!(error instanceof DOMException && error.name === "AbortError"))
          console.warn("[wallpaper] video could not play", error);
      });
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    motion.addEventListener("change", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      motion.removeEventListener("change", sync);
    };
  }, [src]);

  if (!src) return null;
  return (
    <video
      ref={videoRef}
      key={src}
      className="app-wallpaper-video"
      src={src}
      muted
      loop
      playsInline
      preload="auto"
      aria-hidden="true"
      tabIndex={-1}
    />
  );
}
