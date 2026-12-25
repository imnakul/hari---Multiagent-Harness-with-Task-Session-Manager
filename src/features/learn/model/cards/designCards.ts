import type { Key, TermCard, Tile } from "./pictures";

const PAGE: Tile[] = [
  { x: 14, y: 14, w: 60, h: 10, tone: "raised" },
  { x: 14, y: 32, w: 132, h: 28, tone: "raised" },
  { x: 14, y: 68, w: 132, h: 28, tone: "raised" },
];
const DIALOG: Tile = { x: 34, y: 30, w: 92, h: 50, text: "Delete it?" };
const OPENS: Key[] = [[0.12, 0, 8, 0.95, 0], [0.24, 0, 0, 1, 1, "out"], [0.86, 0, 0, 1, 1], [0.94, 0, 0, 1, 0]];

export const DESIGN_CARDS: Record<string, TermCard> = {
  "nested-radius": {
    rule: "Make both corners share one centre: inner radius = outer radius − the gap.",
    picture: { kind: "value", of: "radius", values: [40, 16], labels: ["Same radius inside: the gap is thick at the corner", "40 − 24 = 16: the gap is even"] },
    drag: {
      label: "Inner radius",
      min: 0,
      max: 48,
      right: [14, 18],
      under: "The gap gets thin at the corner.",
      over: "The gap gets thick at the corner.",
      done: "Even all the way round: 40 − 24 = 16.",
    },
  },
  "contrast-ratio": {
    rule: "Text needs at least 4.5 : 1 against what's behind it.",
    picture: { kind: "value", of: "contrast", values: [30, 65], labels: ["Pale grey: hard to read", "Darker grey: easy to read"] },
    drag: {
      label: "Text darkness",
      min: 15,
      max: 100,
      right: [54, 100],
      under: "Under 4.5 : 1. Hard to read in sunlight.",
      over: "",
      done: "4.5 : 1 or more. Readable for almost everyone.",
    },
  },
  fitts: {
    rule: "Big and close is quick to hit; small and far is slow.",
    picture: { kind: "value", of: "target", values: [20, 44], labels: ["20 px: your finger covers both", "44 px: one finger, one button"] },
    drag: {
      label: "Button size",
      min: 14,
      max: 48,
      right: [42, 48],
      under: "A fingertip reaches the button next to it.",
      over: "",
      done: "Big enough for a fingertip.",
    },
  },
  "line-length": {
    rule: "Keep lines of text around 50–75 characters.",
    picture: { kind: "value", of: "measure", values: [118, 64], labels: ["118: your eye loses the next line", "64: easy to come back"] },
    drag: {
      label: "Characters in a line",
      min: 20,
      max: 120,
      right: [50, 75],
      under: "Your eye jumps back too often.",
      over: "Your eye loses its place on the way back.",
      done: "Comfortable to read.",
    },
  },
  proximity: {
    rule: "Things that belong together sit closer together.",
    picture: { kind: "value", of: "groups", values: [4, 20], labels: ["4: which box is Email's?", "20: two clear pairs"] },
    drag: {
      label: "Gap between the pairs",
      min: 0,
      max: 34,
      right: [16, 26],
      under: "“Email” looks like it belongs to the box above.",
      over: "The form starts to fall apart.",
      done: "Two clear pairs, without a single line drawn.",
    },
  },
  "white-space": {
    rule: "Empty space is part of the design: it gives things room and rank.",
    picture: { kind: "value", of: "padding", values: [4, 16], labels: ["4 px: cramped", "16 px: room to breathe"] },
    drag: {
      label: "Space inside the card",
      min: 0,
      max: 30,
      right: [12, 20],
      under: "The text is pressed against the edge.",
      over: "The space eats the content.",
      done: "Calm, and still room for the text.",
    },
  },
  "type-scale": {
    rule: "Pick text sizes by one multiplier, so each step looks chosen.",
    picture: { kind: "value", of: "scale", values: [104, 125], labels: ["× 1.04: all look the same", "× 1.25: three clear steps"] },
    drag: {
      label: "Multiplier, in hundredths",
      min: 100,
      max: 150,
      right: [118, 134],
      under: "The sizes are too close to tell apart.",
      over: "The heading shouts.",
      done: "Every step is easy to see.",
    },
  },
  "visual-hierarchy": {
    rule: "The most important thing should look the most important.",
    picture: {
      kind: "screens",
      panels: [
        { label: "Everything the same", good: false, rows: ["line:Pro plan", "line:₹499 a month", "line:Cancel any time", "ghost:Upgrade"] },
        { label: "Price first, then the button", good: true, rows: ["note:Pro plan", "big:₹499", "note:a month, cancel any time", "button:Upgrade"] },
      ],
    },
  },
  "call-to-action": {
    rule: "One button per screen that clearly says what happens next.",
    picture: {
      kind: "screens",
      panels: [
        { label: "Two loud buttons compete", good: false, rows: ["title:Your cart", "text*2", "same:Submit|Continue"] },
        { label: "One clear next step", good: true, rows: ["title:Your cart", "text*2", "button:Pay ₹1,250", "link:Keep shopping"] },
      ],
    },
  },
  "von-restorff": {
    rule: "The one that looks different is the one people remember.",
    picture: {
      kind: "screens",
      panels: [
        { label: "Three equal plans", good: false, rows: ["title:Choose a plan", "boxes*3", "text*2"] },
        { label: "One stands out", good: true, rows: ["title:Choose a plan", "boxes*3:Best", "text*2"] },
      ],
    },
  },
  "hicks-law": {
    rule: "More choices, slower decision.",
    picture: {
      kind: "screens",
      panels: [
        { label: "Six choices at once", good: false, rows: ["title:Share", "pair:Mail|Link", "pair:Chat|Print", "pair:PDF|Embed"] },
        { label: "The usual one, then the rest", good: true, rows: ["title:Share", "button:Copy link", "link:More ways to share"] },
      ],
    },
  },
  "progressive-disclosure": {
    rule: "Show the basics first; open the rest only when asked.",
    picture: {
      kind: "states",
      steps: [
        { text: "First, only what most people need.", rows: ["title:New task", "input:Task name", "ghost:More options", "button:Add"] },
        { text: "Ask for more, and the rest opens in place.", rows: ["title:New task", "input:Task name", "input:Due date", "input:Repeat", "button:Add"] },
      ],
    },
  },
  "focus-state": {
    rule: "Show which field or button the keyboard is on.",
    picture: {
      kind: "screens",
      panels: [
        { label: "Where am I?", good: false, rows: ["input:Name", "input:Email", "ghost:Next"] },
        { label: "The ring shows it", good: true, rows: ["input:Name", "focus:Email", "ghost:Next"] },
      ],
    },
  },
  scrim: {
    rule: "A dim layer between the page and the dialog on top of it.",
    picture: {
      kind: "moves",
      ms: 2800,
      panels: [
        { label: "Two things ask for you at once", good: false, tiles: [...PAGE, { ...DIALOG, keys: OPENS }] },
        {
          label: "The page steps back",
          good: true,
          tiles: [
            ...PAGE,
            { x: 1, y: 1, w: 158, h: 108, tone: "#000000", keys: [[0.12, 0, 0, 1, 0], [0.24, 0, 0, 1, 0.55], [0.86, 0, 0, 1, 0.55], [0.94, 0, 0, 1, 0]] },
            { ...DIALOG, keys: OPENS },
          ],
        },
      ],
    },
  },
  elevation: {
    rule: "A shadow says what sits on top.",
    picture: {
      kind: "screens",
      panels: [
        { label: "Flat: is it part of the page?", good: false, rows: ["text*3", "card:Copy link", "text*2"] },
        { label: "Lifted: it's above the page", good: true, rows: ["text*3", "float:Copy link", "text"] },
      ],
    },
  },
  grid: {
    rule: "Shared lines that everything lines up to.",
    picture: {
      kind: "screens",
      panels: [
        { label: "Every box on its own line", good: false, rows: ["loose", "loose", "loose"] },
        { label: "One set of lines", good: true, rows: ["boxes*3", "boxes*3", "boxes*3"] },
      ],
    },
  },
  affordance: {
    rule: "It looks like what you can do with it.",
    picture: {
      kind: "screens",
      panels: [
        { label: "Is “Save” a button?", good: false, rows: ["title:Profile", "input:Asha", "line:Save"] },
        { label: "It looks pressable", good: true, rows: ["title:Profile", "input:Asha", "button:Save"] },
      ],
    },
  },
  microcopy: {
    rule: "The few words that get someone unstuck.",
    picture: {
      kind: "screens",
      panels: [
        { label: "Says it's wrong", good: false, rows: ["wrong:asha@mail", "bad:Invalid input"] },
        { label: "Says how to fix it", good: true, rows: ["wrong:asha@mail", "bad:Add an ending like .com"] },
      ],
    },
  },
  breakpoint: {
    rule: "The width where the layout changes shape.",
    picture: {
      kind: "screens",
      panels: [
        { label: "Under the breakpoint: stacked", rows: ["card:Overview", "card:Members", "card:Billing"] },
        { label: "Over it: side by side", rows: ["title:Overview", "boxes*3", "text*3"] },
      ],
    },
  },
  wireframe: {
    rule: "The layout in grey boxes, before any style.",
    picture: {
      kind: "screens",
      panels: [
        { label: "Wireframe: where things go", rows: ["image", "text*2", "boxes*2"] },
        { label: "Finished: how they look", rows: ["scrim:Goa in June", "line:3 nights, sea view", "button:Book"] },
      ],
    },
  },
};
