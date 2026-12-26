/**
 * Fork (L-478): parses an agent's OpenUI Lang block into a small, typed tree the
 * chat can draw. Loaded lazily with the renderer; never on the send path.
 *
 * Only the components below exist. Anything else the agent writes (unknown
 * components, Query/Mutation, actions, state) is dropped, so a block can show
 * text and shapes but can never run code, fetch, or link anywhere.
 */
import {
  createLibrary,
  createParser,
  defineComponent,
  isElementNode,
} from "@openuidev/lang-core";
import { z } from "zod";

const TONES = ["neutral", "info", "success", "warning", "danger"] as const;
const CALLOUT_TONES = ["info", "success", "warning", "danger"] as const;

/** Upper bounds that keep a runaway block from flooding the chat. */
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
} as const;

function component(name: string, description: string, props: z.ZodRawShape) {
  // lang-core stores the renderer opaquely; ours is the switch in VisualAnswer.tsx.
  return defineComponent({ name, description, props: z.object(props), component: null });
}

const VISUAL_LIBRARY = createLibrary({
  root: "Stack",
  components: [
    component("Stack", "Children in a column, or a row.", {
      children: z.array(z.any()),
      direction: z.enum(["column", "row"]).optional(),
    }),
    component("Card", "A bordered group with an optional title.", {
      children: z.array(z.any()),
      title: z.string().optional(),
    }),
    component("Heading", "A section title.", { text: z.string() }),
    component("Text", "A paragraph.", {
      text: z.string(),
      tone: z.enum(["default", "muted"]).optional(),
    }),
    component("Stat", "A big number with a label.", {
      label: z.string(),
      value: z.union([z.string(), z.number()]),
      change: z.string().optional(),
    }),
    component("Badge", "A short status label.", {
      text: z.string(),
      tone: z.enum(TONES).optional(),
    }),
    component("Callout", "A highlighted note.", {
      text: z.string(),
      tone: z.enum(CALLOUT_TONES).optional(),
    }),
    component("List", "Bullet or numbered points.", {
      items: z.array(z.string()),
      ordered: z.boolean().optional(),
    }),
    component("Flow", "Steps joined by arrows.", {
      steps: z.array(z.string()),
      direction: z.enum(["row", "column"]).optional(),
    }),
    component("Table", "Rows under column headers.", {
      columns: z.array(z.string()),
      rows: z.array(z.array(z.union([z.string(), z.number()]))),
    }),
    component("BarChart", "Bars comparing a few values.", {
      labels: z.array(z.string()),
      values: z.array(z.number()),
      unit: z.string().optional(),
    }),
    component("Progress", "A labelled meter.", {
      label: z.string(),
      value: z.number(),
      max: z.number().optional(),
    }),
    component("Checklist", "Tasks the user can tick.", {
      items: z.array(z.string()),
      title: z.string().optional(),
    }),
    component("Tabs", "Panels behind tabs.", {
      labels: z.array(z.string()),
      panels: z.array(z.any()),
    }),
    component("Collapsible", "A section that opens on click.", {
      title: z.string(),
      children: z.array(z.any()),
    }),
    component("Endpoint", "An API route.", {
      method: z.string(),
      path: z.string(),
      summary: z.string().optional(),
      auth: z.string().optional(),
    }),
    component("Fields", "Schema fields: [name, type, required, note].", {
      rows: z.array(z.array(z.union([z.string(), z.boolean()]))),
    }),
    component("Code", "A code or JSON sample.", {
      code: z.string(),
      language: z.string().optional(),
    }),
    component("KeyValue", "Facts as [key, value] pairs.", {
      pairs: z.array(z.array(z.string())),
    }),
    component("Tree", "Files or a hierarchy from slash paths.", {
      paths: z.array(z.string()),
    }),
    component("Timeline", "Dated events as [when, what].", {
      items: z.array(z.array(z.string())),
    }),
  ],
});

/** Exposed for the prompt-sync test only. */
export const visualLibraryPrompt = (): string => VISUAL_LIBRARY.prompt();

const parser = createParser(VISUAL_LIBRARY.toJSONSchema(), "Stack");

export type VisualTone = (typeof TONES)[number];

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

export type VisualField = { name: string; type: string; required: boolean; note: string };
export type VisualTreeEntry = { name: string; children: VisualTreeEntry[] };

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

const text = (value: unknown): string | undefined =>
  typeof value === "string" ? value : typeof value === "number" ? String(value) : undefined;

const finite = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

const list = (value: unknown, limit: number): unknown[] =>
  Array.isArray(value) ? value.slice(0, limit) : [];

const texts = (value: unknown, limit: number): string[] =>
  list(value, limit).flatMap((item) => {
    const read = text(item);
    return read === undefined ? [] : [read];
  });

function oneOf<T extends string>(options: readonly T[], value: unknown, fallback: T): T {
  return options.find((option) => option === value) ?? fallback;
}

function readChildren(value: unknown, depth: number): VisualNode[] {
  return list(value, LIMITS.children).flatMap((child) => {
    const node = readNode(child, depth + 1);
    return node ? [node] : [];
  });
}

/** Narrows one parsed value into a drawable node; anything unexpected is dropped. */
function readNode(value: unknown, depth: number): VisualNode | null {
  if (depth > LIMITS.depth) return null;
  const bare = text(value);
  if (bare !== undefined) return bare.trim() ? { kind: "text", text: bare, muted: false } : null;
  if (!isElementNode(value)) return null;
  const props = value.props;
  switch (value.typeName) {
    case "Stack":
      return {
        kind: "stack",
        direction: oneOf(["row", "column"], props.direction, "column"),
        children: readChildren(props.children, depth),
      };
    case "Card": {
      const title = text(props.title);
      return { kind: "card", ...(title ? { title } : {}), children: readChildren(props.children, depth) };
    }
    case "Heading": {
      const heading = text(props.text);
      return heading ? { kind: "heading", text: heading } : null;
    }
    case "Text": {
      const body = text(props.text);
      return body ? { kind: "text", text: body, muted: props.tone === "muted" } : null;
    }
    case "Stat": {
      const label = text(props.label);
      const stat = text(props.value);
      const change = text(props.change);
      return label !== undefined && stat !== undefined
        ? { kind: "stat", label, value: stat, ...(change ? { change } : {}) }
        : null;
    }
    case "Badge": {
      const badge = text(props.text);
      return badge ? { kind: "badge", text: badge, tone: oneOf(TONES, props.tone, "neutral") } : null;
    }
    case "Callout": {
      const note = text(props.text);
      return note ? { kind: "callout", text: note, tone: oneOf(CALLOUT_TONES, props.tone, "info") } : null;
    }
    case "List": {
      const items = texts(props.items, LIMITS.items);
      return items.length ? { kind: "list", items, ordered: props.ordered === true } : null;
    }
    case "Flow": {
      const steps = texts(props.steps, LIMITS.items);
      return steps.length
        ? { kind: "flow", steps, direction: oneOf(["row", "column"], props.direction, "row") }
        : null;
    }
    case "Table": {
      const columns = texts(props.columns, LIMITS.columns);
      if (!columns.length) return null;
      const rows = list(props.rows, LIMITS.rows).map((row) =>
        columns.map((_, index) => (Array.isArray(row) ? text(row[index]) ?? "" : "")),
      );
      return { kind: "table", columns, rows };
    }
    case "BarChart": {
      const labels = texts(props.labels, LIMITS.bars);
      const values = list(props.values, LIMITS.bars);
      const bars = labels.flatMap((label, index) => {
        const amount = finite(values[index]);
        return amount === undefined ? [] : [{ label, value: amount }];
      });
      const unit = text(props.unit);
      return bars.length ? { kind: "bars", bars, ...(unit ? { unit } : {}) } : null;
    }
    case "Progress": {
      const label = text(props.label);
      const amount = finite(props.value);
      const max = finite(props.max);
      return label !== undefined && amount !== undefined
        ? { kind: "progress", label, value: amount, max: max && max > 0 ? max : 100 }
        : null;
    }
    case "Checklist": {
      const items = texts(props.items, LIMITS.items);
      const title = text(props.title);
      return items.length ? { kind: "checklist", items, ...(title ? { title } : {}) } : null;
    }
    case "Tabs": {
      const labels = texts(props.labels, LIMITS.tabs);
      const panels = list(props.panels, LIMITS.tabs);
      const tabs = labels.flatMap((label, index) => {
        const panel = readNode(panels[index], depth + 1);
        return panel ? [{ label, panel }] : [];
      });
      return tabs.length ? { kind: "tabs", tabs } : null;
    }
    case "Collapsible": {
      const title = text(props.title);
      return title ? { kind: "collapsible", title, children: readChildren(props.children, depth) } : null;
    }
    case "Endpoint": {
      const method = text(props.method)?.trim().toUpperCase();
      const path = text(props.path)?.trim();
      const summary = text(props.summary);
      const auth = text(props.auth);
      return method && path
        ? { kind: "endpoint", method, path, ...(summary ? { summary } : {}), ...(auth ? { auth } : {}) }
        : null;
    }
    case "Fields": {
      const rows = list(props.rows, LIMITS.rows).flatMap((row): VisualField[] => {
        if (!Array.isArray(row)) return [];
        const name = text(row[0]);
        if (!name) return [];
        const required = row[2];
        return [
          {
            name,
            type: text(row[1]) ?? "",
            required:
              required === true ||
              (typeof required === "string" && REQUIRED_WORDS.has(required.trim().toLowerCase())),
            note: text(row[3]) ?? "",
          },
        ];
      });
      return rows.length ? { kind: "fields", rows } : null;
    }
    case "Code": {
      const code = text(props.code);
      const language = text(props.language);
      return code?.trim()
        ? { kind: "code", code: code.slice(0, LIMITS.code), ...(language ? { language } : {}) }
        : null;
    }
    case "KeyValue": {
      const pairs = list(props.pairs, LIMITS.rows).flatMap((pair) => {
        if (!Array.isArray(pair)) return [];
        const key = text(pair[0]);
        return key ? [{ key, value: text(pair[1]) ?? "" }] : [];
      });
      return pairs.length ? { kind: "keyValue", pairs } : null;
    }
    case "Tree": {
      const entries = treeFromPaths(texts(props.paths, LIMITS.paths));
      return entries.length ? { kind: "tree", entries } : null;
    }
    case "Timeline": {
      const items = list(props.items, LIMITS.items).flatMap((item) => {
        if (!Array.isArray(item)) return [];
        const when = text(item[0]);
        const what = text(item[1]);
        return when && what ? [{ when, what }] : [];
      });
      return items.length ? { kind: "timeline", items } : null;
    }
    default:
      return null;
  }
}

/**
 * Parses a block (complete or still streaming). Returns null when nothing
 * drawable came out, so the caller can fall back to showing the code.
 */
export function parseVisual(code: string): VisualNode | null {
  try {
    return readNode(parser.parse(code).root, 0);
  } catch {
    // A malformed block shows as code instead; nothing else to recover.
    return null;
  }
}
