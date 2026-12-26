/**
 * Fork (Hari, L-577): reads an agent's `openui` block on the phone, into the
 * same small tree the desktop draws (`src/features/visual/model/visualLibrary.ts`).
 *
 * The desktop's parser package is far larger than this subset needs, so the
 * phone has its own reader: `name = Component(args)` lines, text, numbers,
 * lists and names of other lines. Anything else is dropped, so a block can show
 * text and shapes but never run code, fetch or link anywhere.
 * `tests/mobile/openui.test.ts` checks both against the same blocks.
 */

const TONES = ["neutral", "info", "success", "warning", "danger"] as const;
const CALLOUT_TONES = ["info", "success", "warning", "danger"] as const;

/** The desktop's bounds; `nodes` also stops one line named over and over. */
const LIMITS = {
  depth: 8,
  children: 40,
  items: 60,
  rows: 100,
  columns: 12,
  bars: 40,
  tabs: 8,
  paths: 120,
  code: 8000,
  nodes: 1500,
} as const;

export type VisualTone = (typeof TONES)[number];

export type VisualField = { name: string; type: string; required: boolean; note: string };
export type VisualTreeEntry = { name: string; children: VisualTreeEntry[] };

export type VisualNode =
  | { kind: "stack"; direction: "row" | "column"; children: VisualNode[] }
  | { kind: "card"; title?: string; children: VisualNode[] }
  | { kind: "heading"; text: string }
  | { kind: "text"; text: string; muted: boolean }
  | { kind: "stat"; label: string; value: string; change?: string }
  | { kind: "badge"; text: string; tone: VisualTone }
  | { kind: "callout"; text: string; tone: Exclude<VisualTone, "neutral"> }
  | { kind: "list"; items: string[]; ordered: boolean }
  | { kind: "flow"; steps: string[]; direction: "row" | "column" }
  | { kind: "table"; columns: string[]; rows: string[][] }
  | { kind: "bars"; bars: { label: string; value: number }[]; unit?: string }
  | { kind: "progress"; label: string; value: number; max: number }
  | { kind: "checklist"; items: string[]; title?: string }
  | { kind: "tabs"; tabs: { label: string; panel: VisualNode }[] }
  | { kind: "collapsible"; title: string; children: VisualNode[] }
  | { kind: "endpoint"; method: string; path: string; summary?: string; auth?: string }
  | { kind: "fields"; rows: VisualField[] }
  | { kind: "code"; code: string; language?: string }
  | { kind: "keyValue"; pairs: { key: string; value: string }[] }
  | { kind: "tree"; entries: VisualTreeEntry[] }
  | { kind: "timeline"; items: { when: string; what: string }[] };

/* ---- Reading the lines ---------------------------------------------------- */

type Value =
  | string
  | number
  | boolean
  | null
  | Value[]
  | { ref: string }
  | { call: string; args: Value[] };

const NAME = /[A-Za-z_][\w]*/y;
const NUMBER = /-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
const LINE_START = /(?:^|\n)[ \t]*([A-Za-z_]\w*)[ \t]*=(?!=)/g;
const ESCAPES: Record<string, string> = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f" };

/**
 * Reads one value at a time from a block. The end of the text closes whatever
 * is still open, so a block draws while it is being written.
 */
class Reader {
  at = 0;
  constructor(private readonly source: string) {}

  private take(pattern: RegExp): string | null {
    pattern.lastIndex = this.at;
    const match = pattern.exec(this.source);
    if (!match) return null;
    this.at = pattern.lastIndex;
    return match[0];
  }

  private space(): void {
    this.take(/\s*/y);
  }

  value(depth = 0): Value {
    this.space();
    const char = this.source.charAt(this.at);
    if (depth > 24) return this.skip();
    if (char === '"' || char === "'") return this.text(char);
    if (char === "[") {
      this.at += 1;
      return this.items("]", depth);
    }
    const number = this.take(NUMBER);
    if (number !== null) return Number(number);
    const name = this.take(NAME);
    if (name === null) return this.skip();
    if (name === "true" || name === "false") return name === "true";
    if (name === "null") return null;
    if (this.source.charAt(this.at) === "(") {
      this.at += 1;
      return { call: name, args: this.items(")", depth) };
    }
    return { ref: name };
  }

  private items(close: string, depth: number): Value[] {
    const values: Value[] = [];
    for (;;) {
      this.space();
      if (this.at >= this.source.length) return values;
      const char = this.source.charAt(this.at);
      if (char === close) {
        this.at += 1;
        return values;
      }
      if (char === ",") {
        this.at += 1;
        continue;
      }
      const from = this.at;
      const value = this.value(depth + 1);
      this.space();
      const next = this.source.charAt(this.at);
      // A sum, a condition and the like are not part of this subset.
      if (next && next !== "," && next !== close) {
        this.skip();
        values.push(null);
      } else values.push(value);
      if (this.at === from) this.at += 1;
    }
  }

  /** Past something this subset doesn't have, to the comma or bracket after it. */
  private skip(): null {
    let open = 0;
    while (this.at < this.source.length) {
      const char = this.source.charAt(this.at);
      if (char === '"' || char === "'") {
        this.text(char);
        continue;
      }
      if (open === 0 && (char === "," || char === ")" || char === "]")) break;
      if ("([{".includes(char)) open += 1;
      if (")]}".includes(char)) open -= 1;
      this.at += 1;
    }
    return null;
  }

  private text(quote: string): string {
    let out = "";
    this.at += 1;
    while (this.at < this.source.length) {
      const char = this.source.charAt(this.at);
      this.at += 1;
      if (char === quote) break;
      if (char !== "\\") {
        out += char;
        continue;
      }
      const escaped = this.source.charAt(this.at);
      this.at += 1;
      if (escaped === "u") {
        const code = /^[0-9a-fA-F]{4}/.exec(this.source.slice(this.at, this.at + 4))?.[0];
        if (code) {
          out += String.fromCharCode(parseInt(code, 16));
          this.at += 4;
        }
      } else out += ESCAPES[escaped] ?? escaped;
    }
    return out;
  }
}

/** The named lines of a block; a name written twice keeps its last line. */
function readLines(source: string): Map<string, Value> {
  const lines = new Map<string, Value>();
  LINE_START.lastIndex = 0;
  for (let start = LINE_START.exec(source); start; start = LINE_START.exec(source)) {
    const reader = new Reader(source);
    reader.at = LINE_START.lastIndex;
    lines.set(start[1] ?? "", reader.value());
    // The next name must start its own line, past everything this one holds.
    LINE_START.lastIndex = Math.max(reader.at, LINE_START.lastIndex);
  }
  return lines;
}

/* ---- Drawable nodes ------------------------------------------------------- */

const REQUIRED_WORDS = new Set(["true", "yes", "required", "y"]);

/** Builds a tree from slash paths ("src/app/page.tsx"), in the order first seen. */
export function treeFromPaths(paths: readonly string[]): VisualTreeEntry[] {
  const roots: VisualTreeEntry[] = [];
  for (const path of paths) {
    let level = roots;
    for (const part of path.split("/").map((segment) => segment.trim()).filter(Boolean)) {
      let entry = level.find((candidate) => candidate.name === part);
      if (!entry) {
        entry = { name: part, children: [] };
        level.push(entry);
      }
      level = entry.children;
    }
  }
  return roots;
}

function oneOf<T extends string>(options: readonly T[], value: Value | undefined, fallback: T): T {
  return options.find((option) => option === value) ?? fallback;
}

class Builder {
  private nodes = 0;
  constructor(private readonly lines: ReadonlyMap<string, Value>) {}

  /** What a name stands for; a line that names itself is nothing. */
  private resolve(value: Value | undefined): Value {
    const seen = new Set<string>();
    let current: Value = value ?? null;
    while (current && typeof current === "object" && "ref" in current) {
      if (seen.has(current.ref)) return null;
      seen.add(current.ref);
      current = this.lines.get(current.ref) ?? null;
    }
    return current;
  }

  private text(value: Value | undefined): string | undefined {
    const read = this.resolve(value);
    return typeof read === "string" ? read : typeof read === "number" ? String(read) : undefined;
  }

  private number(value: Value | undefined): number | undefined {
    const read = this.resolve(value);
    return typeof read === "number" && Number.isFinite(read) ? read : undefined;
  }

  private list(value: Value | undefined, limit: number): Value[] {
    const read = this.resolve(value);
    return Array.isArray(read) ? read.slice(0, limit) : [];
  }

  private texts(value: Value | undefined, limit: number): string[] {
    return this.list(value, limit).flatMap((item) => {
      const read = this.text(item);
      return read === undefined ? [] : [read];
    });
  }

  private children(value: Value | undefined, depth: number): VisualNode[] {
    return this.list(value, LIMITS.children).flatMap((child) => {
      const node = this.node(child, depth + 1);
      return node ? [node] : [];
    });
  }

  node(given: Value | undefined, depth: number): VisualNode | null {
    this.nodes += 1;
    if (depth > LIMITS.depth || this.nodes > LIMITS.nodes) return null;
    const value = this.resolve(given);
    const bare = this.text(value);
    if (bare !== undefined) return bare.trim() ? { kind: "text", text: bare, muted: false } : null;
    if (!value || typeof value !== "object" || !("call" in value)) return null;
    const [first, second, third, fourth] = value.args;
    switch (value.call) {
      case "Stack":
        return {
          kind: "stack",
          direction: oneOf(["row", "column"], this.resolve(second), "column"),
          children: this.children(first, depth),
        };
      case "Card": {
        const title = this.text(second);
        return { kind: "card", ...(title ? { title } : {}), children: this.children(first, depth) };
      }
      case "Heading": {
        const heading = this.text(first);
        return heading ? { kind: "heading", text: heading } : null;
      }
      case "Text": {
        const body = this.text(first);
        return body ? { kind: "text", text: body, muted: this.resolve(second) === "muted" } : null;
      }
      case "Stat": {
        const label = this.text(first);
        const stat = this.text(second);
        const change = this.text(third);
        return label !== undefined && stat !== undefined
          ? { kind: "stat", label, value: stat, ...(change ? { change } : {}) }
          : null;
      }
      case "Badge": {
        const badge = this.text(first);
        return badge
          ? { kind: "badge", text: badge, tone: oneOf(TONES, this.resolve(second), "neutral") }
          : null;
      }
      case "Callout": {
        const note = this.text(first);
        return note
          ? { kind: "callout", text: note, tone: oneOf(CALLOUT_TONES, this.resolve(second), "info") }
          : null;
      }
      case "List": {
        const items = this.texts(first, LIMITS.items);
        return items.length ? { kind: "list", items, ordered: this.resolve(second) === true } : null;
      }
      case "Flow": {
        const steps = this.texts(first, LIMITS.items);
        return steps.length
          ? { kind: "flow", steps, direction: oneOf(["row", "column"], this.resolve(second), "row") }
          : null;
      }
      case "Table": {
        const columns = this.texts(first, LIMITS.columns);
        if (!columns.length) return null;
        const rows = this.list(second, LIMITS.rows).map((row) => {
          const cells = this.list(row, LIMITS.columns);
          return columns.map((_, index) => this.text(cells[index]) ?? "");
        });
        return { kind: "table", columns, rows };
      }
      case "BarChart": {
        const values = this.list(second, LIMITS.bars);
        const bars = this.texts(first, LIMITS.bars).flatMap((label, index) => {
          const amount = this.number(values[index]);
          return amount === undefined ? [] : [{ label, value: amount }];
        });
        const unit = this.text(third);
        return bars.length ? { kind: "bars", bars, ...(unit ? { unit } : {}) } : null;
      }
      case "Progress": {
        const label = this.text(first);
        const amount = this.number(second);
        const max = this.number(third);
        return label !== undefined && amount !== undefined
          ? { kind: "progress", label, value: amount, max: max && max > 0 ? max : 100 }
          : null;
      }
      case "Checklist": {
        const items = this.texts(first, LIMITS.items);
        const title = this.text(second);
        return items.length ? { kind: "checklist", items, ...(title ? { title } : {}) } : null;
      }
      case "Tabs": {
        const panels = this.list(second, LIMITS.tabs);
        const tabs = this.texts(first, LIMITS.tabs).flatMap((label, index) => {
          const panel = this.node(panels[index], depth + 1);
          return panel ? [{ label, panel }] : [];
        });
        return tabs.length ? { kind: "tabs", tabs } : null;
      }
      case "Collapsible": {
        const title = this.text(first);
        return title ? { kind: "collapsible", title, children: this.children(second, depth) } : null;
      }
      case "Endpoint": {
        const method = this.text(first)?.trim().toUpperCase();
        const path = this.text(second)?.trim();
        const summary = this.text(third);
        const auth = this.text(fourth);
        return method && path
          ? { kind: "endpoint", method, path, ...(summary ? { summary } : {}), ...(auth ? { auth } : {}) }
          : null;
      }
      case "Fields": {
        const rows = this.list(first, LIMITS.rows).flatMap((row): VisualField[] => {
          const cells = this.list(row, 4);
          const name = this.text(cells[0]);
          if (!name) return [];
          const required = this.resolve(cells[2]);
          return [
            {
              name,
              type: this.text(cells[1]) ?? "",
              required:
                required === true ||
                (typeof required === "string" && REQUIRED_WORDS.has(required.trim().toLowerCase())),
              note: this.text(cells[3]) ?? "",
            },
          ];
        });
        return rows.length ? { kind: "fields", rows } : null;
      }
      case "Code": {
        const code = this.text(first);
        const language = this.text(second);
        return code?.trim()
          ? { kind: "code", code: code.slice(0, LIMITS.code), ...(language ? { language } : {}) }
          : null;
      }
      case "KeyValue": {
        const pairs = this.list(first, LIMITS.rows).flatMap((pair) => {
          const cells = this.list(pair, 2);
          const key = this.text(cells[0]);
          return key ? [{ key, value: this.text(cells[1]) ?? "" }] : [];
        });
        return pairs.length ? { kind: "keyValue", pairs } : null;
      }
      case "Tree": {
        const entries = treeFromPaths(this.texts(first, LIMITS.paths));
        return entries.length ? { kind: "tree", entries } : null;
      }
      case "Timeline": {
        const items = this.list(first, LIMITS.items).flatMap((item) => {
          const cells = this.list(item, 2);
          const when = this.text(cells[0]);
          const what = this.text(cells[1]);
          return when && what ? [{ when, what }] : [];
        });
        return items.length ? { kind: "timeline", items } : null;
      }
      default:
        return null;
    }
  }
}

/** Whether a code block's language is one the chat draws. */
export function isVisualLang(lang: string): boolean {
  return /^openui(?:-lang)?$/i.test(lang);
}

/**
 * A block (complete or still being written) as something to draw; null when
 * there is nothing yet, so the caller shows the code.
 */
export function parseVisual(code: string): VisualNode | null {
  const lines = readLines(code.replace(/\r\n?/g, "\n"));
  const root = lines.get("root") ?? lines.values().next().value;
  return root === undefined ? null : new Builder(lines).node(root, 0);
}
