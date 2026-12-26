import {
  eased,
  label,
  loop,
  loopFade,
  type Bezier,
  type EaseName,
  type Panel,
  type Pose,
  type Scene,
  type Shape,
  type Tone,
} from "./scene";
import { isScreenRow, rowsHeight, screenShapes } from "./screens";
import { motionScene, springScene, valueScene, type ValuePicture } from "./valuePictures";

/** When in the loop (0 to 1), then the pose there and how it gets there. */
export type Key = readonly [at: number, x: number, y: number, scale: number, opacity: number, ease?: EaseName];
export type Tile = {
  x: number;
  y: number;
  w: number;
  h: number;
  tone?: Tone;
  text?: string;
  /** The point it scales from, as a part of its size. The middle unless given. */
  from?: readonly [x: number, y: number];
  keys?: readonly Key[];
};
type Side = { label: string; good?: boolean };
export type Curve = Side & { ease: EaseName | Bezier | { stiffness: number; damping: number } };
export type FlowStep = { from: number; to: number; text: string; bad?: boolean };

export type Picture =
  /** One number, wrong and right. The only kind that can be dragged. */
  | { kind: "value"; of: ValuePicture; values: readonly [wrong: number, right: number]; labels: readonly [string, string] }
  /** One or two mini screens side by side. */
  | { kind: "screens"; panels: readonly (Side & { rows: readonly string[] })[] }
  /** One mini screen that changes, a step at a time. */
  | { kind: "states"; steps: readonly { text: string; rows: readonly string[] }[] }
  /** Tiles moving in one or two boxes of 160 by 110. */
  | { kind: "moves"; ms: number; panels: readonly (Side & { tiles: readonly Tile[] })[] }
  | { kind: "curve"; curves: readonly Curve[] }
  /** Boxes with messages between them, a step at a time. */
  | { kind: "flow"; nodes: readonly string[]; steps: readonly FlowStep[] }
  | { kind: "bars"; bars: readonly { label: string; value: number; lead?: boolean }[]; unit?: string }
  | { kind: "lines"; from: string; to: string; lines: readonly { label: string; points: readonly number[]; good?: boolean }[] }
  | { kind: "funnel"; steps: readonly { label: string; value: number }[] };

export type Drag = {
  label: string;
  min: number;
  max: number;
  /** Every value from the first to the second is right. */
  right: readonly [number, number];
  /** Said while the value is under, over, or right. */
  under: string;
  over: string;
  done: string;
};

export type TermCard = {
  /** The term in one line. */
  rule: string;
  picture?: Picture;
  drag?: Drag;
};

const HALF = 160;
const WIDE = 320;
const VALUE_HEIGHT = 124;

function tileMover(tile: Tile, ms: number): { shapes: Shape[]; mover?: ReturnType<typeof loop> } {
  const { x, y, w, h, tone = "accent", text, keys, from = [0.5, 0.5] } = tile;
  const shapes: Shape[] = [
    { kind: "rect", x, y, w, h, r: Math.min(9, h / 2), fill: tone },
    ...(text
      ? [label(text, x + w / 2, y + h / 2 + 4, tone === "accent" ? "onAccent" : "content", { size: 10.5, bold: true, anchor: "middle" })]
      : []),
  ];
  if (!keys?.length) return { shapes };
  const pose = (t: number): Pose => {
    const next = keys.findIndex((key) => key[0] > t);
    if (next === 0) return [keys[0][1], keys[0][2], keys[0][3], keys[0][4]];
    if (next < 0) {
      const last = keys[keys.length - 1];
      return [last[1], last[2], last[3], last[4]];
    }
    const a = keys[next - 1];
    const b = keys[next];
    const part = eased((t - a[0]) / (b[0] - a[0]), b[5] ?? "out");
    const mix = (index: 1 | 2 | 3 | 4): number => a[index] + (b[index] - a[index]) * part;
    return [mix(1), mix(2), mix(3), Math.min(1, Math.max(0, mix(4)))];
  };
  // Standing still, it shows where the move ends up.
  const most = Math.max(...keys.map((key) => key[4]));
  const rest = keys.filter((key) => key[4] === most).pop() ?? keys[0];
  return {
    shapes: [],
    mover: loop(shapes, ms, pose, {
      origin: [x + w * from[0], y + h * from[1]],
      still: [rest[1], rest[2], rest[3], rest[4]],
    }),
  };
}

function curveScene({ ease }: Curve): Scene {
  const size = { width: HALF, height: 130 };
  if (typeof ease === "object" && "stiffness" in ease) {
    return { ...size, ...springScene(ease.stiffness, ease.damping, HALF, 130, "") };
  }
  return { ...size, ...motionScene((t) => eased(t, ease), 1_100, HALF, 130) };
}

/** Two short lines at most, broken at a space. */
function wrapped(text: string, room: number): string[] {
  if (text.length <= room) return [text];
  const cut = text.lastIndexOf(" ", room);
  return cut > 0 ? [text.slice(0, cut), text.slice(cut + 1)] : [text];
}

function flowScene(nodes: readonly string[], steps: readonly FlowStep[], step: number): Scene {
  const space = nodes.length > 3 ? 12 : 26;
  const width = (WIDE - 4 - space * (nodes.length - 1)) / nodes.length;
  const middle = (node: number): number => 2 + node * (width + space) + width / 2;
  const row = (index: number): number => 66 + index * 17;
  const height = row(steps.length - 1) + 14;
  const now = steps[step];
  const shapes: Shape[] = nodes.flatMap((name, node): Shape[] => {
    const lit = now !== undefined && (now.from === node || now.to === node);
    const lines = wrapped(name, Math.floor(width / 6.2));
    return [
      { kind: "path", d: `M${middle(node)} 42V${height - 4}`, line: "stroke", dash: true },
      { kind: "rect", x: middle(node) - width / 2, y: 4, w: width, h: 38, r: 9, fill: "raised", line: lit ? (now.bad ? "bad" : "accent") : "stroke" },
      ...lines.map((text, index) =>
        label(text, middle(node), 27 + (index - (lines.length - 1) / 2) * 13, "content", {
          size: nodes.length > 3 ? 10 : 11,
          bold: true,
          anchor: "middle",
        }),
      ),
    ];
  });
  steps.slice(0, step + 1).forEach((entry, index) => {
    const tone: Tone = index < step ? "faint" : entry.bad ? "bad" : "accent";
    const y = row(index);
    if (entry.from === entry.to) {
      shapes.push({ kind: "circle", x: middle(entry.from), y, r: 6, fill: "soft", line: tone });
      return;
    }
    const way = entry.to > entry.from ? 1 : -1;
    const end = middle(entry.to) - way * 3;
    shapes.push({
      kind: "path",
      d: `M${middle(entry.from)} ${y}H${end}M${end - way * 6} ${y - 4}L${end} ${y}L${end - way * 6} ${y + 4}`,
      line: tone,
      width: index === step ? 2 : 1.5,
    });
  });
  const travel = now ? middle(now.to) - middle(now.from) : 0;
  return {
    width: WIDE,
    height,
    shapes,
    movers:
      now && travel !== 0
        ? [
            loop(
              [{ kind: "circle", x: middle(now.from), y: row(step), r: 5, fill: now.bad ? "bad" : "accent" }],
              1_500,
              (t) => [eased(Math.min(1, t / 0.7), "inOut") * travel, 0, 1, loopFade(t)],
              { still: [travel, 0, 1, 0] },
            ),
          ]
        : [],
  };
}

function barsScene({ bars, unit = "" }: Extract<Picture, { kind: "bars" }>): Scene {
  const most = Math.max(...bars.map((bar) => bar.value), 1);
  const slot = WIDE / bars.length;
  const width = Math.min(46, slot * 0.6);
  return {
    width: WIDE,
    height: 140,
    movers: [],
    shapes: [
      { kind: "path", d: "M4 116H316", line: "stroke" },
      ...bars.flatMap((bar, index): Shape[] => {
        const middle = slot * (index + 0.5);
        const height = Math.max(2, (bar.value / most) * 88);
        return [
          { kind: "rect", x: middle - width / 2, y: 116 - height, w: width, h: height, r: 5, fill: bar.lead ? "accent" : "faint" },
          label(`${bar.value.toLocaleString("en-US")}${unit}`, middle, 110 - height, "content", { bold: true, anchor: "middle" }),
          label(bar.label, middle, 132, "muted", { size: 10.5, anchor: "middle" }),
        ];
      }),
    ],
  };
}

function linesScene({ lines, from, to }: Extract<Picture, { kind: "lines" }>): Scene {
  const most = Math.max(...lines.flatMap((line) => line.points), 1);
  const right = 180;
  return {
    width: WIDE,
    height: 140,
    movers: [],
    shapes: [
      { kind: "path", d: `M8 8V116H${right}`, line: "stroke" },
      label(from, 8, 133, "muted", { size: 10.5 }),
      label(to, right, 133, "muted", { size: 10.5, anchor: "end" }),
      ...lines.flatMap((line, index): Shape[] => {
        const at = line.points.map(
          (point, step) => [8 + (step / (line.points.length - 1)) * (right - 8), 114 - (point / most) * 98] as const,
        );
        const tone: Tone = line.good === true ? "good" : line.good === false ? "bad" : index ? "muted" : "accent";
        const [x, y] = at[at.length - 1];
        return [
          { kind: "path", d: `M${at.map(([left, top]) => `${left.toFixed(1)} ${top.toFixed(1)}`).join("L")}`, line: tone, width: 2.5 },
          { kind: "circle", x, y, r: 3.5, fill: tone },
          label(line.label, x + 9, y + 4, "content", { size: 10.5, bold: true }),
        ];
      }),
    ],
  };
}

function funnelScene(steps: readonly { label: string; value: number }[]): Scene {
  const most = Math.max(...steps.map((step) => step.value), 1);
  return {
    width: WIDE,
    height: steps.length * 32,
    movers: [],
    shapes: steps.flatMap((step, index): Shape[] => {
      const y = index * 32 + 2;
      const width = Math.max(4, (step.value / most) * 178);
      return [
        label(step.label, 4, y + 18),
        { kind: "rect", x: 96, y, w: width, h: 26, r: 6, fill: "accent", opacity: 1 - index * 0.13 },
        label(step.value.toLocaleString("en-US"), 96 + width + 8, y + 18, "content", { bold: true }),
      ];
    }),
  };
}

/** What to say about each step, for the pictures that have steps. */
export function pictureSteps(picture: Picture): string[] {
  return picture.kind === "flow" || picture.kind === "states" ? picture.steps.map((step) => step.text) : [];
}

/** The drawings for a card: one, or two side by side. */
/** Under charts, so their numbers don't pass for measured ones. */
const EXAMPLE = "Example numbers";

export function picturePanels(picture: Picture, step = 0): Panel[] {
  switch (picture.kind) {
    case "value":
      return picture.values.map((value, index) => ({
        label: picture.labels[index],
        good: index === 1,
        scene: valueScene(picture.of, value, HALF, VALUE_HEIGHT),
      }));
    case "screens": {
      const width = picture.panels.length > 1 ? HALF : 200;
      const height = Math.max(...picture.panels.map((panel) => rowsHeight(panel.rows))) + 22;
      return picture.panels.map(({ rows, ...side }) => ({
        ...side,
        scene: { width, height, movers: [], shapes: screenShapes(rows, 0, 0, width, height) },
      }));
    }
    case "states": {
      const height = Math.max(...picture.steps.map((entry) => rowsHeight(entry.rows))) + 22;
      const rows = picture.steps[step]?.rows ?? [];
      return [{ label: "", scene: { width: 220, height, movers: [], shapes: screenShapes(rows, 0, 0, 220, height) } }];
    }
    case "moves":
      return picture.panels.map(({ tiles, ...side }) => {
        const drawn = tiles.map((tile) => tileMover(tile, picture.ms));
        return {
          ...side,
          scene: {
            width: HALF,
            height: 110,
            shapes: [
              { kind: "rect", x: 1, y: 1, w: HALF - 2, h: 108, r: 12, fill: "soft", line: "stroke" },
              ...drawn.flatMap((tile) => tile.shapes),
            ],
            movers: drawn.flatMap((tile) => tile.mover ?? []),
          },
        };
      });
    case "curve":
      return picture.curves.map((curve) => ({ label: curve.label, good: curve.good, scene: curveScene(curve) }));
    case "flow":
      return [{ label: "", scene: flowScene(picture.nodes, picture.steps, step) }];
    case "bars":
      return [{ label: EXAMPLE, scene: barsScene(picture) }];
    case "lines":
      return [{ label: EXAMPLE, scene: linesScene(picture) }];
    case "funnel":
      return [{ label: EXAMPLE, scene: funnelScene(picture.steps) }];
  }
}

/** The one big drawing that follows a drag. */
export function dragScene(picture: Extract<Picture, { kind: "value" }>, value: number): Scene {
  return valueScene(picture.of, value, 280, 150);
}

export function dragState(drag: Drag, value: number): "under" | "over" | "done" {
  if (value < drag.right[0]) return "under";
  return value > drag.right[1] ? "over" : "done";
}

const ONLY_IN_MOTION: readonly ValuePicture[] = ["duration", "stagger"];

/**
 * Whether it can be asked as "Which one is right?": two drawings, one of them right.
 * `still`: nothing moves, so drawings that differ only in how they move are out.
 */
export function canAsk(picture: Picture | undefined, still = false): boolean {
  if (!picture) return false;
  if (picture.kind === "value") return !still || !ONLY_IN_MOTION.includes(picture.of);
  if (picture.kind === "moves" && still) return false;
  const sides = picture.kind === "screens" || picture.kind === "moves" ? picture.panels : picture.kind === "curve" ? picture.curves : [];
  return sides.length === 2 && sides.filter((side) => side.good === true).length === 1 && sides.some((side) => side.good === false);
}

/** The two drawings to choose from, without the red and green that give it away. */
export function askPanels(picture: Picture): Panel[] {
  const panels = picturePanels(picture);
  if (picture.kind !== "value") return panels;
  const plain = (tone: Tone | undefined): Tone | undefined => (tone === "good" || tone === "bad" ? "content" : tone);
  const recolour = (shape: Shape): Shape => {
    if (shape.kind === "text") return { ...shape, tone: plain(shape.tone) ?? "content" };
    if (shape.kind === "path") return { ...shape, line: plain(shape.line) ?? "content" };
    return { ...shape, fill: plain(shape.fill), line: plain(shape.line) };
  };
  return panels.map((panel) => ({ ...panel, scene: { ...panel.scene, shapes: panel.scene.shapes.map(recolour) } }));
}

/** The picture in words, for screen readers. */
export function pictureText(picture: Picture): string {
  switch (picture.kind) {
    case "value":
      return `Two drawings. Wrong: ${picture.labels[0]}. Right: ${picture.labels[1]}.`;
    case "screens":
    case "moves":
      return `Drawing: ${picture.panels.map((panel) => panel.label).join(", then ")}.`;
    case "curve":
      return `Speed curve: ${picture.curves.map((curve) => curve.label).join(", then ")}.`;
    case "flow":
      return `Diagram with ${picture.nodes.join(", ")}.`;
    case "states":
      return "A screen that changes step by step.";
    case "bars":
      return `Chart: ${picture.bars.map((bar) => `${bar.label} ${bar.value}${picture.unit ?? ""}`).join(", ")}.`;
    case "lines":
      return `Line chart from ${picture.from} to ${picture.to}: ${picture.lines.map((line) => line.label).join(", ")}.`;
    case "funnel":
      return `Funnel: ${picture.steps.map((step) => `${step.label} ${step.value}`).join(", ")}.`;
  }
}

type Fields = Record<string, unknown>;
const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null && !Array.isArray(value);
const words = (value: unknown, limit: number): string => (typeof value === "string" ? value.trim().slice(0, limit) : "");
const amount = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1e9 ? value : null;

/** Every entry read, or null if one can't be or there are too few or too many. */
function every<T>(value: unknown, least: number, most: number, read: (entry: unknown) => T | null): T[] | null {
  if (!Array.isArray(value) || value.length < least || value.length > most) return null;
  const list = value.map(read);
  return list.some((entry) => entry === null) ? null : (list as T[]);
}

const readRows = (value: unknown): string[] | null =>
  every(value, 1, 9, (row) => (typeof row === "string" && isScreenRow(row) ? row : null));

const sideOf = (entry: Fields): Side => ({
  label: words(entry.label, 60),
  ...(typeof entry.good === "boolean" ? { good: entry.good } : {}),
});

const PLAIN_EASES: readonly EaseName[] = ["linear", "in", "out", "inOut", "back"];

/** Reads a picture written by an AI or another device. Null when it can't be drawn; the card is then text only. */
export function parsePicture(value: unknown): Picture | null {
  if (!isFields(value)) return null;
  switch (value.kind) {
    case "screens": {
      const panels = every(value.panels, 1, 2, (entry) => {
        const rows = isFields(entry) ? readRows(entry.rows) : null;
        return rows && rowsHeight(rows) <= 200 ? { ...sideOf(entry as Fields), rows } : null;
      });
      return panels && { kind: "screens", panels };
    }
    case "states": {
      const steps = every(value.steps, 2, 5, (entry) => {
        if (!isFields(entry)) return null;
        const rows = readRows(entry.rows);
        const text = words(entry.text, 140);
        return rows && text && rowsHeight(rows) <= 200 ? { text, rows } : null;
      });
      return steps && { kind: "states", steps };
    }
    case "curve": {
      const curves = every(value.curves, 1, 2, (entry): Curve | null => {
        if (!isFields(entry)) return null;
        const ease = PLAIN_EASES.find((name) => name === entry.ease);
        return ease ? { ...sideOf(entry), ease } : null;
      });
      return curves && { kind: "curve", curves };
    }
    case "flow": {
      const nodes = every(value.nodes, 2, 4, (entry) => words(entry, 18) || null);
      if (!nodes) return null;
      const node = (entry: unknown): entry is number => Number.isInteger(entry) && (entry as number) >= 0 && (entry as number) < nodes.length;
      const steps = every(value.steps, 1, 6, (entry): FlowStep | null => {
        if (!isFields(entry) || !node(entry.from) || !node(entry.to)) return null;
        const text = words(entry.text, 140);
        return text ? { from: entry.from, to: entry.to, text, ...(entry.bad === true ? { bad: true } : {}) } : null;
      });
      return steps && { kind: "flow", nodes, steps };
    }
    case "bars": {
      const bars = every(value.bars, 2, 6, (entry) => {
        if (!isFields(entry)) return null;
        const size = amount(entry.value);
        const name = words(entry.label, 12);
        return size === null || !name ? null : { label: name, value: size, ...(entry.lead === true ? { lead: true } : {}) };
      });
      return bars && { kind: "bars", bars, unit: words(value.unit, 3) };
    }
    case "funnel": {
      const steps = every(value.steps, 2, 5, (entry) => {
        if (!isFields(entry)) return null;
        const size = amount(entry.value);
        const name = words(entry.label, 14);
        return size === null || !name ? null : { label: name, value: size };
      });
      return steps && { kind: "funnel", steps };
    }
    default:
      return null;
  }
}

