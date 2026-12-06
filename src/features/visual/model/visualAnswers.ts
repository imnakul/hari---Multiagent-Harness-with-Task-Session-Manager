/**
 * Fork (L-478): Visual answers. The agent may add `openui` fenced blocks (OpenUI
 * Lang) to its reply, and the chat draws them as cards, tables and charts.
 *
 * This module is on the send path, so it stays dependency-free: the parser and
 * renderer (`visualLibrary.ts`, `VisualAnswer.tsx`) load only when a block shows up.
 */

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
  "Stat(label: string, value: string, change?: string)",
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

/**
 * The instructions a chat gets once per native session while Visual answers is
 * on. Kept short on purpose: it rides along with a user turn.
 */
export function visualModeContext(): string {
  return [
    "<monocode_visual_answers>",
    "Visual answers are on in this chat. MonoCode draws fenced ```openui blocks as UI next to your text.",
    "Use visuals generously: whenever an answer has structure (comparisons, numbers, steps, status, options, tasks, API routes and schemas, file layouts, dates), add one or more blocks. Skip them for code changes, short answers or when text is enough. Keep the key facts in your text too.",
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

const RECEIPTS_KEY = "monocode.visualContext";

/** What a chat's native session was already told about Visual answers. */
export type VisualContextReceipt = {
  /** The provider session it was given to; absent before the first reply. */
  provider?: string;
};

/**
 * Whether this turn must carry the instructions: no receipt (just switched on,
 * or the context was compacted) or a different native session than the one
 * that got them. Same rule as Tasks mode (L-437).
 */
export function visualContextDue(
  receipt: VisualContextReceipt | undefined,
  providerSessionId: string | undefined,
): boolean {
  if (!receipt || !providerSessionId) return true;
  return receipt.provider !== undefined && receipt.provider !== providerSessionId;
}

function readReceipts(): Record<string, VisualContextReceipt> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(RECEIPTS_KEY) ?? "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const result: Record<string, VisualContextReceipt> = {};
    for (const [id, value] of Object.entries(parsed)) {
      const provider: unknown =
        value && typeof value === "object" && "provider" in value
          ? value.provider
          : undefined;
      result[id] = typeof provider === "string" && provider ? { provider } : {};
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
export function recordVisualContext(sessionId: string, providerSessionId: string | undefined): void {
  writeReceipts({
    ...readReceipts(),
    [sessionId]: providerSessionId ? { provider: providerSessionId } : {},
  });
}

/** Makes the next turn carry the instructions: switched on, or context compacted. */
export function forgetVisualContext(sessionId: string): void {
  const receipts = readReceipts();
  if (!(sessionId in receipts)) return;
  delete receipts[sessionId];
  writeReceipts(receipts);
}
