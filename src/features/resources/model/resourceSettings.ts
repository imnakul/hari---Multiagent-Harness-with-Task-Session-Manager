import { useSyncExternalStore } from "react";

/**
 * Resources settings (fork, L-529 to L-532), kept on this computer: the
 * folder, the GitHub repository, the daily push times and the capture
 * shortcut. Also the page's own choices (layout).
 */

export type ResourceLayout = "masonry" | "grid" | "list";

/** When the AI analysis runs by itself (L-534). */
export type AnalysisWhen = "manual" | "schedule" | "idle";

export type AnalysisSettings = {
  /** A harness id (`claude` is Claude Interactive). */
  harness: string;
  /** Empty: the harness's default model. */
  model: string;
  when: AnalysisWhen;
  /** "HH:MM" for `schedule`, at most three. */
  times: string[];
  /** Minutes with no chat working, for `idle`. */
  idleMinutes: number;
  /** Item types the automatic runs take; empty is every type. */
  types: string[];
  /** Analyse an item soon after it is saved. */
  autoNew: boolean;
};

export const DEFAULT_ANALYSIS_SETTINGS: AnalysisSettings = {
  harness: "claude",
  model: "",
  when: "manual",
  times: ["13:00"],
  idleMinutes: 10,
  types: [],
  autoNew: false,
};

/** The most lines a saved video has. */
export const VIDEO_QUALITIES = [480, 720, 1080] as const;
export type VideoQuality = (typeof VIDEO_QUALITIES)[number];

/** Keeping the videos of saved links (L-581); off until its programs are here. */
export type VideoSettings = { save: boolean; quality: VideoQuality };

export const DEFAULT_VIDEO_SETTINGS: VideoSettings = { save: false, quality: 720 };

export type ResourceSettings = {
  /** Empty: `~/.monocode/resources`. */
  root: string;
  /** Keep a history in git and push it to GitHub. Optional since L-578. */
  gitBackup: boolean;
  /** Commit after every change. */
  autoCommit: boolean;
  /** "HH:MM" local times to push, at most three. */
  pushTimes: string[];
  /** Copy, then this chord, saves the clipboard from any app. Ctrl+Alt+H is
   * the Share bar (L-320), so the library takes Ctrl+Alt+L. */
  captureEnabled: boolean;
  captureShortcut: string;
  layout: ResourceLayout;
  analysis: AnalysisSettings;
  videos: VideoSettings;
};

export const DEFAULT_PUSH_TIMES = ["11:00", "16:00", "21:00"] as const;
export const MAX_PUSH_TIMES = 3;
/** The Keybindings spelling (Command, Control, Option, Shift, then a key code). */
export const DEFAULT_CAPTURE_SHORTCUT = "Control+Option+KeyL";

const MODIFIER_NAMES: Record<string, string> = {
  ctrl: "Control",
  control: "Control",
  alt: "Option",
  option: "Option",
  shift: "Shift",
  cmd: "Command",
  command: "Command",
  super: "Command",
  win: "Command",
  meta: "Command",
};
const MODIFIER_ORDER = ["Command", "Control", "Option", "Shift"];

/**
 * "Ctrl+Alt+L" (the L-530 spelling) → "Control+Option+KeyL", the one the
 * Keybindings page writes. Already-canonical chords come back unchanged;
 * null when it is not a chord with a key.
 */
export function normalizeCaptureShortcut(value: string): string | null {
  const parts = value
    .split("+")
    .map((part) => part.trim())
    .filter(Boolean);
  const key = parts.pop();
  if (!key) return null;
  const modifiers = new Set<string>();
  for (const part of parts) {
    const name = MODIFIER_NAMES[part.toLowerCase()];
    if (!name) return null;
    modifiers.add(name);
  }
  if (modifiers.size === 0) return null;
  const code = /^[a-z]$/i.test(key)
    ? `Key${key.toUpperCase()}`
    : /^[0-9]$/.test(key)
      ? `Digit${key}`
      : key;
  return [...MODIFIER_ORDER.filter((name) => modifiers.has(name)), code].join(
    "+",
  );
}

export const DEFAULT_RESOURCE_SETTINGS: ResourceSettings = {
  root: "",
  gitBackup: true,
  autoCommit: true,
  pushTimes: [...DEFAULT_PUSH_TIMES],
  captureEnabled: true,
  captureShortcut: DEFAULT_CAPTURE_SHORTCUT,
  layout: "masonry",
  analysis: DEFAULT_ANALYSIS_SETTINGS,
  videos: DEFAULT_VIDEO_SETTINGS,
};

const SETTINGS_KEY = "monocode.resources.settings";
const SETTINGS_EVENT = "monocode:resources-settings";
const SYNC_KEY = "monocode.resources.sync";
const SYNC_EVENT = "monocode:resources-sync";

/** "9:5" → "09:05"; null when not a time of day. */
export function cleanTime(value: string): string | null {
  const match = /^(\d{1,2}):(\d{1,2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/** Valid, unique, sorted, at most `MAX_PUSH_TIMES`. */
export function cleanPushTimes(times: readonly unknown[]): string[] {
  const clean = times
    .filter((time): time is string => typeof time === "string")
    .map(cleanTime)
    .filter((time): time is string => time !== null);
  return [...new Set(clean)].sort().slice(0, MAX_PUSH_TIMES);
}

export function parseAnalysisSettings(raw: unknown): AnalysisSettings {
  if (typeof raw !== "object" || raw === null) return DEFAULT_ANALYSIS_SETTINGS;
  const record = raw as Record<string, unknown>;
  const idle = Number(record.idleMinutes);
  return {
    harness:
      typeof record.harness === "string" && /^[a-z][a-z0-9-]{0,31}$/.test(record.harness)
        ? record.harness
        : DEFAULT_ANALYSIS_SETTINGS.harness,
    model: typeof record.model === "string" ? record.model.trim() : "",
    when:
      record.when === "schedule" || record.when === "idle"
        ? record.when
        : "manual",
    times: Array.isArray(record.times)
      ? cleanPushTimes(record.times)
      : [...DEFAULT_ANALYSIS_SETTINGS.times],
    idleMinutes:
      Number.isFinite(idle) && idle >= 1 ? Math.min(240, Math.round(idle)) : 10,
    types: Array.isArray(record.types)
      ? record.types.filter((t): t is string => typeof t === "string")
      : [],
    autoNew: record.autoNew === true,
  };
}

function parseVideoSettings(raw: unknown): VideoSettings {
  if (typeof raw !== "object" || raw === null) return DEFAULT_VIDEO_SETTINGS;
  const record = raw as Record<string, unknown>;
  return {
    save: record.save === true,
    quality: VIDEO_QUALITIES.find((quality) => quality === record.quality) ?? DEFAULT_VIDEO_SETTINGS.quality,
  };
}

export function parseResourceSettings(raw: unknown): ResourceSettings {
  if (typeof raw !== "object" || raw === null) return DEFAULT_RESOURCE_SETTINGS;
  const record = raw as Record<string, unknown>;
  return {
    root: typeof record.root === "string" ? record.root : "",
    gitBackup: record.gitBackup !== false,
    autoCommit: record.autoCommit !== false,
    pushTimes: Array.isArray(record.pushTimes)
      ? cleanPushTimes(record.pushTimes)
      : [...DEFAULT_PUSH_TIMES],
    captureEnabled: record.captureEnabled !== false,
    captureShortcut:
      (typeof record.captureShortcut === "string" &&
        normalizeCaptureShortcut(record.captureShortcut)) ||
      DEFAULT_CAPTURE_SHORTCUT,
    layout:
      record.layout === "grid" || record.layout === "list"
        ? record.layout
        : "masonry",
    analysis: parseAnalysisSettings(record.analysis),
    videos: parseVideoSettings(record.videos),
  };
}

function readRaw(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function cached<T>(
  key: string,
  parse: (raw: unknown) => T,
  fallback: T,
): () => T {
  let memo: { raw: string | null; value: T } | null = null;
  return () => {
    const raw = readRaw(key);
    if (memo && memo.raw === raw) return memo.value;
    let value = fallback;
    try {
      value = raw == null ? fallback : parse(JSON.parse(raw));
    } catch {
      value = fallback;
    }
    memo = { raw, value };
    return value;
  };
}

function write(key: string, value: unknown, event: string): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // private mode or quota: lives until reload
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(event));
}

function subscribe(
  key: string,
  event: string,
  listener: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (storage: StorageEvent): void => {
    if (storage.key === key) listener();
  };
  window.addEventListener(event, listener);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(event, listener);
    window.removeEventListener("storage", onStorage);
  };
}

export const loadResourceSettings = cached(
  SETTINGS_KEY,
  parseResourceSettings,
  DEFAULT_RESOURCE_SETTINGS,
);

export function saveResourceSettings(next: ResourceSettings): void {
  write(SETTINGS_KEY, next, SETTINGS_EVENT);
}

export function updateResourceSettings(patch: Partial<ResourceSettings>): void {
  saveResourceSettings({ ...loadResourceSettings(), ...patch });
}

export function updateAnalysisSettings(patch: Partial<AnalysisSettings>): void {
  const current = loadResourceSettings();
  saveResourceSettings({
    ...current,
    analysis: { ...current.analysis, ...patch },
  });
}

export function updateVideoSettings(patch: Partial<VideoSettings>): void {
  const current = loadResourceSettings();
  saveResourceSettings({ ...current, videos: { ...current.videos, ...patch } });
}

export function subscribeResourceSettings(listener: () => void): () => void {
  return subscribe(SETTINGS_KEY, SETTINGS_EVENT, listener);
}

export function useResourceSettings(): ResourceSettings {
  return useSyncExternalStore(subscribeResourceSettings, loadResourceSettings);
}

/** What the last sync did, for the status button. */
export type SyncRecord = {
  lastCommitAt?: number;
  lastPushAt?: number;
  lastError?: string;
  /** The remote was found public and the owner said push anyway. */
  publicOk?: string;
  /** The last scheduled AI analysis run (L-534), for `duePushTime`. */
  lastAnalysisAt?: number;
};

export const loadSyncRecord = cached<SyncRecord>(
  SYNC_KEY,
  (raw) => (typeof raw === "object" && raw !== null ? (raw as SyncRecord) : {}),
  {},
);

export function updateSyncRecord(patch: Partial<SyncRecord>): void {
  const next: SyncRecord = { ...loadSyncRecord(), ...patch };
  for (const key of Object.keys(next) as (keyof SyncRecord)[])
    if (next[key] === undefined) delete next[key];
  write(SYNC_KEY, next, SYNC_EVENT);
}

export function subscribeSyncRecord(listener: () => void): () => void {
  return subscribe(SYNC_KEY, SYNC_EVENT, listener);
}

export function useSyncRecord(): SyncRecord {
  return useSyncExternalStore(subscribeSyncRecord, loadSyncRecord);
}

/** The time today at "HH:MM", in local time. */
function at(day: Date, time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  const date = new Date(day);
  date.setHours(hours ?? 0, minutes ?? 0, 0, 0);
  return date.getTime();
}

/**
 * The latest push time that has passed since `lastPushAt` (today or
 * yesterday), or null when no push is due. A time missed while the computer
 * slept or Hari was closed is caught up once, not once per missed slot.
 */
export function duePushTime(
  times: readonly string[],
  lastPushAt: number | undefined,
  now: number,
): number | null {
  const today = new Date(now);
  const yesterday = new Date(now - 86_400_000);
  const slots = [
    ...times.map((time) => at(yesterday, time)),
    ...times.map((time) => at(today, time)),
  ]
    .filter((slot) => slot <= now)
    .sort((a, b) => b - a);
  const latest = slots[0];
  if (latest === undefined) return null;
  return lastPushAt === undefined || lastPushAt < latest ? latest : null;
}

/** The next push time after `now`, for "Next push 16:00". */
export function nextPushTime(
  times: readonly string[],
  now: number,
): number | null {
  if (times.length === 0) return null;
  const today = new Date(now);
  const tomorrow = new Date(now + 86_400_000);
  const upcoming = [
    ...times.map((time) => at(today, time)),
    ...times.map((time) => at(tomorrow, time)),
  ]
    .filter((slot) => slot > now)
    .sort((a, b) => a - b);
  return upcoming[0] ?? null;
}
