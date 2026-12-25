import { eased, label, loop, loopFade, springAt, type Scene, type Shape, type Tone } from "./scene";

/** Pictures drawn from one number, so the same drawing is the wrong one, the right one, and the one you drag. */
export const VALUE_PICTURES = [
  "radius",
  "contrast",
  "target",
  "measure",
  "groups",
  "padding",
  "scale",
  "duration",
  "stagger",
  "damping",
] as const;
export type ValuePicture = (typeof VALUE_PICTURES)[number];

type Draw = (value: number, w: number, h: number) => Pick<Scene, "shapes"> & Partial<Pick<Scene, "movers">>;

const OUTER_RADIUS = 40;
const RING = 24;
const SPRING_STIFFNESS = 180;
/** How much closer to the corner a rounded edge comes than a square one, per unit of radius. */
const CORNER = 1 - Math.SQRT1_2;

/** The gap between two nested corners, measured across the diagonal. */
export function cornerGap(inner: number): number {
  return Math.SQRT2 * (RING + CORNER * (inner - OUTER_RADIUS));
}

const greyOf = (darkness: number): number => Math.round(255 * (1 - darkness / 100));

/** WCAG contrast of grey text on white. */
export function greyContrast(darkness: number): number {
  const channel = greyOf(darkness) / 255;
  const light = channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  return 1.05 / (light + 0.05);
}

const hex = (grey: number): Tone => `#${grey.toString(16).padStart(2, "0").repeat(3)}`;

function frame(w: number, h: number): Shape {
  return { kind: "rect", x: 1, y: 1, w: w - 2, h: h - 2, r: 12, fill: "soft", line: "stroke" };
}

/** Grey bars standing in for text. */
function bars(x: number, y: number, w: number, count: number, gap = 11): Shape[] {
  return Array.from({ length: count }, (_, index) => ({
    kind: "rect",
    x,
    y: y + index * gap,
    w: index === count - 1 && count > 1 ? w * 0.6 : w,
    h: 5,
    r: 2.5,
    fill: "faint",
  }));
}

const DRAW: Record<ValuePicture, Draw> = {
  radius: (inner, w, h) => {
    const zoom = h / 100;
    const left = Math.max(14, w / 2 - 75 * zoom);
    const top = 12;
    const at = (offset: number): number => offset * zoom;
    const from = at(CORNER * OUTER_RADIUS);
    const to = at(RING + CORNER * inner);
    const gap = Math.round(cornerGap(inner));
    const even = Math.abs(gap - RING) <= 1;
    const tone: Tone = even ? "good" : "bad";
    const edge = Math.min(w - 26, left + at(112));
    return {
      shapes: [
        { kind: "rect", x: left, y: top, w: w * 2, h: h * 2, r: at(OUTER_RADIUS), fill: "raised", line: "muted" },
        {
          kind: "rect",
          x: left + at(RING),
          y: top + at(RING),
          w: w * 2,
          h: h * 2,
          r: at(inner),
          fill: "accent",
          opacity: 0.55,
        },
        {
          kind: "path",
          d: `M${left + from} ${top + from}L${left + to} ${top + to}`,
          line: tone,
          width: 2.5,
        },
        label(String(gap), left + to + 6, top + to + 14, tone, { size: 14, bold: true }),
        { kind: "path", d: `M${edge} ${top}V${top + at(RING)}`, line: "content", width: 1.5 },
        label(String(RING), edge + 5, top + at(RING / 2) + 5, "content", { size: 14, bold: true }),
      ],
    };
  },
  contrast: (darkness, w, h) => {
    const tone = hex(greyOf(darkness));
    const ratio = greyContrast(darkness);
    return {
      shapes: [
        { kind: "rect", x: 1, y: 1, w: w - 2, h: h - 2, r: 12, fill: "#ffffff", line: "stroke" },
        label("Order total", 16, 32, tone, { size: 15, bold: true }),
        label("Ships on Friday", 16, 52, tone, { size: 12 }),
        label("Free returns", 16, 70, tone, { size: 12 }),
        label(`${(Math.floor(ratio * 10) / 10).toFixed(1)} : 1`, 16, h - 14, "#404040", { size: 14, bold: true }),
      ],
    };
  },
  target: (size, w, h) => {
    const zoom = 1.25;
    const side = size * zoom;
    const middle = h / 2 - 6;
    const first = w / 2 - side / 2 - 4;
    const second = w / 2 + side / 2 + 4;
    const button = (x: number, icon: Shape): Shape[] => [
      { kind: "rect", x: x - side / 2, y: middle - side / 2, w: side, h: side, r: side / 4, fill: "raised", line: "muted" },
      icon,
    ];
    const arm = side / 5;
    return {
      shapes: [
        frame(w, h),
        ...button(first, {
          kind: "path",
          d: `M${first - arm} ${middle}L${first - arm / 4} ${middle + arm * 0.7}L${first + arm} ${middle - arm * 0.7}`,
          line: "good",
          width: 2,
        }),
        ...button(second, {
          kind: "path",
          d: `M${second - arm} ${middle - arm}L${second + arm} ${middle + arm}M${second + arm} ${middle - arm}L${second - arm} ${middle + arm}`,
          line: "bad",
          width: 2,
        }),
        // A fingertip touches about this much of the screen.
        { kind: "circle", x: first, y: middle, r: 22 * zoom, fill: "accent", opacity: 0.25 },
        { kind: "circle", x: first, y: middle, r: 22 * zoom, line: "accent", dash: true },
        label(`${size} px`, w / 2, h - 9, "content", { size: 13, bold: true, anchor: "middle" }),
      ],
    };
  },
  measure: (characters, w, h) => {
    const width = ((w - 24) * characters) / 120;
    const left = (w - width) / 2;
    const lines = Math.min(Math.floor((h - 52) / 9), Math.max(2, Math.ceil(560 / characters)));
    return {
      shapes: [
        frame(w, h),
        { kind: "path", d: `M${left} 14V22M${left} 18H${left + width}M${left + width} 14V22`, line: "content", width: 1.5 },
        ...bars(left, 32, width, lines, 9),
        label(`${characters} characters`, w / 2, h - 8, "content", { size: 12, bold: true, anchor: "middle" }),
      ],
    };
  },
  groups: (gap, w, h) => {
    const top = Math.max(8, (h - (74 + gap)) / 2);
    const group = (name: string, y: number): Shape[] => [
      label(name, 16, y + 9, "content", { size: 11 }),
      { kind: "rect", x: 16, y: y + 15, w: w - 60, h: 20, r: 6, fill: "raised", line: "stroke" },
    ];
    return {
      shapes: [
        frame(w, h),
        ...group("Name", top),
        ...group("Email", top + 37 + gap),
        { kind: "rect", x: 16, y: top + 36, w: w - 60, h: gap, fill: "accent", opacity: 0.25 },
        label(String(gap), w - 36, top + 36 + gap / 2 + 5, "accent", { size: 14, bold: true }),
      ],
    };
  },
  padding: (pad, w, h) => {
    const width = Math.min(150, w - 16);
    const x = (w - width) / 2;
    const y = 8;
    const height = h - 34;
    return {
      shapes: [
        { kind: "rect", x, y, w: width, h: height, r: 10, fill: "raised", line: "muted" },
        { kind: "rect", x: x + pad, y: y + pad, w: width - pad * 2, h: height - pad * 2, line: "accent", dash: true },
        label("Weekly report", x + pad, y + pad + 12, "content", { size: 12, bold: true }),
        ...bars(x + pad, y + pad + 21, width - pad * 2, height - pad * 2 > 48 ? 3 : 2),
        label(`${pad} px`, w / 2, h - 8, "accent", { size: 13, bold: true, anchor: "middle" }),
      ],
    };
  },
  scale: (percent, w, h) => {
    const ratio = percent / 100;
    const sizes = [12 * ratio ** 3, 12 * ratio ** 2, 12];
    let y = 8;
    return {
      shapes: [
        frame(w, h),
        ...["Your week", "3 things to do", "Reply to Sam"].map((text, index) => {
          y += sizes[index] + 9;
          return label(text, 14, y, index === 2 ? "muted" : "content", { size: sizes[index], bold: index < 2 });
        }),
        label(`× ${ratio.toFixed(2)}`, 14, h - 11, "accent", { size: 13, bold: true }),
      ],
    };
  },
  duration: (ms, w, h) => {
    const cycle = ms * 2 + 1_400;
    const height = h - 46;
    return {
      shapes: [frame(w, h), ...bars(16, 16, w - 32, 4, 12), label(`${ms} ms`, 14, h - 9, "content", { size: 13, bold: true })],
      movers: [
        loop(
          [
            { kind: "rect", x: w / 2, y: 8, w: w / 2 - 8, h: height, r: 9, fill: "accent" },
            label("Menu", w / 2 + 12, 28, "onAccent", { size: 12, bold: true }),
          ],
          cycle,
          (t) => {
            const now = t * cycle;
            const open =
              now < 300 ? 0 : now < 300 + ms ? eased((now - 300) / ms, "out") : now < 1_000 + ms ? 1 : 1 - eased((now - 1_000 - ms) / ms, "out");
            return [(1 - open) * (w / 2 + 4), 0, 1, open === 0 ? 0 : 1];
          },
        ),
      ],
    };
  },
  stagger: (delay, w, h) => {
    const rows = 5;
    const cycle = delay * (rows - 1) + 1_900;
    const step = (h - 34) / rows;
    return {
      shapes: [frame(w, h), label(`${delay} ms apart`, 14, h - 9, "content", { size: 13, bold: true })],
      movers: Array.from({ length: rows }, (_, index) =>
        loop(
          [{ kind: "rect", x: 12, y: 9 + index * step, w: w - 24, h: step - 5, r: 5, fill: "accent", opacity: 0.75 }],
          cycle,
          (t) => {
            const shown = eased((t * cycle - 200 - index * delay) / 260, "out");
            return [0, (1 - shown) * 8, 1, Math.min(shown, loopFade(t))];
          },
        ),
      ),
    };
  },
  damping: (damping, w, h) => springScene(SPRING_STIFFNESS, damping, w, h, `Damping ${damping}`),
};

/** A curve over time, with a dot on it and a tile that moves the same way. */
export function motionScene(at: (t: number) => number, moveMs: number, w: number, h: number, name = ""): Omit<Scene, "width" | "height"> {
  const left = 12;
  const right = w - 12;
  const base = h - 40;
  const top = 32;
  // A curve that shoots far past the end is drawn smaller, so its peak stays inside.
  const peak = Math.max(...Array.from({ length: 61 }, (_, index) => at(index / 60)));
  const unit = Math.min(base - top, (base - (name ? 22 : 10)) / peak);
  const y = (value: number): number => base - value * unit;
  const points = Array.from({ length: 61 }, (_, index) => {
    const t = index / 60;
    return `${(left + t * (right - left)).toFixed(1)} ${y(at(t)).toFixed(1)}`;
  });
  const cycle = moveMs + 900;
  const part = (t: number): number => Math.min(1, (t * cycle) / moveMs);
  const tile = 16;
  return {
    shapes: [
      frame(w, h),
      { kind: "path", d: `M${left} ${y(1)}H${right}`, line: "stroke", dash: true },
      { kind: "path", d: `M${left} ${base}H${right}`, line: "stroke" },
      { kind: "path", d: `M${points.join("L")}`, line: "accent", width: 2 },
      { kind: "path", d: `M${left + 6} ${h - 18}H${right - 34}`, line: "stroke" },
      ...(name ? [label(name, 12, 15, "content", { size: 11, bold: true })] : []),
    ],
    movers: [
      loop(
        [{ kind: "circle", x: left, y: base, r: 4.5, fill: "content" }],
        cycle,
        (t) => [part(t) * (right - left), y(at(part(t))) - base, 1, loopFade(t)],
        { still: [right - left, y(at(1)) - base, 1, 1] },
      ),
      loop(
        [{ kind: "rect", x: left, y: h - 18 - tile / 2, w: tile, h: tile, r: 5, fill: "accent" }],
        cycle,
        (t) => [at(part(t)) * (right - left - tile - 26), 0, 1, loopFade(t)],
        { still: [right - left - tile - 26, 0, 1, 1] },
      ),
    ],
  };
}

export function springScene(stiffness: number, damping: number, w: number, h: number, name: string): Omit<Scene, "width" | "height"> {
  const seconds = 1.6;
  return motionScene((t) => (t >= 1 ? 1 : springAt(t * seconds, stiffness, damping)), seconds * 1_000, w, h, name);
}

export function valueScene(of: ValuePicture, value: number, width: number, height: number): Scene {
  return { width, height, movers: [], ...DRAW[of](value, width, height) };
}
