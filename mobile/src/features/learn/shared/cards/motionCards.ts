import type { Key, TermCard, Tile } from "./pictures";

/** In, stay, out: the usual loop for something that opens. */
const arrive = (x: number, y: number, scale: number, ease: Key[5] = "out", start = 0.1, end = 0.3): Key[] => [
  [start, x, y, scale, 0],
  [end, 0, 0, 1, 1, ease],
  [0.88, 0, 0, 1, 1],
  [0.95, 0, 0, 1, 0],
];
const across = (distance: number, end: number, ease: Key[5]): Key[] => [
  [0.05, 0, 0, 1, 0],
  [0.1, 0, 0, 1, 1],
  [end, distance, 0, 1, 1, ease],
  [0.9, distance, 0, 1, 1],
  [0.96, distance, 0, 1, 0],
];
const trigger = (text: string): Tile => ({ x: 14, y: 12, w: 52, h: 20, tone: "raised", text });

export const MOTION_CARDS: Record<string, TermCard> = {
  duration: {
    rule: "Keep everyday moves around 200–300 ms: seen, but never waited for.",
    picture: { kind: "value", of: "duration", values: [900, 240], labels: ["900 ms: you wait for it", "240 ms: quick and clear"] },
    drag: {
      label: "Time to open",
      min: 60,
      max: 1000,
      right: [180, 320],
      under: "So fast it looks like a jump cut.",
      over: "You are waiting for the menu now.",
      done: "Quick, and you can still see where it came from.",
    },
  },
  stagger: {
    rule: "Start each item a little after the one before, 30–80 ms apart.",
    picture: { kind: "value", of: "stagger", values: [320, 50], labels: ["320 ms apart: a queue", "50 ms apart: one wave"] },
    drag: {
      label: "Wait between rows",
      min: 0,
      max: 400,
      right: [30, 80],
      under: "Too close together to read as a wave.",
      over: "The last row makes you wait.",
      done: "The rows arrive as one wave.",
    },
  },
  damping: {
    rule: "Damping is how fast a spring calms down: low bounces, high settles.",
    picture: { kind: "value", of: "damping", values: [5, 24], labels: ["Damping 5: keeps bouncing", "Damping 24: settles once"] },
    drag: {
      label: "Damping",
      min: 3,
      max: 60,
      right: [18, 30],
      under: "Still wobbling after it arrived.",
      over: "Heavy: it crawls the last part.",
      done: "It lands once and stops.",
    },
  },
  stiffness: {
    rule: "Stiffness is how hard the spring pulls: higher gets there sooner.",
    picture: {
      kind: "curve",
      curves: [
        { label: "Stiffness 40: slow and soft", ease: { stiffness: 40, damping: 12 } },
        { label: "Stiffness 300: quick and tight", ease: { stiffness: 300, damping: 30 } },
      ],
    },
  },
  spring: {
    rule: "A spring moves by pull and weight, not by a fixed time.",
    picture: {
      kind: "curve",
      curves: [
        { label: "Fixed curve: stops dead", ease: "linear" },
        { label: "Spring: arrives and settles", ease: { stiffness: 170, damping: 15 } },
      ],
    },
  },
  overshoot: {
    rule: "Go a little past the end, then come back.",
    picture: {
      kind: "curve",
      curves: [
        { label: "No overshoot", ease: "out" },
        { label: "Overshoot: past the line, then back", ease: "back" },
      ],
    },
  },
  "ease-out": {
    rule: "Fast at first, gentle at the end. Use it for things that appear.",
    picture: {
      kind: "curve",
      curves: [
        { label: "Linear: moves like a machine", good: false, ease: "linear" },
        { label: "Ease-out: answers at once", good: true, ease: "out" },
      ],
    },
  },
  "ease-in": {
    rule: "Slow at first, fast at the end. Use it for things that leave, not arrive.",
    picture: {
      kind: "curve",
      curves: [
        { label: "Ease-in: slow to start, then gone", ease: "in" },
        { label: "Ease-out: the opposite", ease: "out" },
      ],
    },
  },
  "ease-in-out": {
    rule: "Slow, fast, slow. Use it for things that move from one place to another.",
    picture: {
      kind: "curve",
      curves: [
        { label: "Linear: starts and stops hard", good: false, ease: "linear" },
        { label: "Ease-in-out: pulls away, then parks", good: true, ease: "inOut" },
      ],
    },
  },
  "cubic-bezier": {
    rule: "Four numbers that draw the speed curve you want.",
    picture: {
      kind: "curve",
      curves: [
        { label: "0.65, 0, 0.35, 1", ease: [0.65, 0, 0.35, 1] },
        { label: "0.16, 1, 0.3, 1", ease: [0.16, 1, 0.3, 1] },
      ],
    },
  },
  "transform-origin": {
    rule: "Grow a menu from the button that opened it.",
    picture: {
      kind: "moves",
      ms: 2400,
      panels: [
        {
          label: "Grows from its own middle",
          good: false,
          tiles: [trigger("Open"), { x: 14, y: 38, w: 92, h: 60, text: "Menu", keys: arrive(0, 0, 0.3) }],
        },
        {
          label: "Grows from the button",
          good: true,
          tiles: [trigger("Open"), { x: 14, y: 38, w: 92, h: 60, text: "Menu", from: [0.1, 0], keys: arrive(0, 0, 0.3) }],
        },
      ],
    },
  },
  "exit-animation": {
    rule: "Let things leave, faster and quieter than they came.",
    picture: {
      kind: "moves",
      ms: 2600,
      panels: [
        {
          label: "Vanishes: where did it go?",
          good: false,
          tiles: [{ x: 30, y: 40, w: 100, h: 30, text: "Saved", keys: [[0.1, 0, 24, 1, 0], [0.25, 0, 0, 1, 1, "out"], [0.7, 0, 0, 1, 1], [0.701, 0, 0, 1, 0]] }],
        },
        {
          label: "Slides away, then it's gone",
          good: true,
          tiles: [{ x: 30, y: 40, w: 100, h: 30, text: "Saved", keys: [[0.1, 0, 24, 1, 0], [0.25, 0, 0, 1, 1, "out"], [0.7, 0, 0, 1, 1], [0.78, 0, 10, 1, 0, "out"]] }],
        },
      ],
    },
  },
  crossfade: {
    rule: "Fade one thing out while the next fades in, in the same spot.",
    picture: {
      kind: "moves",
      ms: 3200,
      panels: [
        {
          label: "Cut: it blinks",
          good: false,
          tiles: [
            { x: 40, y: 28, w: 80, h: 54, tone: "accent", text: "Day", keys: [[0, 0, 0, 1, 1], [0.5, 0, 0, 1, 1], [0.501, 0, 0, 1, 0], [0.999, 0, 0, 1, 0]] },
            { x: 40, y: 28, w: 80, h: 54, tone: "raised", text: "Week", keys: [[0, 0, 0, 1, 0], [0.56, 0, 0, 1, 0], [0.561, 0, 0, 1, 1], [0.94, 0, 0, 1, 1], [0.941, 0, 0, 1, 0]] },
          ],
        },
        {
          label: "Crossfade: one becomes the other",
          good: true,
          tiles: [
            { x: 40, y: 28, w: 80, h: 54, tone: "accent", text: "Day", keys: [[0, 0, 0, 1, 1], [0.44, 0, 0, 1, 1], [0.54, 0, 0, 1, 0, "inOut"], [0.9, 0, 0, 1, 0], [1, 0, 0, 1, 1, "inOut"]] },
            { x: 40, y: 28, w: 80, h: 54, tone: "raised", text: "Week", keys: [[0, 0, 0, 1, 0], [0.44, 0, 0, 1, 0], [0.54, 0, 0, 1, 1, "inOut"], [0.9, 0, 0, 1, 1], [1, 0, 0, 1, 0, "inOut"]] },
          ],
        },
      ],
    },
  },
  "shared-element": {
    rule: "The thing you tapped becomes the next screen.",
    picture: {
      kind: "moves",
      ms: 2800,
      panels: [
        {
          label: "A new screen just appears",
          good: false,
          tiles: [
            { x: 14, y: 14, w: 36, h: 24, tone: "raised" },
            { x: 14, y: 44, w: 36, h: 24, tone: "faint" },
            { x: 14, y: 74, w: 36, h: 24, tone: "raised" },
            { x: 26, y: 17, w: 108, h: 76, text: "Photo", keys: [[0.3, 0, 0, 1, 0], [0.31, 0, 0, 1, 1], [0.88, 0, 0, 1, 1], [0.95, 0, 0, 1, 0]] },
          ],
        },
        {
          label: "The photo grows into it",
          good: true,
          tiles: [
            { x: 14, y: 14, w: 36, h: 24, tone: "raised" },
            { x: 14, y: 44, w: 36, h: 24, tone: "faint" },
            { x: 14, y: 74, w: 36, h: 24, tone: "raised" },
            { x: 26, y: 17, w: 108, h: 76, text: "Photo", keys: [[0.24, -48, 1, 0.33, 0], [0.26, -48, 1, 0.33, 1], [0.46, 0, 0, 1, 1, "out"], [0.88, 0, 0, 1, 1], [0.95, 0, 0, 1, 0]] },
          ],
        },
      ],
    },
  },
  shimmer: {
    rule: "A band of light over grey shapes says “loading, not broken”.",
    picture: {
      kind: "moves",
      ms: 1700,
      panels: [
        {
          label: "Still grey: is it stuck?",
          good: false,
          tiles: [
            { x: 16, y: 18, w: 128, h: 34, tone: "raised" },
            { x: 16, y: 62, w: 128, h: 9, tone: "raised" },
            { x: 16, y: 80, w: 80, h: 9, tone: "raised" },
          ],
        },
        {
          label: "Light passing: it's on its way",
          good: true,
          tiles: [
            { x: 16, y: 18, w: 128, h: 34, tone: "raised" },
            { x: 16, y: 62, w: 128, h: 9, tone: "raised" },
            { x: 16, y: 80, w: 80, h: 9, tone: "raised" },
            { x: 16, y: 18, w: 26, h: 71, tone: "stroke", keys: [[0, 0, 0, 1, 0], [0.15, 8, 0, 1, 1, "linear"], [0.85, 94, 0, 1, 1, "linear"], [1, 102, 0, 1, 0, "linear"]] },
          ],
        },
      ],
    },
  },
  parallax: {
    rule: "Near things move more than far things, so flat layers feel deep.",
    picture: {
      kind: "moves",
      ms: 3600,
      panels: [
        {
          label: "Same speed: flat",
          tiles: [
            { x: 40, y: 14, w: 70, h: 40, tone: "raised", text: "Far", keys: [[0, -14, 0, 1, 1], [0.5, 14, 0, 1, 1, "inOut"], [1, -14, 0, 1, 1, "inOut"]] },
            { x: 45, y: 60, w: 60, h: 34, text: "Near", keys: [[0, -14, 0, 1, 1], [0.5, 14, 0, 1, 1, "inOut"], [1, -14, 0, 1, 1, "inOut"]] },
          ],
        },
        {
          label: "Near moves more: deep",
          tiles: [
            { x: 40, y: 14, w: 70, h: 40, tone: "raised", text: "Far", keys: [[0, -6, 0, 1, 1], [0.5, 6, 0, 1, 1, "inOut"], [1, -6, 0, 1, 1, "inOut"]] },
            { x: 45, y: 60, w: 60, h: 34, text: "Near", keys: [[0, -38, 0, 1, 1], [0.5, 38, 0, 1, 1, "inOut"], [1, -38, 0, 1, 1, "inOut"]] },
          ],
        },
      ],
    },
  },
  anticipation: {
    rule: "A small move back before the big move forward.",
    picture: {
      kind: "moves",
      ms: 2600,
      panels: [
        { label: "Straight off", tiles: [{ x: 30, y: 40, w: 30, h: 30, keys: across(82, 0.4, "inOut") }] },
        {
          label: "Leans back first, then goes",
          tiles: [
            {
              x: 30,
              y: 40,
              w: 30,
              h: 30,
              keys: [[0.05, 0, 0, 1, 0], [0.1, 0, 0, 1, 1], [0.26, -14, 0, 0.92, 1, "inOut"], [0.5, 82, 0, 1, 1, "inOut"], [0.9, 82, 0, 1, 1], [0.96, 82, 0, 1, 0]],
            },
          ],
        },
      ],
    },
  },
  interruptible: {
    rule: "Change your mind half-way and it turns round from where it is.",
    picture: {
      kind: "moves",
      ms: 2600,
      panels: [
        {
          label: "Jumps to the end, then closes",
          good: false,
          tiles: [{ x: 14, y: 14, w: 60, h: 82, text: "Menu", keys: [[0.1, -70, 0, 1, 0], [0.12, -60, 0, 1, 1], [0.35, 10, 0, 1, 1, "linear"], [0.351, 72, 0, 1, 1], [0.75, -60, 0, 1, 1, "inOut"], [0.78, -70, 0, 1, 0]] }],
        },
        {
          label: "Turns round smoothly",
          good: true,
          tiles: [{ x: 14, y: 14, w: 60, h: 82, text: "Menu", keys: [[0.1, -70, 0, 1, 0], [0.12, -60, 0, 1, 1], [0.35, 10, 0, 1, 1, "out"], [0.65, -60, 0, 1, 1, "inOut"], [0.7, -70, 0, 1, 0]] }],
        },
      ],
    },
  },
  "frame-rate": {
    rule: "More pictures a second looks smooth; dropped ones look like stutter.",
    picture: {
      kind: "moves",
      ms: 2200,
      panels: [
        { label: "A few frames: it stutters", good: false, tiles: [{ x: 14, y: 40, w: 30, h: 30, keys: across(100, 0.75, "steps") }] },
        { label: "60 frames a second: smooth", good: true, tiles: [{ x: 14, y: 40, w: 30, h: 30, keys: across(100, 0.75, "linear") }] },
      ],
    },
  },
  "reduced-motion": {
    rule: "Some people get dizzy: swap big moves for a simple fade.",
    picture: {
      kind: "moves",
      ms: 2600,
      panels: [
        { label: "Usual: slides and grows", tiles: [{ x: 26, y: 22, w: 108, h: 66, text: "Panel", keys: arrive(0, 60, 0.7, "back", 0.1, 0.4) }] },
        { label: "Reduced: only fades", tiles: [{ x: 26, y: 22, w: 108, h: 66, text: "Panel", keys: arrive(0, 0, 1, "linear", 0.1, 0.22) }] },
      ],
    },
  },
};
