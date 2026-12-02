import { listDir } from "../../../platform/tauri/fs";
import { IS_WINDOWS } from "../../../platform/tauri/platform";
import {
  applyAccentColor,
  applyWallpaperPath,
  isLightScheme,
  loadAccentColor,
  loadWallpaperEffect,
  loadWallpaperPath,
  syncNativeGlass,
} from "./appearance";
import { playCue } from "./sounds";
import {
  isLookExperimentStorageKey,
  LOOK_EXPERIMENT_CHANGE_EVENT,
  LOOK_EXPERIMENTS,
  loadLookExperiment,
  GRAIN_STRENGTH_EVENT,
  loadGrainStrength,
  loadSlideshowFolder,
  loadSlideshowSeconds,
  loadSlideshowShuffle,
  type LookExperimentKey,
  SLIDESHOW_SETTINGS_EVENT,
} from "./lookExperimentFlags";
import { dominantAccent } from "./wallpaperColour";

/** A prompt longer than this dims the sidebars while it is being written. */
const SPOTLIGHT_MIN_CHARS = 160;
/** Matches `--fx-slide-fade` in index.css. */
const SLIDESHOW_FADE_MS = 1200;
const SLIDESHOW_EXTENSIONS = new Set(["png", "jpg", "jpeg", "webp", "gif", "bmp", "avif"]);

type Stop = () => void;
const running = new Map<LookExperimentKey, Stop>();

/**
 * Fork (L-443): applies the look experiments to this window and keeps them in
 * step with Settings (this window and others, through `storage`). Each switch
 * is an `fx-<key>` class on `<html>`; switches that need script (cursor light,
 * grain, spotlight, slideshow, wallpaper accent, classic blur) start and stop
 * their own listeners, so an off switch costs nothing.
 */
export function initLookExperiments(): void {
  for (const { key } of LOOK_EXPERIMENTS) sync(key);
  window.addEventListener(LOOK_EXPERIMENT_CHANGE_EVENT, (event) => {
    if (!(event instanceof CustomEvent)) return;
    const detail: unknown = event.detail;
    const key = LOOK_EXPERIMENTS.find((entry) => entry.key === detail)?.key;
    if (key) changed(key);
  });
  window.addEventListener("storage", (event) => {
    if (event.key === null) {
      for (const { key } of LOOK_EXPERIMENTS) sync(key);
      return;
    }
    const key = isLookExperimentStorageKey(event.key);
    if (key) changed(key);
  });
}

/** A switch flipped after start-up. Classic blur is read by the native glass
 *  sync, which runs on its own once the window is ready, so it is only
 *  re-run on a change, never at start-up. */
function changed(key: LookExperimentKey): void {
  sync(key);
  if (key === "classicBlur") syncNativeGlass(isLightScheme() ? "light" : "dark");
}

function sync(key: LookExperimentKey): void {
  const on = loadLookExperiment(key);
  document.documentElement.classList.toggle(`fx-${key}`, on);
  const starter = STARTERS[key];
  if (!starter) return;
  const stop = running.get(key);
  if (on && !stop) running.set(key, starter());
  else if (!on && stop) {
    running.delete(key);
    stop();
  }
}

const STARTERS: Partial<Record<LookExperimentKey, () => Stop>> = {
  cursorLight: startCursorLight,
  glassGrain: startGrain,
  spotlight: startSpotlight,
  wallpaperSlideshow: startSlideshow,
  wallpaperAccent: startWallpaperAccent,
};

function overlay(className: string): HTMLDivElement {
  const element = document.createElement("div");
  element.className = className;
  element.setAttribute("aria-hidden", "true");
  document.body.appendChild(element);
  return element;
}

function startCursorLight(): Stop {
  const light = overlay("fx-cursor-light");
  let frame = 0;
  let x = 0;
  let y = 0;
  const move = () => {
    frame = 0;
    light.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  };
  const onMove = (event: PointerEvent) => {
    x = event.clientX;
    y = event.clientY;
    light.dataset.visible = "true";
    if (!frame) frame = requestAnimationFrame(move);
  };
  const onLeave = () => {
    delete light.dataset.visible;
  };
  window.addEventListener("pointermove", onMove, { passive: true });
  document.documentElement.addEventListener("pointerleave", onLeave);
  return () => {
    if (frame) cancelAnimationFrame(frame);
    window.removeEventListener("pointermove", onMove);
    document.documentElement.removeEventListener("pointerleave", onLeave);
    light.remove();
  };
}

function startGrain(): Stop {
  const grain = overlay("fx-grain");
  const apply = () => grain.style.setProperty("--fx-grain-strength", String(loadGrainStrength() / 100));
  apply();
  window.addEventListener(GRAIN_STRENGTH_EVENT, apply);
  return () => {
    window.removeEventListener(GRAIN_STRENGTH_EVENT, apply);
    grain.remove();
  };
}

function composerText(target: EventTarget | null): HTMLTextAreaElement | null {
  if (!(target instanceof HTMLTextAreaElement)) return null;
  return target.closest("[data-composer]") ? target : null;
}

function startSpotlight(): Stop {
  const root = document.documentElement;
  const update = (target: EventTarget | null) => {
    const field = composerText(target);
    root.classList.toggle(
      "fx-spotlight-on",
      !!field && document.activeElement === field && field.value.length > SPOTLIGHT_MIN_CHARS,
    );
  };
  const onType = (event: Event) => update(event.target);
  // Sending clears the field from script, which fires no `input`; the key
  // that sent it still releases, so `keyup` catches the cleared field.
  const onBlur = () => root.classList.remove("fx-spotlight-on");
  // Fork (L-447): clicking into the composer plays Settings' toggle click,
  // like switching the spotlight on. Clicks inside an already focused field
  // (moving the caret) stay quiet.
  const onPress = (event: PointerEvent) => {
    if (event.button !== 0) return;
    const field = composerText(event.target);
    if (field && document.activeElement !== field) playCue("switch");
  };
  document.addEventListener("pointerdown", onPress, true);
  document.addEventListener("input", onType, true);
  document.addEventListener("keyup", onType, true);
  document.addEventListener("focusin", onType, true);
  document.addEventListener("focusout", onBlur, true);
  return () => {
    document.removeEventListener("pointerdown", onPress, true);
    document.removeEventListener("input", onType, true);
    document.removeEventListener("keyup", onType, true);
    document.removeEventListener("focusin", onType, true);
    document.removeEventListener("focusout", onBlur, true);
    root.classList.remove("fx-spotlight-on");
  };
}

function isSlideshowImage(name: string): boolean {
  return SLIDESHOW_EXTENSIONS.has(name.toLowerCase().split(".").pop() ?? "");
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/**
 * The next picture: in shuffle mode a random one other than the current
 * (`random` is injectable for tests), else the next in name order.
 */
export function nextSlideIndex(
  current: number,
  count: number,
  shuffle: boolean,
  random: () => number = Math.random,
): number {
  if (count <= 1) return 0;
  if (!shuffle) return (current + 1) % count;
  const pick = Math.floor(random() * (count - 1));
  // Skip over the current picture so the same one never shows twice in a row.
  return current >= 0 && pick >= current ? pick + 1 : pick;
}

/** Fork (L-448): copies the shown wallpaper into a layer under `::after` for the cross-fade. */
function holdPreviousWallpaper(): HTMLElement[] {
  const image = document.documentElement.style.getPropertyValue("--app-wallpaper-image").trim();
  if (!image) return [];
  return [...document.querySelectorAll<HTMLElement>(".app-shell")].map((shell) => {
    const layer = document.createElement("div");
    layer.className = "fx-slide-previous";
    layer.setAttribute("aria-hidden", "true");
    layer.style.backgroundImage = image;
    shell.prepend(layer);
    return layer;
  });
}

async function decoded(url: string | null): Promise<void> {
  if (!url) return;
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch {
    // A picture that fails to decode just fades in when it paints.
  }
}

function startSlideshow(): Stop {
  const root = document.documentElement;
  let stopped = false;
  let timer: number | undefined;
  let images: string[] = [];
  let index = -1;
  let leaving: HTMLElement[] = [];

  const clearLeaving = () => {
    for (const layer of leaving) layer.remove();
    leaving = [];
  };

  const showNext = async () => {
    if (stopped || images.length === 0) return;
    index = nextSlideIndex(index, images.length, loadSlideshowShuffle());
    clearLeaving();
    const held = holdPreviousWallpaper();
    leaving = held;
    root.classList.add("fx-slide-swapping");
    try {
      await applyWallpaperPath(images[index], loadWallpaperEffect());
      await decoded(wallpaperUrl());
    } catch (error) {
      console.warn("[look] slideshow image failed", images[index], error);
    }
    if (stopped) return;
    // Let the hidden ::after paint the new picture before the fade starts.
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    root.classList.remove("fx-slide-swapping");
    for (const layer of held) layer.dataset.leaving = "";
    await wait(SLIDESHOW_FADE_MS);
    if (leaving === held) clearLeaving();
  };

  const restart = async () => {
    window.clearInterval(timer);
    const folder = loadSlideshowFolder();
    if (!IS_WINDOWS || !folder) return;
    try {
      const entries = await listDir(folder);
      images = entries
        .filter((entry) => !entry.isDir && isSlideshowImage(entry.name))
        .map((entry) => entry.path)
        .sort((a, b) => a.localeCompare(b));
    } catch (error) {
      console.warn("[look] slideshow folder unreadable", error);
      images = [];
    }
    if (stopped || images.length === 0) return;
    index = -1;
    void showNext();
    timer = window.setInterval(() => void showNext(), loadSlideshowSeconds() * 1000);
  };

  const onSettings = () => void restart();
  window.addEventListener(SLIDESHOW_SETTINGS_EVENT, onSettings);
  void restart();
  return () => {
    stopped = true;
    window.clearInterval(timer);
    window.removeEventListener(SLIDESHOW_SETTINGS_EVENT, onSettings);
    root.classList.remove("fx-slide-swapping");
    clearLeaving();
    void applyWallpaperPath(loadWallpaperPath(), loadWallpaperEffect());
  };
}

/** Reads the wallpaper's URL out of `--app-wallpaper-image: url("…")`. */
function wallpaperUrl(): string | null {
  const raw = document.documentElement.style.getPropertyValue("--app-wallpaper-image").trim();
  const match = /^url\((.*)\)$/.exec(raw);
  if (!match) return null;
  try {
    const parsed: unknown = JSON.parse(match[1]);
    return typeof parsed === "string" ? parsed : null;
  } catch {
    return match[1];
  }
}

async function sampleAccent(url: string): Promise<string | null> {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 32;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(image, 0, 0, 32, 32);
  return dominantAccent(context.getImageData(0, 0, 32, 32).data);
}

function startWallpaperAccent(): Stop {
  let current: string | null = null;
  let stopped = false;
  const check = () => {
    const url = wallpaperUrl();
    if (url === current) return;
    current = url;
    if (!url) {
      applyAccentColor(loadAccentColor());
      return;
    }
    sampleAccent(url)
      .then((accent) => {
        if (stopped || current !== url) return;
        applyAccentColor(accent ?? loadAccentColor());
      })
      .catch((error: unknown) => console.warn("[look] wallpaper colour failed", error));
  };
  const observer = new MutationObserver(check);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
  check();
  return () => {
    stopped = true;
    observer.disconnect();
    applyAccentColor(loadAccentColor());
  };
}
