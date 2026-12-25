/**
 * Learn's pictures (fork, L-570) as plain shapes, so the computer and the
 * phone draw the same thing: each only turns this list into its own SVG.
 */

/** A role from the theme, or a fixed colour where the colour itself is the lesson. */
export type Tone =
  | "content"
  | "muted"
  | "faint"
  | "stroke"
  | "soft"
  | "raised"
  | "accent"
  | "onAccent"
  | "good"
  | "bad"
  | `#${string}`;

export type Shape =
  | {
      kind: "rect";
      x: number;
      y: number;
      w: number;
      h: number;
      r?: number;
      fill?: Tone;
      line?: Tone;
      dash?: boolean;
      opacity?: number;
    }
  | { kind: "circle"; x: number; y: number; r: number; fill?: Tone; line?: Tone; dash?: boolean; opacity?: number }
  | { kind: "path"; d: string; line: Tone; width?: number; dash?: boolean }
  | {
      kind: "text";
      x: number;
      /** The baseline. */
      y: number;
      text: string;
      size: number;
      tone: Tone;
      bold?: boolean;
      anchor?: "start" | "middle" | "end";
    };

/** Move right, move down, scale, opacity. */
export type Pose = readonly [x: number, y: number, scale: number, opacity: number];

/** Shapes that move together, in an endless loop of evenly spaced poses. */
export type Mover = {
  shapes: Shape[];
  /** The point it scales from. */
  origin: readonly [x: number, y: number];
  ms: number;
  frames: Pose[];
  /** Shown instead of the loop with reduced motion. */
  still: Pose;
};

export type Scene = { width: number; height: number; shapes: Shape[]; movers: Mover[] };

/** One drawing on a card; two of them sit side by side. */
export type Panel = { label: string; good?: boolean; scene: Scene };

export type EaseName = "linear" | "in" | "out" | "inOut" | "back" | "steps";
export type Bezier = readonly [number, number, number, number];
export const REST: Pose = [0, 0, 1, 1];

const EASES: Record<Exclude<EaseName, "steps">, Bezier> = {
  linear: [0, 0, 1, 1],
  in: [0.55, 0, 1, 0.45],
  out: [0.16, 1, 0.3, 1],
  inOut: [0.65, 0, 0.35, 1],
  back: [0.34, 1.56, 0.64, 1],
};

function bezierAt(t: number, [x1, y1, x2, y2]: Bezier): number {
  if (t <= 0 || t >= 1) return Math.min(1, Math.max(0, t));
  const along = (u: number, a: number, b: number): number =>
    3 * (1 - u) ** 2 * u * a + 3 * (1 - u) * u ** 2 * b + u ** 3;
  let low = 0;
  let high = 1;
  for (let step = 0; step < 20; step += 1) {
    const middle = (low + high) / 2;
    if (along(middle, x1, x2) < t) low = middle;
    else high = middle;
  }
  return along((low + high) / 2, y1, y2);
}

/** How far along a move is, for a named or drawn curve. */
export function eased(t: number, ease: EaseName | Bezier): number {
  if (ease === "steps") return Math.floor(Math.min(1, t) * 6) / 6;
  return bezierAt(t, typeof ease === "string" ? EASES[ease] : ease);
}

/** A spring from 0 to 1 after `seconds`, with a mass of 1. */
export function springAt(seconds: number, stiffness: number, damping: number): number {
  const natural = Math.sqrt(stiffness);
  const ratio = damping / (2 * natural);
  if (ratio < 0.999) {
    const wave = natural * Math.sqrt(1 - ratio * ratio);
    return (
      1 -
      Math.exp(-ratio * natural * seconds) *
        (Math.cos(wave * seconds) + ((ratio * natural) / wave) * Math.sin(wave * seconds))
    );
  }
  if (ratio < 1.001) return 1 - Math.exp(-natural * seconds) * (1 + natural * seconds);
  const root = natural * Math.sqrt(ratio * ratio - 1);
  const slow = -ratio * natural + root;
  const fast = -ratio * natural - root;
  return 1 + (fast * Math.exp(slow * seconds) - slow * Math.exp(fast * seconds)) / (slow - fast);
}

const FRAMES = 60;

/** Samples a loop. `pose` gets the time within it, from 0 to 1. */
export function loop(
  shapes: Shape[],
  ms: number,
  pose: (t: number) => Pose,
  options: { origin?: readonly [number, number]; still?: Pose } = {},
): Mover {
  // Short moves inside a long loop need closer poses to look smooth.
  const count = Math.min(240, Math.max(FRAMES, Math.round(ms / 25)));
  return {
    shapes,
    origin: options.origin ?? [0, 0],
    ms,
    frames: Array.from({ length: count + 1 }, (_, index) => pose(index / count)),
    still: options.still ?? REST,
  };
}

/** Fades a loop out before it starts again, so nothing jumps back in view. */
export function loopFade(t: number): number {
  if (t < 0.04) return t / 0.04;
  return t > 0.93 ? Math.max(0, (1 - t) / 0.07) : 1;
}

export function label(
  text: string,
  x: number,
  y: number,
  tone: Tone = "content",
  options: { size?: number; bold?: boolean; anchor?: "start" | "middle" | "end" } = {},
): Shape {
  return { kind: "text", text, x, y, tone, size: options.size ?? 11, bold: options.bold, anchor: options.anchor };
}
