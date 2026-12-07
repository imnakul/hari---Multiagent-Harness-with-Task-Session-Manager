// Fork (Hari, L-412): the icon a project or Sakha has on the arc, chosen on
// the phone and kept per desktop. None means its first letter.
import Storage from "expo-sqlite/kv-store";
import { useSyncExternalStore } from "react";

import type { IconSvgElement } from "@hugeicons/react-native";

import type { IconName } from "@/ui/Icon";
import { ACCENTS, type AccentPreset } from "@/ui/theme";

/** Fork (Hari, L-425): an icon's colour, one of the accents, drawn in the
 *  shade for light or dark; none is the text colour. */
export type PlaceIconColor = AccentPreset;
export const PLACE_ICON_COLORS = Object.keys(ACCENTS) as PlaceIconColor[];

/**
 * `icon`: one of the app's own (kept for icons picked before L-425).
 * `huge`: any free Hugeicon, by name, with its drawing stored beside it, so
 * showing it never loads the whole catalog (see hugeCatalog.ts).
 */
export type PlaceIcon =
  | { kind: "icon"; name: IconName; color?: PlaceIconColor }
  | { kind: "huge"; name: string; svg: IconSvgElement; color?: PlaceIconColor }
  | { kind: "emoji"; text: string };
export type PlaceIcons = Record<string, PlaceIcon>;

/** A stored drawing's most parts: Hugeicons have a handful; more is not one. */
const MAX_SVG_PARTS = 64;

/** The icons the app's own set has, as stored before L-425. */
export const PLACE_ICON_NAMES = [
  "chat", "folder", "file", "sparkle", "terminal", "robot",
  "wrench", "bot", "computer", "phone", "monitor", "music",
  "leaf", "bookmark", "pin", "automation", "people", "layers",
  "note", "tasks", "notifications", "shield", "lock", "camera",
] as const satisfies readonly IconName[];

const NAMES: ReadonlySet<string> = new Set(PLACE_ICON_NAMES);
const COLORS: ReadonlySet<string> = new Set(PLACE_ICON_COLORS);

function parseColor(raw: unknown): PlaceIconColor | undefined {
  return typeof raw === "string" && COLORS.has(raw) ? (raw as PlaceIconColor) : undefined; // checked against the accents
}

/** A drawing as Hugeicons stores one: [tag, attributes] pairs of strings and numbers. */
export function parseIconSvg(raw: unknown): IconSvgElement | undefined {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_SVG_PARTS) return undefined;
  const parts: (readonly [string, Record<string, string | number>])[] = [];
  for (const part of raw as unknown[]) {
    if (!Array.isArray(part) || part.length !== 2) return undefined;
    const [tag, attributes] = part as unknown[];
    if (typeof tag !== "string" || typeof attributes !== "object" || attributes === null) return undefined;
    const clean: Record<string, string | number> = {};
    for (const [key, value] of Object.entries(attributes)) {
      if (typeof value !== "string" && typeof value !== "number") return undefined;
      clean[key] = value;
    }
    parts.push([tag, clean]);
  }
  return parts;
}

/** The same icon in another colour; an emoji has none. */
export function withColor(icon: PlaceIcon, color: PlaceIconColor | undefined): PlaceIcon {
  if (icon.kind === "emoji") return icon;
  const shade = color ? { color } : {};
  if (icon.kind === "icon") return { kind: "icon", name: icon.name, ...shade };
  return { kind: "huge", name: icon.name, svg: icon.svg, ...shade };
}
const FALLBACK_EMOJI_UNITS = 8;

/** At most one grapheme: the first, by `Intl.Segmenter` when there is one. */
export function firstGrapheme(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "";
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    for (const part of segmenter.segment(trimmed)) return part.segment;
  }
  return trimmed.slice(0, FALLBACK_EMOJI_UNITS);
}

/** What is stored, with unknown icon names and empty emoji dropped. */
export function parsePlaceIcons(raw: string | null): PlaceIcons {
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
    const icons: PlaceIcons = {};
    for (const [id, entry] of Object.entries(value)) {
      if (typeof entry !== "object" || entry === null) continue;
      const { kind, name, text, svg, color } = entry as {
        kind?: unknown;
        name?: unknown;
        text?: unknown;
        svg?: unknown;
        color?: unknown;
      };
      const shade = parseColor(color);
      if (kind === "icon" && typeof name === "string" && NAMES.has(name)) {
        // Checked against the list above.
        const icon: PlaceIcon = { kind: "icon", name: name as IconName };
        icons[id] = shade ? { ...icon, color: shade } : icon;
      } else if (kind === "huge" && typeof name === "string" && name) {
        const drawing = parseIconSvg(svg);
        if (drawing) icons[id] = shade ? { kind: "huge", name, svg: drawing, color: shade } : { kind: "huge", name, svg: drawing };
      } else if (kind === "emoji" && typeof text === "string") {
        const grapheme = firstGrapheme(text);
        if (grapheme) icons[id] = { kind: "emoji", text: grapheme };
      }
    }
    return icons;
  } catch {
    return {};
  }
}

/** The map without `ids`; the same map when none was in it. */
export function withoutIcons(icons: PlaceIcons, ids: readonly string[]): PlaceIcons {
  if (!ids.some((id) => id in icons)) return icons;
  const next = { ...icons };
  for (const id of ids) delete next[id];
  return next;
}

const keyFor = (fingerprint: string) => `hari.placeIcons.${fingerprint}`;
const cache = new Map<string, PlaceIcons>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

function read(fingerprint: string): PlaceIcons {
  let icons = cache.get(fingerprint);
  if (!icons) {
    try {
      icons = parsePlaceIcons(Storage.getItemSync(keyFor(fingerprint)));
    } catch {
      icons = {};
    }
    cache.set(fingerprint, icons);
  }
  return icons;
}

function write(fingerprint: string, next: PlaceIcons) {
  cache.set(fingerprint, next);
  listeners.forEach((listener) => listener());
  void Storage.setItem(keyFor(fingerprint), JSON.stringify(next)).catch(() => undefined);
}

/** Every icon for this desktop; changes as one is set or removed. */
export function usePlaceIcons(fingerprint: string): PlaceIcons {
  return useSyncExternalStore(subscribe, () => read(fingerprint));
}

export function setPlaceIcon(fingerprint: string, id: string, icon: PlaceIcon) {
  write(fingerprint, { ...read(fingerprint), [id]: icon });
}

/** Removes the icons of `ids` in one write, so the circle shows its letter. */
export function removePlaceIcons(fingerprint: string, ids: readonly string[]) {
  const current = read(fingerprint);
  const next = withoutIcons(current, ids);
  if (next !== current) write(fingerprint, next);
}
