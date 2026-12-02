// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { applyWallpaperEffect, applyWallpaperPath } from "./appearance";
import { prepareNewThreadBackgroundEffect } from "./newThreadBackgroundEffects";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async () => "AQID"),
  convertFileSrc: (path: string) => path,
}));
vi.mock("../../../platform/tauri/platform", () => ({
  HAS_NATIVE_GLASS: false,
  IS_MAC: false,
  IS_WINDOWS: true,
  IS_LINUX: false,
}));
vi.mock("./newThreadBackgroundEffects", () => ({
  applyPreparedNewThreadBackground: vi.fn(),
  clearPreparedNewThreadBackground: vi.fn(),
  prepareNewThreadBackgroundEffect: vi.fn(async () => new Blob(["halftone"])),
}));

const NativeURL = URL;
let nextObjectUrl = 0;
const revokedUrls: string[] = [];

beforeEach(() => {
  nextObjectUrl = 0;
  revokedUrls.length = 0;
  vi.stubGlobal("URL", class TestURL extends NativeURL {
    static createObjectURL() {
      nextObjectUrl += 1;
      return `blob:wallpaper-${nextObjectUrl}`;
    }

    static revokeObjectURL(url: string) {
      revokedUrls.push(url);
    }
  });
  document.documentElement.style.setProperty(
    "--chat-background-image",
    'url("blob:chat-background")',
  );
  vi.mocked(invoke).mockResolvedValue("AQID");
  vi.mocked(prepareNewThreadBackgroundEffect).mockResolvedValue(
    new Blob(["halftone"]),
  );
});

afterEach(async () => {
  await applyWallpaperPath("");
  document.documentElement.classList.remove("has-app-wallpaper", "theme-light");
  document.documentElement.style.removeProperty("--app-wallpaper-image");
  document.documentElement.style.removeProperty("--chat-background-image");
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("wallpaper Halftone", () => {
  it.each(["dither", "ascii", "scanlines", "gradient-blur"] as const)(
    "renders %s with the shared worker without changing chat",
    async (effect) => {
      await applyWallpaperPath("C:/Pictures/wallpaper.png", effect);

      expect(prepareNewThreadBackgroundEffect).toHaveBeenCalledWith(
        expect.stringContaining("C:/Pictures/wallpaper.png"),
        "blob:wallpaper-1",
        effect,
        false,
      );
      expect(
        document.documentElement.style.getPropertyValue("--chat-background-image"),
      ).toBe('url("blob:chat-background")');
    },
  );

  it("uses an independent wallpaper URL and the shared Halftone renderer", async () => {
    const result = await applyWallpaperPath("C:/Pictures/wallpaper.png", "halftone");

    expect(result).toEqual({ success: true });
    expect(prepareNewThreadBackgroundEffect).toHaveBeenCalledWith(
      expect.stringContaining("C:/Pictures/wallpaper.png"),
      "blob:wallpaper-1",
      "halftone",
      false,
    );
    expect(
      document.documentElement.style.getPropertyValue("--app-wallpaper-image"),
    ).toBe('url("blob:wallpaper-2")');
    expect(
      document.documentElement.style.getPropertyValue("--chat-background-image"),
    ).toBe('url("blob:chat-background")');
  });

  it("shows the original wallpaper when Halftone rendering fails", async () => {
    vi.mocked(prepareNewThreadBackgroundEffect).mockRejectedValue(
      new Error("worker failed"),
    );

    const result = await applyWallpaperPath("C:/Pictures/wallpaper.png", "halftone");

    expect(result).toEqual({ success: true, effectError: "worker failed" });
    expect(
      document.documentElement.style.getPropertyValue("--app-wallpaper-image"),
    ).toBe('url("blob:wallpaper-1")');
    expect(document.documentElement.classList.contains("has-app-wallpaper")).toBe(
      true,
    );
  });

  it("restores the source image when Halftone is turned off", async () => {
    await applyWallpaperPath("C:/Pictures/wallpaper.png", "halftone");
    await applyWallpaperEffect("none");

    expect(
      document.documentElement.style.getPropertyValue("--app-wallpaper-image"),
    ).toBe('url("blob:wallpaper-1")');
    expect(revokedUrls).toContain("blob:wallpaper-2");
  });

  it("ignores a late Halftone render after a newer wallpaper is selected", async () => {
    let finishOldRender: ((blob: Blob) => void) | undefined;
    vi.mocked(prepareNewThreadBackgroundEffect).mockImplementation(
      (sourceKey) =>
        sourceKey.includes("first.png")
          ? new Promise<Blob>((resolve) => {
              finishOldRender = resolve;
            })
          : Promise.resolve(new Blob(["halftone"])),
    );

    const oldRequest = applyWallpaperPath("C:/Pictures/first.png", "halftone");
    await vi.waitFor(() =>
      expect(prepareNewThreadBackgroundEffect).toHaveBeenCalledTimes(1),
    );
    await applyWallpaperPath("C:/Pictures/second.png", "none");
    finishOldRender?.(new Blob(["late result"]));

    expect(await oldRequest).toEqual({ success: true, stale: true });
    expect(
      document.documentElement.style.getPropertyValue("--app-wallpaper-image"),
    ).toBe('url("blob:wallpaper-2")');
  });

  it("keeps the visible wallpaper URL alive when a newer image read fails", async () => {
    await applyWallpaperPath("C:/Pictures/existing.png", "halftone");
    const visibleUrl = "blob:wallpaper-2";
    let finishNewRender: ((blob: Blob) => void) | undefined;
    vi.mocked(prepareNewThreadBackgroundEffect).mockImplementation(
      (sourceKey) =>
        sourceKey.includes("pending.png")
          ? new Promise<Blob>((resolve) => {
              finishNewRender = resolve;
            })
          : Promise.resolve(new Blob(["halftone"])),
    );
    const pendingWallpaper = applyWallpaperPath(
      "C:/Pictures/pending.png",
      "halftone",
    );
    await vi.waitFor(() => expect(finishNewRender).toBeTypeOf("function"));

    vi.mocked(invoke).mockImplementation(async (command, args) => {
      if (
        command === "read_wallpaper_base64" &&
        args?.path === "C:/Pictures/missing.png"
      ) {
        throw new Error("wallpaper read failed");
      }
      return "AQID";
    });
    const failedRead = await applyWallpaperPath(
      "C:/Pictures/missing.png",
      "halftone",
    );
    finishNewRender?.(new Blob(["late halftone"]));

    expect(failedRead.success).toBe(false);
    expect(await pendingWallpaper).toEqual({ success: true, stale: true });
    expect(
      document.documentElement.style.getPropertyValue("--app-wallpaper-image"),
    ).toBe(`url("${visibleUrl}")`);
    expect(revokedUrls).not.toContain(visibleUrl);
  });

  it("lets a newer off choice win while an older Halftone render is slow", async () => {
    await applyWallpaperPath("C:/Pictures/wallpaper.png", "none");
    let finishRender: ((blob: Blob) => void) | undefined;
    vi.mocked(prepareNewThreadBackgroundEffect).mockImplementation(
      () =>
        new Promise<Blob>((resolve) => {
          finishRender = resolve;
        }),
    );
    const slowEnable = applyWallpaperEffect("halftone");
    await vi.waitFor(() => expect(finishRender).toBeTypeOf("function"));

    const latestDisable = await applyWallpaperEffect("none");
    finishRender?.(new Blob(["late halftone"]));

    expect(latestDisable).toEqual({ success: true });
    expect(await slowEnable).toEqual({ success: true, stale: true });
    expect(
      document.documentElement.style.getPropertyValue("--app-wallpaper-image"),
    ).toBe('url("blob:wallpaper-1")');
    expect(
      document.documentElement.style.getPropertyValue("--chat-background-image"),
    ).toBe('url("blob:chat-background")');
  });
});

describe("live wallpaper (L-464)", () => {
  it("streams a video through the asset protocol instead of reading it", async () => {
    const { getWallpaperVideoSrc } = await import("./appearance");
    vi.mocked(invoke).mockResolvedValue("C:/Videos/rain.mp4");
    const result = await applyWallpaperPath("C:/Videos/rain.mp4", "halftone");

    expect(result).toEqual({ success: true });
    expect(invoke).toHaveBeenCalledWith("allow_video_stream", { path: "C:/Videos/rain.mp4" });
    expect(invoke).not.toHaveBeenCalledWith("read_wallpaper_base64", expect.anything());
    expect(prepareNewThreadBackgroundEffect).not.toHaveBeenCalled();
    expect(getWallpaperVideoSrc()).toBe("C:/Videos/rain.mp4");
    const root = document.documentElement;
    expect(root.classList.contains("has-app-wallpaper")).toBe(true);
    expect(root.classList.contains("has-wallpaper-video")).toBe(true);
    expect(root.style.getPropertyValue("--app-wallpaper-image")).toBe("");
  });

  it("drops the video when a picture or nothing replaces it", async () => {
    const { getWallpaperVideoSrc } = await import("./appearance");
    vi.mocked(invoke).mockResolvedValue("C:/Videos/rain.webm");
    await applyWallpaperPath("C:/Videos/rain.webm", "none");
    vi.mocked(invoke).mockResolvedValue("AQID");
    await applyWallpaperPath("C:/Pictures/wallpaper.png", "none");
    expect(getWallpaperVideoSrc()).toBeNull();
    expect(document.documentElement.classList.contains("has-wallpaper-video")).toBe(false);

    vi.mocked(invoke).mockResolvedValue("C:/Videos/rain.webm");
    await applyWallpaperPath("C:/Videos/rain.webm", "none");
    await applyWallpaperPath("");
    expect(getWallpaperVideoSrc()).toBeNull();
  });

  it("recognises video wallpapers by extension", async () => {
    const { isWallpaperVideo } = await import("./appearance");
    expect(isWallpaperVideo("C:/a/B.MP4")).toBe(true);
    expect(isWallpaperVideo("C:/a/b.webm")).toBe(true);
    expect(isWallpaperVideo("C:/a/b.png")).toBe(false);
    expect(isWallpaperVideo("")).toBe(false);
  });
});
