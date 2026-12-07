/**
 * Fork (L-483): Glass by area / by screen.
 *
 * Over a custom wallpaper, glass strength can vary across the window. A small
 * strength map (the field) is built either from the app's areas (their boxes,
 * with soft edges) or from six points on the screen edge (four corners and the
 * middle of the top and bottom edges). `GlassField` in the app shell turns the
 * map into masks: a tint layer and two extra-blurred copies of the wallpaper
 * that fade in where the map is stronger. Everything here is pure or storage,
 * so it is testable without a canvas.
 */

const MIN = 0;
const MAX = 100;

export type GlassMode = "area" | "screen";
export type GlassPoint =
  | "topLeft"
  | "topMiddle"
  | "topRight"
  | "bottomLeft"
  | "bottomMiddle"
  | "bottomRight";
export type GlassPoints = Record<GlassPoint, number | null>;
export type GlassScreenPreset = "even" | "frosted-top" | "frosted-bottom" | "frosted-corners";

export const GLASS_POINTS: readonly GlassPoint[] = [
  "topLeft",
  "topMiddle",
  "topRight",
  "bottomLeft",
  "bottomMiddle",
  "bottomRight",
];

export const GLASS_POINT_LABELS: Record<GlassPoint, string> = {
  topLeft: "Top left",
  topMiddle: "Top middle",
  topRight: "Top right",
  bottomLeft: "Bottom left",
  bottomMiddle: "Bottom middle",
  bottomRight: "Bottom right",
};

/** Where each point sits, as fractions of the window (x, y). */
export const GLASS_POINT_POSITIONS: Record<GlassPoint, readonly [number, number]> = {
  topLeft: [0, 0],
  topMiddle: [0.5, 0],
  topRight: [1, 0],
  bottomLeft: [0, 1],
  bottomMiddle: [0.5, 1],
  bottomRight: [1, 1],
};

export const GLASS_POINTS_FOLLOW: GlassPoints = {
  topLeft: null,
  topMiddle: null,
  topRight: null,
  bottomLeft: null,
  bottomMiddle: null,
  bottomRight: null,
};

export const GLASS_SCREEN_PRESETS: Record<GlassScreenPreset, GlassPoints> = {
  even: GLASS_POINTS_FOLLOW,
  "frosted-top": {
    topLeft: 70,
    topMiddle: 70,
    topRight: 70,
    bottomLeft: 10,
    bottomMiddle: 10,
    bottomRight: 10,
  },
  "frosted-bottom": {
    topLeft: 10,
    topMiddle: 10,
    topRight: 10,
    bottomLeft: 70,
    bottomMiddle: 70,
    bottomRight: 70,
  },
  "frosted-corners": {
    topLeft: 70,
    topMiddle: 10,
    topRight: 70,
    bottomLeft: 70,
    bottomMiddle: 10,
    bottomRight: 70,
  },
};

const MODE_KEY = "monocode.windowGlassMode.v1";
const POINTS_KEY = "monocode.windowGlassPoints.v1";

const clampStrength = (value: number) => Math.min(MAX, Math.max(MIN, value));

function pointValue(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.round(clampStrength(value))
    : null;
}

export function normalizeGlassPoints(value: unknown): GlassPoints {
  const record =
    value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const next = { ...GLASS_POINTS_FOLLOW };
  for (const point of GLASS_POINTS) next[point] = pointValue(record[point]);
  return next;
}

export function loadGlassMode(): GlassMode {
  try {
    return localStorage.getItem(MODE_KEY) === "screen" ? "screen" : "area";
  } catch {
    return "area";
  }
}

export function saveGlassMode(mode: GlassMode) {
  try {
    if (mode === "area") localStorage.removeItem(MODE_KEY);
    else localStorage.setItem(MODE_KEY, mode);
  } catch {
    // private mode / quota
  }
  notifyGlassChange();
}

export function loadGlassPoints(): GlassPoints {
  try {
    const raw = localStorage.getItem(POINTS_KEY);
    return raw ? normalizeGlassPoints(JSON.parse(raw)) : GLASS_POINTS_FOLLOW;
  } catch {
    return GLASS_POINTS_FOLLOW;
  }
}

export function saveGlassPoints(points: GlassPoints) {
  try {
    const next = normalizeGlassPoints(points);
    if (GLASS_POINTS.every((point) => next[point] == null)) {
      localStorage.removeItem(POINTS_KEY);
    } else {
      localStorage.setItem(POINTS_KEY, JSON.stringify(next));
    }
  } catch {
    // private mode / quota
  }
  notifyGlassChange();
}

export function matchGlassScreenPreset(points: GlassPoints): GlassScreenPreset | null {
  for (const [id, preset] of Object.entries(GLASS_SCREEN_PRESETS)) {
    if (GLASS_POINTS.every((point) => preset[point] === points[point])) {
      return id as GlassScreenPreset;
    }
  }
  return null;
}

// Glass settings changed (strength, mode, areas or points): the app shell's
// field layer re-reads them.
const glassListeners = new Set<() => void>();

export function subscribeGlassChange(listener: () => void): () => void {
  glassListeners.add(listener);
  return () => glassListeners.delete(listener);
}

export function notifyGlassChange() {
  for (const listener of glassListeners) listener();
}

/** A strength map: `cols` × `rows` values, 0–100, row by row. */
export type GlassField = {
  cols: number;
  rows: number;
  values: Float32Array;
};

/** Eases a 0–1 blend so neighbouring strengths meet without a visible crease. */
function smooth(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/**
 * Six edge points blended across the window: along the top and bottom edges
 * between their three points, then from top to bottom, each step eased.
 */
export function screenField(
  points: Record<GlassPoint, number>,
  cols: number,
  rows: number,
): GlassField {
  const values = new Float32Array(cols * rows);
  const along = (left: number, middle: number, right: number, x: number) =>
    x <= 0.5
      ? left + (middle - left) * smooth(x / 0.5)
      : middle + (right - middle) * smooth((x - 0.5) / 0.5);
  for (let row = 0; row < rows; row += 1) {
    const y = rows === 1 ? 0 : row / (rows - 1);
    for (let col = 0; col < cols; col += 1) {
      const x = cols === 1 ? 0 : col / (cols - 1);
      const top = along(points.topLeft, points.topMiddle, points.topRight, x);
      const bottom = along(points.bottomLeft, points.bottomMiddle, points.bottomRight, x);
      values[row * cols + col] = top + (bottom - top) * smooth(y);
    }
  }
  return { cols, rows, values };
}

/** Within this of the window border, a box side counts as on the border. */
const EDGE = 0.01;

/** A box as fractions of the window. */
export type GlassBox = { left: number; top: number; right: number; bottom: number };

/**
 * App areas painted over a background strength, later layers on top (main,
 * then sidebar, then cards). Each box's edge fades over `feather` (a fraction
 * of the window's width), centred on the edge, so areas melt into each other.
 */
export function areaField(
  background: number,
  layers: readonly { box: GlassBox; strength: number }[],
  cols: number,
  rows: number,
  feather: number,
  aspect: number,
): GlassField {
  const values = new Float32Array(cols * rows).fill(background);
  const half = Math.max(feather / 2, 1e-6);
  for (let row = 0; row < rows; row += 1) {
    const y = rows === 1 ? 0 : row / (rows - 1);
    for (let col = 0; col < cols; col += 1) {
      const x = cols === 1 ? 0 : col / (cols - 1);
      let value = background;
      for (const { box: raw, strength } of layers) {
        // A side on the window border is not an edge: nothing to fade into.
        const box = {
          left: raw.left <= EDGE ? -Infinity : raw.left,
          top: raw.top <= EDGE ? -Infinity : raw.top,
          right: raw.right >= 1 - EDGE ? Infinity : raw.right,
          bottom: raw.bottom >= 1 - EDGE ? Infinity : raw.bottom,
        };
        // Signed distance to the box, in widths (y scaled by the window's
        // height/width), negative inside.
        const dx = Math.max(box.left - x, x - box.right);
        const dy = Math.max(box.top - y, y - box.bottom) / aspect;
        const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
        const distance = outside > 0 ? outside : Math.max(dx, dy);
        const weight = 1 - smooth((distance + half) / (2 * half));
        value += (strength - value) * weight;
      }
      values[row * cols + col] = value;
    }
  }
  return { cols, rows, values };
}

/** Blur levels: the wallpaper at the weakest, one copy midway, one at the strongest. */
export function glassLevels(field: GlassField): { low: number; mid: number; high: number } {
  let low = MAX;
  let high = MIN;
  for (const value of field.values) {
    if (value < low) low = value;
    if (value > high) high = value;
  }
  if (high < low) return { low: 0, mid: 0, high: 0 };
  return { low, mid: (low + high) / 2, high };
}

/**
 * How visible each extra-blurred copy is at every cell (0–1). Stacked over
 * the wallpaper, the midway copy fades in from the weakest to the midway
 * strength, then the strongest copy from midway to the strongest.
 */
export function glassMaskAlphas(
  field: GlassField,
  levels: { low: number; mid: number; high: number },
): { mid: Float32Array; high: Float32Array; tint: Float32Array } {
  const size = field.values.length;
  const mid = new Float32Array(size);
  const high = new Float32Array(size);
  const tint = new Float32Array(size);
  const midSpan = levels.mid - levels.low;
  const highSpan = levels.high - levels.mid;
  for (let index = 0; index < size; index += 1) {
    const value = field.values[index];
    mid[index] = midSpan > 0 ? Math.min(1, Math.max(0, (value - levels.low) / midSpan)) : 0;
    high[index] = highSpan > 0 ? Math.min(1, Math.max(0, (value - levels.mid) / highSpan)) : 0;
    // Same tint curve as Glass strength: 100 → 30%.
    tint[index] = clampStrength(value) * 0.003;
  }
  return { mid, high, tint };
}

/** Blur in px for a strength, matching Glass strength's wallpaper blur. */
export const glassBlurPx = (strength: number) => Math.round(strength * 0.36);
