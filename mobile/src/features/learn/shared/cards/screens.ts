import { label, type Shape } from "./scene";

/*
 * Mini screens, written one part per row from the top: "title:Checkout",
 * "text*3", "button:Pay". Short enough for an AI to write too.
 */

type Part = { height: number; draw: (value: string, x: number, y: number, w: number, count: number) => Shape[] };

const button = (text: string, x: number, y: number, w: number, main: boolean): Shape[] => [
  { kind: "rect", x, y, w, h: 20, r: 7, ...(main ? { fill: "accent" } : { fill: "raised" }) },
  label(text, x + w / 2, y + 14, main ? "onAccent" : "content", { size: 10.5, bold: main, anchor: "middle" }),
];

function two(value: string, x: number, y: number, w: number, main: (side: number) => boolean): Shape[] {
  const half = (w - 6) / 2;
  return value.split("|").slice(0, 2).flatMap((text, side) => button(text, x + side * (half + 6), y, half, main(side)));
}

const field = (value: string, x: number, y: number, w: number, line: "stroke" | "bad" | "accent"): Shape[] => [
  ...(line === "accent"
    ? [{ kind: "rect", x: x - 3, y: y - 3, w: w + 6, h: 26, r: 9, line: "accent" } satisfies Shape]
    : []),
  { kind: "rect", x, y, w, h: 20, r: 6, fill: "raised", line },
  label(value, x + 8, y + 14, "content", { size: 10.5 }),
];

/** Stripes that make text on them hard to read, as a busy photo does. */
function photo(x: number, y: number, w: number): Shape[] {
  return [
    { kind: "rect", x, y, w, h: 48, r: 8, fill: "#7d8fa3" },
    ...Array.from({ length: 6 }, (_, index): Shape => ({
      kind: "rect",
      x: x + 6 + (index * (w - 12)) / 6,
      y: y + 4 + ((index * 7) % 13),
      w: (w - 12) / 12,
      h: 40 - ((index * 7) % 13),
      r: 3,
      fill: "#f1f3f5",
    })),
  ];
}

const PARTS: Record<string, Part> = {
  title: { height: 16, draw: (value, x, y) => [label(value, x, y + 12, "content", { size: 13, bold: true })] },
  big: { height: 26, draw: (value, x, y) => [label(value, x, y + 21, "content", { size: 22, bold: true })] },
  line: { height: 14, draw: (value, x, y) => [label(value, x, y + 11)] },
  note: { height: 13, draw: (value, x, y) => [label(value, x, y + 10, "muted", { size: 10 })] },
  bad: { height: 14, draw: (value, x, y) => [label(value, x, y + 11, "bad", { size: 10.5, bold: true })] },
  good: { height: 14, draw: (value, x, y) => [label(value, x, y + 11, "good", { size: 10.5, bold: true })] },
  text: {
    height: 9,
    draw: (_, x, y, w, count) =>
      Array.from({ length: count }, (_row, index) => ({
        kind: "rect",
        x,
        y: y + 2 + index * 9,
        w: index === count - 1 && count > 1 ? w * 0.6 : w,
        h: 5,
        r: 2.5,
        fill: "faint",
      })),
  },
  button: { height: 20, draw: (value, x, y, w) => button(value, x, y, w, true) },
  ghost: { height: 20, draw: (value, x, y, w) => button(value, x, y, w, false) },
  link: { height: 16, draw: (value, x, y, w) => [label(value, x + w / 2, y + 12, "muted", { size: 10.5, anchor: "middle" })] },
  /** Two buttons with the second one leading; "same" gives both the same weight. */
  pair: { height: 20, draw: (value, x, y, w) => two(value, x, y, w, (side) => side === 1) },
  same: { height: 20, draw: (value, x, y, w) => two(value, x, y, w, () => true) },
  input: { height: 20, draw: (value, x, y, w) => field(value, x, y, w, "stroke") },
  wrong: { height: 20, draw: (value, x, y, w) => field(value, x, y, w, "bad") },
  focus: { height: 22, draw: (value, x, y, w) => field(value, x + 1, y + 1, w - 2, "accent") },
  image: { height: 34, draw: (_, x, y, w) => [{ kind: "rect", x, y, w, h: 34, r: 7, fill: "raised" }] },
  photo: {
    height: 48,
    draw: (value, x, y, w) => [...photo(x, y, w), label(value, x + 9, y + 38, "#ffffff", { size: 13, bold: true })],
  },
  scrim: {
    height: 48,
    draw: (value, x, y, w) => [
      ...photo(x, y, w),
      { kind: "rect", x, y: y + 18, w, h: 30, r: 8, fill: "#000000", opacity: 0.72 },
      label(value, x + 9, y + 38, "#ffffff", { size: 13, bold: true }),
    ],
  },
  card: {
    height: 26,
    draw: (value, x, y, w) => [
      { kind: "rect", x, y, w, h: 26, r: 7, line: "stroke" },
      label(value, x + 9, y + 17, "content", { size: 10.5 }),
    ],
  },
  /** A card lifted off the page by its shadow. */
  float: {
    height: 32,
    draw: (value, x, y, w) => [
      { kind: "rect", x: x + 1, y: y + 7, w: w - 2, h: 24, r: 9, fill: "#000000", opacity: 0.16 },
      { kind: "rect", x, y: y + 4, w, h: 25, r: 8, fill: "#000000", opacity: 0.16 },
      { kind: "rect", x, y, w, h: 26, r: 7, fill: "#ffffff" },
      label(value, x + 9, y + 17, "#1f1f1f", { size: 10.5, bold: true }),
    ],
  },
  /** Equal boxes in a row; with a name, the last one stands out and carries it. */
  boxes: {
    height: 28,
    draw: (value, x, y, w, count) => {
      const width = (w - (count - 1) * 5) / count;
      return Array.from({ length: count }, (_, index): Shape[] => {
        const leads = value !== "" && index === count - 1;
        const left = x + index * (width + 5);
        return [
          { kind: "rect", x: left, y, w: width, h: 28, r: 6, fill: leads ? "accent" : "raised" },
          ...(leads ? [label(value, left + width / 2, y + 18, "onAccent", { size: 10, bold: true, anchor: "middle" })] : []),
        ];
      }).flat();
    },
  },
  /** Boxes that miss the grid: every one a different width and height. */
  loose: {
    height: 28,
    draw: (_, x, y, w) =>
      [0, 0.38, 0.66].map((at, index) => ({
        kind: "rect",
        x: x + at * w + (index === 1 ? 3 : 0),
        y: y + [0, 5, 2][index],
        w: w * [0.32, 0.22, 0.34][index],
        h: [26, 19, 24][index],
        r: 6,
        fill: "raised",
      })),
  },
  list: {
    height: 16,
    draw: (_, x, y, w, count) =>
      Array.from({ length: count }, (_row, index): Shape[] => [
        { kind: "circle", x: x + 6, y: y + 7 + index * 16, r: 5, fill: "raised" },
        { kind: "rect", x: x + 17, y: y + 4.5 + index * 16, w: (w - 17) * (index % 2 ? 0.6 : 0.85), h: 5, r: 2.5, fill: "faint" },
      ]).flat(),
  },
  gap: { height: 1, draw: () => [] },
};

/** Parts whose number makes them taller, not fuller. */
const STACKED = new Set(["text", "list", "gap"]);
const GAP = 6;

type Row = { part: Part; value: string; count: number; height: number };

function readRow(row: string): Row | null {
  const match = /^([a-z]+)(?:\*(\d{1,2}))?(?::(.*))?$/.exec(row.trim());
  const part = match ? PARTS[match[1]] : undefined;
  if (!match || !part || !Object.hasOwn(PARTS, match[1])) return null;
  const count = Math.max(1, Math.min(match[1] === "gap" ? 60 : 8, Number(match[2] ?? 1)));
  return {
    part,
    value: (match[3] ?? "").trim().slice(0, 28),
    count,
    height: STACKED.has(match[1]) ? part.height * count : part.height,
  };
}

export const isScreenRow = (row: string): boolean => readRow(row) !== null;

export function rowsHeight(rows: readonly string[]): number {
  const heights = rows.map((row) => readRow(row)?.height ?? 0);
  return heights.reduce((sum, height) => sum + height + GAP, -GAP);
}

/** A screen with its parts stacked from the top. */
export function screenShapes(rows: readonly string[], x: number, y: number, w: number, h: number): Shape[] {
  let top = y + 11;
  return [
    { kind: "rect", x: x + 1, y: y + 1, w: w - 2, h: h - 2, r: 12, fill: "soft", line: "stroke" },
    ...rows.flatMap((text) => {
      const row = readRow(text);
      if (!row) return [];
      const shapes = row.part.draw(row.value, x + 11, top, w - 22, row.count);
      top += row.height + GAP;
      return shapes;
    }),
  ];
}
