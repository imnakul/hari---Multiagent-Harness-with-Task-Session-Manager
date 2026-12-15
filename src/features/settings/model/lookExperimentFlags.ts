import { flagStore } from "./displayPrefs";

/**
 * Fork (L-443): look-and-feel switches, off by default, each mirrored as an
 * `fx-<key>` class on `<html>` so the styling stays in CSS. `placement` says
 * where Settings shows it (L-463): Appearance → Wallpaper, Appearance →
 * Effects, or Experimentation for those still on trial. Keys (and their
 * `monocode.fx.<key>` storage) stay as they were, so saved choices carry over. This module is a leaf so `appearance.ts` and others
 * can read the switches without an import cycle.
 */
export const LOOK_EXPERIMENTS = [
  {
    key: "wallpaperDrift",
    placement: "wallpaper",
    label: "Wallpaper drift",
    description: "The wallpaper pans and zooms very slowly.",
  },
  {
    key: "wallpaperSlideshow",
    placement: "wallpaper",
    label: "Wallpaper slideshow",
    description:
      "Shows the images in a folder in turn, cross-fading from one to the next.",
  },
  {
    key: "workingEdge",
    placement: "effects",
    label: "Working edge",
    description:
      "While the agent runs, a slow light travels round the composer's border.",
  },
  {
    key: "outlineColours",
    placement: "effects",
    label: "Coloured prompt ticks",
    description:
      "The prompt ticks on the chat's right edge take the colour of what each turn did: red failed, green changed files, accent ran commands, amber made a plan. Hovering a tick names it in the card.",
  },
  {
    key: "glassGrain",
    placement: "effects",
    label: "Grain texture",
    description: "A noise texture over the app, so flat surfaces read as a material. Set its strength below.",
  },
  {
    key: "cursorLight",
    placement: "effects",
    label: "Cursor light",
    description: "A small, focused light follows the pointer over the glass.",
  },
  {
    key: "wordBlur",
    placement: "experiment",
    label: "Words ease in",
    description: "Streamed words fade in from a slight blur instead of opacity only.",
  },
  {
    key: "centreChat",
    placement: "experiment",
    label: "Centre chat in the window",
    description:
      "With one chat open, its column centres on the whole window instead of the space beside the sidebars. When the window is too narrow it centres in its pane as before.",
  },
  {
    key: "finishMoments",
    placement: "experiment",
    label: "Finish moments",
    description:
      "A ring ripples from the composer when a turn ends, a task glows when it turns Completed, and the Go on summary shows as a card.",
  },
  {
    key: "wallpaperAccent",
    placement: "wallpaper",
    label: "Accent from wallpaper",
    description:
      "The app's accent colour comes from the wallpaper. Turn off to return to your chosen accent.",
  },
  {
    key: "spotlight",
    placement: "effects",
    label: "Spotlight while writing",
    description:
      "Clicking into the composer, or starting to type in it, dims the sidebars and plays a soft switch click (with Sounds on). They come back when you send or leave the composer.",
  },
  {
    key: "accentHover",
    placement: "effects",
    label: "Accent hover",
    description:
      "Hover and selected fills (chats, projects, the Working dock, lists and menus) take a soft tint of the accent colour instead of grey.",
  },
] as const satisfies readonly {
  key: string;
  placement: LookPlacement;
  label: string;
  description: string;
}[];

export type LookPlacement = "wallpaper" | "effects" | "experiment";

export type LookExperiment = (typeof LOOK_EXPERIMENTS)[number];

export function lookExperimentsIn(placement: LookPlacement): LookExperiment[] {
  return LOOK_EXPERIMENTS.filter((experiment) => experiment.placement === placement);
}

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

// Slideshow settings: the folder, the time between images and the order.
const SLIDESHOW_FOLDER_KEY = "monocode.fx.slideshowFolder";
/** Before L-448 the interval was whole minutes; read as a fallback. */
const SLIDESHOW_MINUTES_KEY = "monocode.fx.slideshowMinutes";
const SLIDESHOW_SECONDS_KEY = "monocode.fx.slideshowSeconds";
const SLIDESHOW_SHUFFLE_KEY = "monocode.fx.slideshowShuffle";
export const SLIDESHOW_SECONDS_DEFAULT = 600;
/** The interval choices in Settings, in seconds. */
export const SLIDESHOW_INTERVALS = [15, 30, 45, 60, 120, 300, 600, 900, 1800, 3600] as const;
export const SLIDESHOW_SETTINGS_EVENT = "monocode:slideshowsettingschange";

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // private mode / quota: the setting keeps its current value
  }
}

export function loadSlideshowFolder(): string {
  return readStorage(SLIDESHOW_FOLDER_KEY) ?? "";
}

/** Seconds between images: the nearest offered interval, so old minute values still map. */
export function loadSlideshowSeconds(): number {
  const seconds = Number(readStorage(SLIDESHOW_SECONDS_KEY));
  if (seconds > 0) return nearestSlideshowInterval(seconds);
  const minutes = Number(readStorage(SLIDESHOW_MINUTES_KEY));
  if (minutes > 0) return nearestSlideshowInterval(minutes * 60);
  return SLIDESHOW_SECONDS_DEFAULT;
}

export function nearestSlideshowInterval(seconds: number): number {
  if (!Number.isFinite(seconds)) return SLIDESHOW_SECONDS_DEFAULT;
  return SLIDESHOW_INTERVALS.reduce<number>(
    (best, option) => (Math.abs(option - seconds) < Math.abs(best - seconds) ? option : best),
    SLIDESHOW_INTERVALS[0],
  );
}

/** Random order is the default; off shows the folder in name order. */
export function loadSlideshowShuffle(): boolean {
  return readStorage(SLIDESHOW_SHUFFLE_KEY) !== "0";
}

export function saveSlideshowSettings(settings: {
  folder?: string;
  seconds?: number;
  shuffle?: boolean;
}): void {
  if (settings.folder !== undefined) writeStorage(SLIDESHOW_FOLDER_KEY, settings.folder);
  if (settings.seconds !== undefined)
    writeStorage(SLIDESHOW_SECONDS_KEY, String(nearestSlideshowInterval(settings.seconds)));
  if (settings.shuffle !== undefined) writeStorage(SLIDESHOW_SHUFFLE_KEY, settings.shuffle ? "1" : "0");
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SLIDESHOW_SETTINGS_EVENT));
}

// Grain strength, 0–100. The old fixed grain (3.5% overlay) was too faint to see.
const GRAIN_STRENGTH_KEY = "monocode.fx.grainStrength";
export const GRAIN_STRENGTH_DEFAULT = 40;
export const GRAIN_STRENGTH_EVENT = "monocode:grainstrengthchange";

export function loadGrainStrength(): number {
  const raw = readStorage(GRAIN_STRENGTH_KEY);
  const value = raw === null ? Number.NaN : Number(raw);
  return Number.isFinite(value)
    ? Math.min(100, Math.max(0, Math.round(value)))
    : GRAIN_STRENGTH_DEFAULT;
}

export function saveGrainStrength(value: number): void {
  writeStorage(GRAIN_STRENGTH_KEY, String(Math.min(100, Math.max(0, Math.round(value)))));
  if (typeof window !== "undefined") window.dispatchEvent(new Event(GRAIN_STRENGTH_EVENT));
}
