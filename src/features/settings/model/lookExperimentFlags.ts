import { flagStore } from "./displayPrefs";

/**
 * Fork (L-443): look-and-feel experiments. Each one is a switch in Settings →
 * Experimentation, off by default, mirrored as an `fx-<key>` class on `<html>`
 * so the styling stays in CSS. Keepers move to their proper settings later;
 * the rest are deleted. This module is a leaf so `appearance.ts` can read
 * `classicBlur` without an import cycle.
 */
export const LOOK_EXPERIMENTS = [
  {
    key: "wallpaperDrift",
    label: "Wallpaper drift",
    description: "The wallpaper pans and zooms very slowly. Needs a wallpaper.",
  },
  {
    key: "wallpaperSlideshow",
    label: "Wallpaper slideshow",
    description:
      "Shows the images in a folder in turn, with a short fade. Replaces the chosen wallpaper while on.",
  },
  {
    key: "chatMood",
    label: "Chat mood glow",
    description:
      "The chat glows softly while the agent works, green when a turn ends, red when it ends with an error.",
  },
  {
    key: "projectColour",
    label: "Project colour",
    description:
      "The chat takes its project's sidebar colour: a light wash at the top and the composer's edge.",
  },
  {
    key: "workingEdge",
    label: "Working edge",
    description:
      "While the agent runs, a slow light travels round the composer's border.",
  },
  {
    key: "outlineColours",
    label: "Coloured prompt ticks",
    description:
      "The prompt ticks on the chat's right edge turn red for a turn with an error and green for one that edited files.",
  },
  {
    key: "glassGrain",
    label: "Grain texture",
    description: "A faint noise texture over the app, so flat surfaces read as a material.",
  },
  {
    key: "cursorLight",
    label: "Cursor light",
    description: "A soft light follows the pointer over the glass.",
  },
  {
    key: "wordBlur",
    label: "Words ease in",
    description: "Streamed words fade in from a slight blur instead of opacity only.",
  },
  {
    key: "finishMoments",
    label: "Finish moments",
    description:
      "A ring ripples from the composer when a turn ends, a task glows when it turns Completed, and the Go on summary shows as a card.",
  },
  {
    key: "wallpaperAccent",
    label: "Accent from wallpaper",
    description:
      "The app's accent colour comes from the wallpaper. Turn off to return to your chosen accent.",
  },
  {
    key: "spotlight",
    label: "Spotlight while writing",
    description:
      "While you type a long prompt, the sidebars dim. They come back when you send or leave the composer.",
  },
  {
    key: "classicBlur",
    label: "Classic Windows blur",
    description:
      "Windows only. The glass uses the older blur-behind instead of the Windows 11 system backdrop, and stays blurred when the window is not focused.",
  },
] as const;

export type LookExperimentKey = (typeof LOOK_EXPERIMENTS)[number]["key"];

/** Fired on `window` whenever any look experiment flips (detail: its key). */
export const LOOK_EXPERIMENT_CHANGE_EVENT = "monocode:lookexperimentchange";

function storageKey(key: LookExperimentKey): string {
  return `monocode.fx.${key}`;
}

const stores = new Map(
  LOOK_EXPERIMENTS.map(({ key }) => [
    key,
    flagStore(storageKey(key), false, `${LOOK_EXPERIMENT_CHANGE_EVENT}:${key}`),
  ]),
);

function storeFor(key: LookExperimentKey): ReturnType<typeof flagStore> {
  const store = stores.get(key);
  // Every key in LOOK_EXPERIMENTS has a store, built just above.
  if (!store) throw new Error(`Unknown look experiment: ${key}`);
  return store;
}

export function loadLookExperiment(key: LookExperimentKey): boolean {
  return storeFor(key).load();
}

export function saveLookExperiment(key: LookExperimentKey, on: boolean): void {
  storeFor(key).save(on);
  if (typeof window !== "undefined")
    window.dispatchEvent(
      new CustomEvent<LookExperimentKey>(LOOK_EXPERIMENT_CHANGE_EVENT, { detail: key }),
    );
}

export function useLookExperiment(key: LookExperimentKey): boolean {
  return storeFor(key).useFlag();
}

export function isLookExperimentStorageKey(raw: string | null): LookExperimentKey | null {
  if (!raw) return null;
  return LOOK_EXPERIMENTS.find(({ key }) => storageKey(key) === raw)?.key ?? null;
}

// Slideshow settings: the folder and the minutes between images.
const SLIDESHOW_FOLDER_KEY = "monocode.fx.slideshowFolder";
const SLIDESHOW_MINUTES_KEY = "monocode.fx.slideshowMinutes";
export const SLIDESHOW_MINUTES_DEFAULT = 10;
export const SLIDESHOW_MINUTES_MIN = 1;
export const SLIDESHOW_MINUTES_MAX = 240;
export const SLIDESHOW_SETTINGS_EVENT = "monocode:slideshowsettingschange";

export function loadSlideshowFolder(): string {
  try {
    return localStorage.getItem(SLIDESHOW_FOLDER_KEY) ?? "";
  } catch {
    return "";
  }
}

export function loadSlideshowMinutes(): number {
  try {
    const raw = Number(localStorage.getItem(SLIDESHOW_MINUTES_KEY));
    return clampSlideshowMinutes(raw || SLIDESHOW_MINUTES_DEFAULT);
  } catch {
    return SLIDESHOW_MINUTES_DEFAULT;
  }
}

export function clampSlideshowMinutes(value: number): number {
  if (!Number.isFinite(value)) return SLIDESHOW_MINUTES_DEFAULT;
  return Math.min(SLIDESHOW_MINUTES_MAX, Math.max(SLIDESHOW_MINUTES_MIN, Math.round(value)));
}

export function saveSlideshowSettings(settings: { folder?: string; minutes?: number }): void {
  try {
    if (settings.folder !== undefined) localStorage.setItem(SLIDESHOW_FOLDER_KEY, settings.folder);
    if (settings.minutes !== undefined)
      localStorage.setItem(SLIDESHOW_MINUTES_KEY, String(clampSlideshowMinutes(settings.minutes)));
  } catch {
    // private mode / quota: the slideshow keeps its current settings
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SLIDESHOW_SETTINGS_EVENT));
}
