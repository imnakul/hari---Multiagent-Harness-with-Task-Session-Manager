import type { Element, ElementContent, Root, RootContent } from "hast";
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
} from "../model/replyChoices";
import { TONE_CLASSES } from "../../visual/ui/tones";
import { checklistKey } from "../../visual/model/visualChecks";

/*
 * Fork (L-573, L-574): marks a finished reply for our own drawing, with nothing
 * asked of the agent:
 * - an option of a numbered question ("1. … - A. …") becomes `reply-option`,
 *   which can be clicked while it is the latest reply;
 * - a task list's box becomes `reply-check`, which can be ticked;
 * - a few short labels ("My take:", "(recommended)", "Your call") get a colour.
 * Runs after sanitizing, which would drop these elements.
 */

const LABEL_CLASSES: Record<LabelTone, string> = {
  decision: "bg-accent/15 text-accent",
  recommended: TONE_CLASSES.success,
  research: TONE_CLASSES.info,
  practice: TONE_CLASSES.neutral,
  take: TONE_CLASSES.warning,
};
const HEADINGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);
const LINES = new Set(["p", "li", "td", ...HEADINGS]);
/** Streamdown redraws prose only when its position or class changes. */
const MARKED = "reply-marked";

type Parent = Root | Element;

const isElement = (node: RootContent | ElementContent | undefined, tag?: string): node is Element =>
  node?.type === "element" && (!tag || node.tagName === tag);

function textOf(node: ElementContent | RootContent): string {
  if (node.type === "text") return node.value;
  return isElement(node) ? node.children.map(textOf).join("") : "";
}

function pill(tone: LabelTone, text: string): Element {
  return {
    type: "element",
    tagName: "span",
    properties: {
      className: [
        "reply-label rounded-full px-1.5 py-px text-[0.85em] font-medium not-italic",
        ...LABEL_CLASSES[tone].split(" "),
      ],
      dataReplyLabel: tone,
    },
    children: [{ type: "text", value: text }],
  };
}

/** Labels in one line of text; true when one was coloured. */
function markLabels(line: Element): boolean {
  if (HEADINGS.has(line.tagName)) {
    const tone = labelTone(textOf(line));
    // "Research" or "Recommended" as a heading names a section, not a label.
    if (tone !== "decision") return false;
    line.children = [pill(tone, labelText(textOf(line)))];
    return true;
  }
  let marked = false;
  const next: ElementContent[] = [];
  line.children.forEach((child, index) => {
    if (isElement(child) && (child.tagName === "strong" || child.tagName === "em")) {
      const text = textOf(child);
      const tone = labelTone(text);
      if (tone) {
        marked = true;
        next.push(pill(tone, labelText(text)));
        // "**My take**: go" keeps only the pill, not a stray colon.
        const after = line.children[index + 1];
        if (after?.type === "text") after.value = after.value.replace(/^\s*:(?=\s|$)/, "");
        return;
      }
      if (markRecommended(child)) marked = true;
      next.push(child);
      return;
    }
    if (child.type !== "text") {
      next.push(child);
      return;
    }
    const lead = index === 0 ? leadingLabel(child.value) : null;
    if (lead) {
      marked = true;
      next.push(pill(lead.tone, lead.label), { type: "text", value: lead.rest });
      return;
    }
    next.push(child);
  });
  line.children = next;
  return markRecommended(line) || marked;
}

/** "Mix (recommended)" → the words, then a Recommended tag. */
function markRecommended(parent: Element): boolean {
  for (const [index, child] of parent.children.entries()) {
    if (child.type !== "text") continue;
    const note = recommendedNote(child.value);
    // "It is recommended" in a sentence has words before it in the same text;
    // the pattern only takes a bracketed or dashed-off note.
    if (!note) continue;
    const label = note.label[0]!.toUpperCase() + note.label.slice(1).toLowerCase();
    parent.children.splice(
      index,
      1,
      { type: "text", value: `${note.before} ` },
      pill("recommended", label),
      { type: "text", value: /^[.:,;]/.test(note.after) ? note.after : ` ${note.after}` },
    );
    return true;
  }
  return false;
}

/** Wraps the "A." an option starts with, so it can give way to the button. */
function markLetter(nodes: ElementContent[]): boolean {
  const first = nodes.find((node) => node.type !== "text" || node.value.trim());
  if (!first) return false;
  if (isElement(first)) return markLetter(first.children);
  if (first.type !== "text") return false;
  const mark = /^\s*\(?[A-F][.)]\)?\s+/.exec(first.value);
  if (!mark) return false;
  nodes.splice(
    nodes.indexOf(first),
    1,
    {
      type: "element",
      tagName: "span",
      properties: { dataOptionLetter: "" },
      children: [{ type: "text", value: mark[0] }],
    },
    { type: "text", value: first.value.slice(mark[0].length) },
  );
  return true;
}

function optionElement(
  question: ReplyQuestion,
  index: number,
  children: ElementContent[],
): Element {
  const option = question.options[index]!;
  markLetter(children);
  return {
    type: "element",
    tagName: "reply-option",
    properties: {
      dataNumber: question.number,
      dataLetter: option.letter,
      dataLabel: option.text,
    },
    children,
  };
}

/** The first line of a list item, without what is nested under it. */
function firstLine(item: Element): string {
  const block = item.children.findIndex((child) => isElement(child, "ul") || isElement(child, "ol"));
  return (block < 0 ? item.children : item.children.slice(0, block)).map(textOf).join("").trim().split("\n")[0]!;
}

const optionText = (line: string, index: number): string | null => {
  const match = OPTION_LINE.exec(line);
  return match && match[1] === String.fromCharCode(65 + index) ? match[2]! : null;
};

/** Whether a line starts with "My take:" or another reason. */
function startsReason(line: ElementContent[]): boolean {
  const first = line.find((node) => node.type !== "text" || node.value.trim());
  if (first?.type === "text") return isReason(leadingLabel(first.value)?.tone);
  return (isElement(first, "strong") || isElement(first, "em")) && isReason(labelTone(textOf(first)));
}

/**
 * A reason written right under the options reads as the last option's second
 * line in Markdown. Takes it out, so it stands under all of them.
 */
function takeReason(item: Element): ElementContent[] | null {
  const blocks = item.children.filter((child) => isElement(child));
  const holder = blocks.length === 1 && isElement(blocks[0], "p") ? blocks[0] : item;
  const nodes = holder.children;
  for (const [index, node] of nodes.entries()) {
    if (isElement(node, "ul") || isElement(node, "ol")) return null;
    const breaks =
      node.type === "text"
        ? [...node.value.matchAll(/\n/g)].map((match) => match.index)
        : isElement(node, "br")
          ? [-1]
          : [];
    for (const at of breaks) {
      const text = node.type === "text" ? node.value : "";
      const rest: ElementContent[] = [{ type: "text", value: text.slice(at + 1) }, ...nodes.slice(index + 1)];
      if (!startsReason(rest)) continue;
      holder.children = [...nodes.slice(0, index), { type: "text", value: text.slice(0, Math.max(at, 0)) }];
      return rest;
    }
  }
  return null;
}

/** The reason under a question's options, in line with them. */
const reasonItem = (children: ElementContent[]): Element => ({
  type: "element",
  tagName: "li",
  properties: { className: [MARKED, "reply-reason"] },
  children,
});

function markOptionList(list: Element, questions: readonly ReplyQuestion[], number?: string): boolean {
  const items = list.children.filter((child): child is Element => isElement(child, "li"));
  const options = items.map((item, index) => optionText(firstLine(item), index));
  // A list can end with a line about the options, such as "My take: A".
  const end = options.findIndex((option) => option === null);
  const texts = (end < 0 ? options : options.slice(0, end)) as string[];
  const question = texts.length >= 2 ? questionForOptions(questions, texts, number) : null;
  if (!question) return false;
  const last = items[texts.length - 1]!;
  const reason = takeReason(last);
  if (reason) list.children.splice(list.children.indexOf(last) + 1, 0, reasonItem(reason));
  texts.forEach((_, index) => {
    items[index]!.children = [optionElement(question, index, items[index]!.children)];
  });
  return true;
}

/** Options written as plain lines under each other become a list. */
function markOptionLines(
  parent: Element,
  questions: readonly ReplyQuestion[],
  number?: string,
): Element | null {
  const lines: ElementContent[][] = [[]];
  for (const child of parent.children) {
    if (isElement(child) && (child.tagName === "ul" || child.tagName === "ol")) return null;
    if (isElement(child, "br")) {
      lines.push([]);
      continue;
    }
    if (child.type !== "text") {
      lines.at(-1)!.push(child);
      continue;
    }
    child.value.split("\n").forEach((value, index) => {
      if (index > 0) lines.push([]);
      if (value) lines.at(-1)!.push({ type: "text", value });
    });
  }
  const kept = lines.filter((line) => line.map(textOf).join("").trim());
  const start = kept.findIndex((line) => optionText(line.map(textOf).join(""), 0) !== null);
  if (start < 0) return null;
  const texts: string[] = [];
  for (const line of kept.slice(start)) {
    const text = optionText(line.map(textOf).join(""), texts.length);
    if (text === null) break;
    texts.push(text);
  }
  // Lines after the options would lose their place: leave such text alone,
  // unless they give the reason, which stands under the options.
  const after = kept.slice(start + texts.length);
  if (texts.length < 2 || (after.length && !startsReason(after[0]!))) return null;
  const question = questionForOptions(questions, texts, number);
  if (!question) return null;
  const joined = (part: ElementContent[][]): ElementContent[] =>
    part.flatMap((line, index): ElementContent[] =>
      index ? [{ type: "element", tagName: "br", properties: {}, children: [] }, ...line] : line,
    );
  parent.children = joined(kept.slice(0, start));
  return {
    type: "element",
    tagName: "ul",
    properties: { className: [MARKED, "reply-option-lines"] },
    children: [
      ...kept.slice(start, start + texts.length).map((line, index): Element => ({
        type: "element",
        tagName: "li",
        properties: { className: [MARKED] },
        children: [optionElement(question, index, line)],
      })),
      ...(after.length ? [reasonItem(joined(after))] : []),
    ],
  };
}

function markChecks(list: Element): boolean {
  const items = list.children.filter((child): child is Element => isElement(child, "li"));
  const boxes = items.map((item) => {
    const holder = isElement(item.children.find((child) => isElement(child)), "p")
      ? (item.children.find((child) => isElement(child, "p")) as Element)
      : item;
    const at = holder.children.findIndex((child) => isElement(child, "input"));
    return at < 0 ? null : { holder, at };
  });
  if (!boxes.some(Boolean)) return false;
  const key = checklistKey(undefined, items.map((item) => firstLine(item)));
  boxes.forEach((box, index) => {
    if (!box) return;
    const input = box.holder.children[box.at] as Element;
    const done = input.properties.checked !== undefined && input.properties.checked !== false;
    box.holder.children[box.at] = {
      type: "element",
      tagName: "reply-check",
      properties: {
        dataKey: key,
        dataIndex: String(index),
        dataDone: done ? "true" : "false",
        dataLabel: firstLine(items[index]!).slice(0, 120),
      },
      children: [],
    };
  });
  return true;
}

function visit(parent: Parent, questions: readonly ReplyQuestion[], number?: string): boolean {
  let marked = false;
  const lists: [number, Element][] = [];
  let index = -1;
  for (const child of [...parent.children]) {
    index += 1;
    if (!isElement(child) || child.tagName === "pre" || child.tagName === "code") continue;
    let own = false;
    if (child.tagName === "ul" || child.tagName === "ol") {
      own = markChecks(child);
      if (questions.length) own = markOptionList(child, questions, number) || own;
      if (child.tagName === "ol") {
        let at = Number(child.properties.start ?? 1);
        for (const item of child.children) {
          if (!isElement(item, "li")) continue;
          if (visitLine(item, questions, String(at))) own = true;
          at += 1;
        }
        if (own) flag(child);
        marked ||= own;
        continue;
      }
    }
    if (visitLine(child, questions, number, (list) => lists.push([index + lists.length + 1, list])))
      own = true;
    if (own) flag(child);
    marked ||= own;
  }
  for (const [at, list] of lists) parent.children.splice(at, 0, list);
  return marked || lists.length > 0;
}

/** One element: its option lines, its labels, then everything inside it. */
function visitLine(
  element: Element,
  questions: readonly ReplyQuestion[],
  number?: string,
  after?: (list: Element) => void,
): boolean {
  let marked = false;
  if (questions.length && (element.tagName === "p" || element.tagName === "li")) {
    const list = markOptionLines(element, questions, number);
    if (list) {
      marked = true;
      if (element.tagName === "p" && after) after(list);
      else element.children.push(list);
      visit(list, []);
    }
  }
  if (LINES.has(element.tagName) || element.tagName === "reply-option")
    marked = markLabels(element) || marked;
  marked = visit(element, questions, number) || marked;
  if (marked) flag(element);
  return marked;
}

function flag(element: Element): void {
  if (element.tagName.startsWith("reply-")) return;
  const classes = element.properties.className;
  const list = Array.isArray(classes) ? classes : classes ? [String(classes)] : [];
  if (!list.includes(MARKED)) element.properties.className = [...list, MARKED];
}

export function rehypeReplyMarks(questions: readonly ReplyQuestion[]) {
  return (tree: Root): void => void visit(tree, questions);
}
