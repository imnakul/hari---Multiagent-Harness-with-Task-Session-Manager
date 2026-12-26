/**
 * Fork (L-478): Visual answers. The agent may add `openui` fenced blocks (OpenUI
 * Lang) to its reply, and the chat draws them as cards, tables and charts.
 *
 * This module is on the send path, so it stays light: the parser and renderer
 * (`visualLibrary.ts`, `VisualAnswer.tsx`) load only when a block shows up.
 */
import { storedChoice } from "../../../shared/lib/storedChoice";

/** Fence languages the chat draws as a visual. */
export const VISUAL_FENCE_LANGUAGES: ReadonlySet<string> = new Set([
  "openui",
  "openui-lang",
]);

/**
 * Component signatures given to the agent. `visualLibrary.test.ts` checks that
 * they match the parser's library, so the two can't drift apart.
 */
export const VISUAL_COMPONENT_SIGNATURES: readonly string[] = [
  'Stack(children: any[], direction?: "column" | "row")',
  "Card(children: any[], title?: string)",
  "Heading(text: string)",
  'Text(text: string, tone?: "default" | "muted")',
  "Stat(label: string, value: string | number, change?: string)",
  'Badge(text: string, tone?: "neutral" | "info" | "success" | "warning" | "danger")',
  'Callout(text: string, tone?: "info" | "success" | "warning" | "danger")',
  "List(items: string[], ordered?: boolean)",
  'Flow(steps: string[], direction?: "row" | "column")',
  "Table(columns: string[], rows: (string | number)[][])",
  "BarChart(labels: string[], values: number[], unit?: string)",
  "Progress(label: string, value: number, max?: number)",
  "Checklist(items: string[], title?: string)",
  "Tabs(labels: string[], panels: any[])",
  "Collapsible(title: string, children: any[])",
  "Endpoint(method: string, path: string, summary?: string, auth?: string)",
  "Fields(rows: (string | boolean)[][])",
  "Code(code: string, language?: string)",
  "KeyValue(pairs: string[][])",
  "Tree(paths: string[])",
  "Timeline(items: string[][])",
];

/** How freely the agent may draw: it decides (auto), generously (on) or not at all. */
export type VisualMode = "auto" | "on" | "off";

export function isVisualMode(value: unknown): value is VisualMode {
  return value === "auto" || value === "on" || value === "off";
}

const visualDefault = storedChoice<VisualMode>(
  "monocode.visualDefault",
  "monocode:visualdefaultchange",
  ["auto", "on", "off"],
  "auto",
);

/** What a new chat starts with (Settings > Chat); each chat keeps its own mode. */
export const loadVisualDefault = visualDefault.load;
export const saveVisualDefault = visualDefault.save;
export const useVisualDefault = visualDefault.use;

const HOW_OFTEN: Record<Exclude<VisualMode, "off">, string> = {
  auto: "You decide when to use one. Most replies need none. Add one small block only when it replaces several lines of text and is clearly quicker to read (a comparison, key numbers, a flow, a status). Don't repeat in text what the block shows; say the takeaway in one line. Never for code changes or short answers.",
  on: "Use visuals generously: whenever an answer has structure (comparisons, numbers, steps, status, options, tasks, API routes and schemas, file layouts, dates), add one or more blocks. Skip them for code changes, short answers or when text is enough. Keep the key facts in your text too.",
};

/**
 * The instructions a chat gets once per native session while Visual answers is
 * on or automatic. Kept short on purpose: it rides along with a user turn.
 */
export function visualModeContext(mode: Exclude<VisualMode, "off"> = "on"): string {
  return [
    "<monocode_visual_answers>",
    "MonoCode draws fenced ```openui blocks in your reply as UI next to your text.",
    HOW_OFTEN[mode],
    "Questions with options for the user to pick stay in text, as numbered questions with lettered options: MonoCode makes those clickable.",
    "For diagrams with branches (sequence, ER, architecture), write a ```mermaid block instead.",
    "Syntax (OpenUI Lang): one statement per line, `name = Expression`. The first line is `root = Stack([...])`. Arguments are positional, never `key: value`; trailing optional ones may be left out. Strings use double quotes. Every name you define must be used under root.",
    "Components:",
    ...VISUAL_COMPONENT_SIGNATURES,
    'Row shapes: Fields [name, type, required, note]; KeyValue [key, value]; Timeline [when, what]. Tree takes paths like "src/app/page.tsx". Checklist is for tasks the user will tick off. Tabs pairs each label with one panel.',
    "Example:",
    "```openui",
    "root = Stack([stats, flow])",
    'stats = Stack([Stat("Tests", "412", "+18"), Stat("Failing", "0")], "row")',
    'flow = Flow(["Parse", "Validate", "Render"])',
    "```",
    "</monocode_visual_answers>",
  ].join("\n");
}

/** The one-line change for an agent that already has the instructions in its context. */
function visualModeChange(mode: VisualMode): string {
  const line =
    mode === "off"
      ? "The user turned visual answers off. Don't add openui blocks until they turn them back on."
      : `The user changed visual answers; the openui syntax you were given still applies. ${HOW_OFTEN[mode]}`;
  return `<monocode_visual_answers>\n${line}\n</monocode_visual_answers>`;
}

const RECEIPTS_KEY = "monocode.visualContext";

/** What a chat's native session was already told about Visual answers. */
export type VisualContextReceipt = {
  /** The provider session it was given to; absent before the first reply. */
  provider?: string;
  /** The mode it was last told; absent on receipts from before there were modes (on). */
  mode?: VisualMode;
};

/**
 * What this turn must carry, or null. The full instructions go out when the
 * native session never got them: no receipt (first turn, or the context was
 * compacted) or a different native session, as in Tasks mode (L-437). A mode
 * changed since then costs one line.
 */
export function visualContextDue(
  mode: VisualMode,
  receipt: VisualContextReceipt | undefined,
  providerSessionId: string | undefined,
): string | null {
  const told =
    !!receipt &&
    !!providerSessionId &&
    (receipt.provider === undefined || receipt.provider === providerSessionId);
  if (!told) return mode === "off" ? null : visualModeContext(mode);
  return (receipt.mode ?? "on") === mode ? null : visualModeChange(mode);
}

function readReceipts(): Record<string, VisualContextReceipt> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(RECEIPTS_KEY) ?? "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const result: Record<string, VisualContextReceipt> = {};
    for (const [id, value] of Object.entries(parsed)) {
      const entry: { provider?: unknown; mode?: unknown } =
        value && typeof value === "object" ? value : {};
      result[id] = {
        ...(typeof entry.provider === "string" && entry.provider
          ? { provider: entry.provider }
          : {}),
        ...(isVisualMode(entry.mode) ? { mode: entry.mode } : {}),
      };
    }
    return result;
  } catch {
    return {};
  }
}

function writeReceipts(receipts: Record<string, VisualContextReceipt>): void {
  try {
    localStorage.setItem(RECEIPTS_KEY, JSON.stringify(receipts));
  } catch {
    // Without the receipt the next turn resends the instructions, which is safe.
  }
}

export function visualContextReceipt(sessionId: string): VisualContextReceipt | undefined {
  return readReceipts()[sessionId];
}

/** Records that a turn the provider accepted carried the instructions. */
export function recordVisualContext(
  sessionId: string,
  providerSessionId: string | undefined,
  mode: VisualMode,
): void {
  writeReceipts({
    ...readReceipts(),
    [sessionId]: { ...(providerSessionId ? { provider: providerSessionId } : {}), mode },
  });
}

/** Makes the next turn carry the full instructions again: the context was compacted. */
export function forgetVisualContext(sessionId: string): void {
  const receipts = readReceipts();
  if (!(sessionId in receipts)) return;
  delete receipts[sessionId];
  writeReceipts(receipts);
}
