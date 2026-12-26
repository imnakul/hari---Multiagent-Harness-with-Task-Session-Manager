import { inlinePlain, type Inline, type MarkdownBlock } from "./markdownParser";
import {
  isReason,
  labelText,
  labelTone,
  leadingLabel,
  OPTION_LINE,
  questionForOptions,
  recommendedNote,
  type LabelTone,
  type ReplyQuestion,
} from "./shared/replyChoices";
import { checklistKey } from "./visualChecks";

/**
 * Fork (Hari, L-577): marks a finished reply for our own drawing, as the
 * desktop's `replyMarks.ts` does, with nothing asked of the agent:
 * - lettered options of a question become an `options` block, which can be
 *   tapped while it is the latest reply;
 * - a list of `[ ]` items becomes a `checks` block, which can be ticked;
 * - a few short labels ("My take:", "(recommended)", "Your call") get a colour.
 * The parsed blocks are left as they are; marked ones are new.
 */

type List = Extract<MarkdownBlock, { type: "list" }>;

const label = (tone: LabelTone, text: string): Inline => ({ type: "label", tone, text });

/** "Mix (recommended)" → the words, then a Recommended tag. */
function markRecommended(nodes: Inline[]): Inline[] {
  for (const [index, node] of nodes.entries()) {
    if (node.type !== "text") continue;
    const note = recommendedNote(node.text);
    if (!note) continue;
    const word = note.label.charAt(0).toUpperCase() + note.label.slice(1).toLowerCase();
    return [
      ...nodes.slice(0, index),
      { type: "text", text: `${note.before} ` },
      label("recommended", word),
      ...(note.after ? [{ type: "text" as const, text: /^[.:,;\s]/.test(note.after) ? note.after : ` ${note.after}` }] : []),
      ...nodes.slice(index + 1),
    ];
  }
  return nodes;
}

function markLine(nodes: Inline[]): Inline[] {
  const out: Inline[] = [];
  let afterLabel = false;
  nodes.forEach((node, index) => {
    if (node.type === "strong" || node.type === "em") {
      const text = inlinePlain(node.children);
      const tone = labelTone(text);
      afterLabel = !!tone;
      out.push(tone ? label(tone, labelText(text)) : { ...node, children: markRecommended(node.children) });
      return;
    }
    if (node.type === "text") {
      // "**My take**: go" keeps only the tag, not a stray colon.
      const text = afterLabel ? node.text.replace(/^\s*:(?=\s|$)/, "") : node.text;
      afterLabel = false;
      const lead = index === 0 ? leadingLabel(text) : null;
      if (lead) out.push(label(lead.tone, lead.label), { type: "text", text: lead.rest });
      else out.push(text === node.text ? node : { type: "text", text });
      return;
    }
    afterLabel = false;
    out.push(node);
  });
  return markRecommended(out);
}

/** Without the "A." it starts with, which the row's own letter shows. */
function withoutLetter(nodes: Inline[]): Inline[] {
  const at = nodes.findIndex((node) => node.type !== "text" || node.text.trim());
  const first = nodes[at];
  if (!first) return nodes;
  if ("children" in first)
    return nodes.map((node, index) =>
      index === at ? { ...first, children: withoutLetter(first.children) } : node,
    );
  if (first.type !== "text") return nodes;
  const text = first.text.replace(/^\s*\(?[A-F][.)]\)?(?:\s+|$)/, "");
  const rest = nodes.slice(at + 1);
  if (text) return [{ ...first, text }, ...rest];
  // "**A.** Mix" leaves the space that followed the letter.
  const next = rest[0];
  return next?.type === "text" ? [{ ...next, text: next.text.trimStart() }, ...rest.slice(1)] : rest;
}

/** Splits a paragraph into its written lines. */
function linesOf(nodes: Inline[]): Inline[][] {
  const lines: Inline[][] = [[]];
  for (const node of nodes) {
    if (node.type !== "text") {
      lines.at(-1)!.push(node);
      continue;
    }
    node.text.split("\n").forEach((text, index) => {
      if (index > 0) lines.push([]);
      if (text) lines.at(-1)!.push({ type: "text", text });
    });
  }
  return lines.filter((line) => inlinePlain(line).trim());
}

/** Whether a line starts with "My take:" or another reason. */
function startsReason(line: Inline[]): boolean {
  const first = line.find((node) => node.type !== "text" || node.text.trim());
  if (first?.type === "text") return isReason(leadingLabel(first.text)?.tone);
  return (
    (first?.type === "strong" || first?.type === "em") &&
    isReason(labelTone(inlinePlain(first.children)))
  );
}

/**
 * A reason written right under the options reads as the last option's second
 * line in Markdown. Splits it off, so it stands under all of them.
 */
function splitReason(nodes: Inline[]): [option: Inline[], reason: Inline[] | null] {
  for (const [index, node] of nodes.entries()) {
    if (node.type !== "text") continue;
    for (const { index: at } of node.text.matchAll(/\n/g)) {
      const rest: Inline[] = [{ type: "text", text: node.text.slice(at + 1) }, ...nodes.slice(index + 1)];
      const reason = node.text.slice(at + 1) ? rest : rest.slice(1);
      if (startsReason(reason))
        return [[...nodes.slice(0, index), { type: "text", text: node.text.slice(0, at) }], reason];
    }
  }
  return [nodes, null];
}

const joined = (lines: Inline[][]): Inline[] =>
  lines.flatMap((line, index): Inline[] => (index ? [{ type: "text", text: "\n" }, ...line] : line));

const paragraph = (inline: Inline[]): MarkdownBlock => ({ type: "paragraph", inline: markLine(inline) });

const optionText = (line: string, index: number): string | null => {
  const match = OPTION_LINE.exec(line);
  return match && match[1] === String.fromCharCode(65 + index) ? match[2]! : null;
};

function optionsBlock(question: ReplyQuestion, contents: MarkdownBlock[][]): MarkdownBlock {
  return {
    type: "options",
    number: question.number,
    options: contents.map((blocks, index) => {
      const option = question.options[index]!;
      return { letter: option.letter, label: option.text, blocks };
    }),
  };
}

/** Options written as plain lines under each other. */
function optionLines(
  nodes: Inline[],
  questions: readonly ReplyQuestion[],
  number?: string,
): MarkdownBlock[] | null {
  const lines = linesOf(nodes);
  const start = lines.findIndex((line) => optionText(inlinePlain(line), 0) !== null);
  if (start < 0) return null;
  const following = lines.slice(start);
  const found = following.map((line, index) => optionText(inlinePlain(line), index));
  const end = found.indexOf(null);
  const texts = end < 0 ? found : found.slice(0, end);
  const options = following.slice(0, texts.length);
  const after = following.slice(texts.length);
  // Lines after the options would lose their place: leave such text alone,
  // unless they give the reason, which stands under the options.
  if (texts.length < 2 || (after.length && !startsReason(after[0]!))) return null;
  const question = questionForOptions(questions, texts as string[], number);
  if (!question) return null;
  return [
    ...(start ? [paragraph(joined(lines.slice(0, start)))] : []),
    optionsBlock(
      question,
      options.map((line) => [paragraph(withoutLetter(line))]),
    ),
    ...(after.length ? [paragraph(joined(after))] : []),
  ];
}

/** The first line of a list item, without what is nested under it. */
function firstLine(item: MarkdownBlock[]): string {
  const first = item[0];
  return first?.type === "paragraph" ? inlinePlain(first.inline).trim().split("\n")[0]! : "";
}

const BOX = /^\s*\[([ xX])\]\s+/;

/** `[ ]` items as rows that can be ticked, once every item has a box. */
function checksBlock(list: List): MarkdownBlock | null {
  const lines = list.items.map(firstLine);
  if (!lines.every((line) => BOX.test(line))) return null;
  const labels = lines.map((line) => line.replace(BOX, ""));
  return {
    type: "checks",
    key: checklistKey(undefined, labels),
    items: list.items.map((item, index) => {
      const [first, ...rest] = item;
      const inline = first?.type === "paragraph" ? first.inline : [];
      const [head, ...others] = inline;
      const text = head?.type === "text" ? head.text.replace(BOX, "") : "";
      return {
        done: /^\s*\[[xX]\]/.test(lines[index]!),
        label: labels[index]!.slice(0, 120),
        inline: markLine(text ? [{ type: "text", text }, ...others] : others),
        blocks: visit(rest, []),
      };
    }),
  };
}

function markList(list: List, questions: readonly ReplyQuestion[], number?: string): MarkdownBlock[] {
  const checks = checksBlock(list);
  if (checks) return [checks];
  if (questions.length) {
    const texts = list.items.map((item, index) => optionText(firstLine(item), index));
    // A list can end with a line about the options, such as "My take: A".
    const end = texts.findIndex((text) => text === null);
    const options = (end < 0 ? texts : texts.slice(0, end)) as string[];
    const question = options.length >= 2 ? questionForOptions(questions, options, number) : null;
    if (question) {
      const rest = list.items.slice(options.length);
      const last = list.items[options.length - 1]!;
      const [kept, reason]: [Inline[], Inline[] | null] =
        last.length === 1 && last[0]?.type === "paragraph" ? splitReason(last[0].inline) : [[], null];
      return [
        optionsBlock(
          question,
          list.items.slice(0, options.length).map((item) => {
            const [first, ...others] = item;
            const own = first?.type === "paragraph" ? first.inline : [];
            const inline = reason && item === last ? kept : own;
            return visit([{ type: "paragraph", inline: withoutLetter(inline) }, ...others], []);
          }),
        ),
        ...(reason ? [paragraph(reason)] : []),
        ...(rest.length ? [{ ...list, start: list.start + options.length, items: rest.map((item) => visit(item, [])) }] : []),
      ];
    }
  }
  return [
    {
      ...list,
      items: list.items.map((item, index) =>
        visit(item, questions, list.ordered ? String(list.start + index) : number),
      ),
    },
  ];
}

function visit(
  blocks: MarkdownBlock[],
  questions: readonly ReplyQuestion[],
  number?: string,
): MarkdownBlock[] {
  return blocks.flatMap((block): MarkdownBlock[] => {
    switch (block.type) {
      case "paragraph":
        return (
          (questions.length ? optionLines(block.inline, questions, number) : null) ?? [
            { ...block, inline: markLine(block.inline) },
          ]
        );
      case "heading": {
        // "Research" or "Recommended" as a heading names a section, not a label.
        const text = inlinePlain(block.inline);
        return [
          labelTone(text) === "decision"
            ? { ...block, inline: [label("decision", labelText(text))] }
            : block,
        ];
      }
      case "list":
        return markList(block, questions, number);
      case "quote":
        return [{ ...block, children: visit(block.children, questions, number) }];
      case "table":
        return [{ ...block, rows: block.rows.map((row) => row.map(markLine)) }];
      default:
        return [block];
    }
  });
}

export function markReply(
  blocks: MarkdownBlock[],
  questions: readonly ReplyQuestion[],
): MarkdownBlock[] {
  return visit(blocks, questions);
}
