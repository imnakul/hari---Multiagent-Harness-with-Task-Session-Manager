/**
 * Claude's own numbered menus ("Resume from summary / Resume full session"),
 * read from its terminal screen so the chat can ask the same question.
 */
export type NativeMenu = {
  /** The text above the choices. */
  prompt: string;
  options: { label: string; description?: string }[];
  /** Where Claude's `❯` pointer is. */
  selected: number;
};

const FRAME = /[─━═]{8}/;
const NUMBERED = /^(\d)[.)]\s+(\S.*)$/;
/** Choices recognized without numbers: Claude's question about a long, old chat. */
const RESUME_CHOICE = /^resume (?:from summary|full session)/i;
/** Rows of a conversation, not of a menu's own text. */
const CONVERSATION = /^\s*[●⏺⎿❯>]/;
const MAX_PROMPT_ROWS = 8;
/** A menu ends its screen; only its key hints may follow the choices. */
const MAX_ROWS_AFTER = 3;

type Row = { column: number; text: string; pointed: boolean };

function choiceRow(line: string): Row {
  const lead = /^\s*(?:❯\s*)?/.exec(line)?.[0] ?? "";
  return {
    column: lead.length,
    text: line.slice(lead.length).trim(),
    pointed: lead.includes("❯"),
  };
}

/** The one menu on this screen, or null when that is not certain. */
export function readNativeMenu(lines: readonly string[]): NativeMenu | null {
  const pointers = lines.flatMap((line, row) =>
    /^\s*❯\s*\S/.test(line) ? [row] : [],
  );
  // An earlier message in the conversation has the same pointer; the menu is last.
  const pointer = pointers[pointers.length - 1];
  if (pointer === undefined) return null;
  const { column, text } = choiceRow(lines[pointer]);
  const numbered = NUMBERED.test(text);

  // The rows around the pointer: choices start in its column, their
  // descriptions further in. A blank row may separate two choices.
  const rowAt = (row: number): Row | null => {
    const line = lines[row];
    if (line === undefined || !line.trim() || FRAME.test(line)) return null;
    const found = choiceRow(line);
    return found.column >= column ? found : null;
  };
  const isChoice = (row: Row | null): boolean =>
    !!row && row.column === column && (!numbered || NUMBERED.test(row.text));
  const blockEnd = (from: number, step: 1 | -1): number => {
    let end = from;
    while (rowAt(end + step)) end += step;
    // Past one blank row, only a group with a numbered choice is still the menu.
    let next = end + step;
    let more = false;
    while (numbered && rowAt(next + step)) {
      next += step;
      more ||= isChoice(rowAt(next));
    }
    return more ? blockEnd(next, step) : end;
  };
  const first = blockEnd(pointer, -1);
  const last = blockEnd(pointer, 1);

  const options: NativeMenu["options"] = [];
  let selected = -1;
  let top = -1;
  for (let row = first; row <= last; row++) {
    const found = rowAt(row);
    if (!found) continue;
    if (isChoice(found)) {
      const number = NUMBERED.exec(found.text);
      if (number && Number(number[1]) !== options.length + 1) return null;
      if (found.pointed) selected = options.length;
      if (top < 0) top = row;
      options.push({ label: number ? number[2] : found.text });
      continue;
    }
    const option = options[options.length - 1];
    // Text above the first choice belongs to the question.
    if (!option) continue;
    option.description = [option.description, found.text]
      .filter(Boolean)
      .join(" ");
  }
  if (options.length < 2 || selected < 0) return null;
  if (!numbered && !options.some((option) => RESUME_CHOICE.test(option.label)))
    return null;
  const after = lines.slice(last + 1).filter((line) => line.trim());
  if (after.length > MAX_ROWS_AFTER || after.some((line) => FRAME.test(line)))
    return null;

  const prompt: string[] = [];
  for (let row = top - 1; row >= Math.max(0, top - MAX_PROMPT_ROWS); row--) {
    if (FRAME.test(lines[row]) || CONVERSATION.test(lines[row])) break;
    if (lines[row].trim()) prompt.unshift(lines[row].trim());
  }
  return {
    prompt: prompt.join(" ") || "Claude is asking how to continue.",
    options,
    selected,
  };
}

/** Whether both are the same question; the pointer may have moved. */
export function sameNativeMenu(
  a: NativeMenu | null,
  b: NativeMenu | null,
): boolean {
  return (
    !!a &&
    !!b &&
    a.options.length === b.options.length &&
    a.options.every((option, index) => option.label === b.options[index].label)
  );
}
