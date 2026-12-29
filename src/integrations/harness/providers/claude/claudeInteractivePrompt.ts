type InputPart = { text: string; pasted: boolean };

/** Separates a prompt from the attachment paths Interactive appends to it. */
export const INTERACTIVE_ATTACHMENTS_HEADER =
  "\n\nRead these attached files using your tools:\n";

/** Control characters the native input refuses; tab and line feed pass. */
export const CONTROL_CHARS = /[\x00-\x08\x0b-\x1f\x7f]/;
const CONTROL_CHARS_ALL = new RegExp(CONTROL_CHARS.source, "g");

/** Fork (L-489): the text without stray control bytes (a pasted error's raw code). */
export function withoutControlChars(text: string): string {
  return text.replace(CONTROL_CHARS_ALL, "");
}

/**
 * Fork (L-410): context notes (Browser page feedback, picks and the like) are
 * text, not files. Interactive pastes them after the prompt, each in its own
 * tag, instead of handing them to the attachment saver, which takes only
 * images, PDFs and text files and rejected the whole turn.
 */
export const INTERACTIVE_NOTE_OPEN = "\n\n<attached_note name=";

/** The prompt's notes as Interactive pastes them; empty when there are none. */
export function interactiveNotesText(
  notes: readonly { name: string; text?: string }[],
): string {
  return notes
    .filter((note) => note.text != null)
    .map((note) => {
      // The native input takes no control characters, and pasted tabs become
      // four spaces there; match that so delivery can still be confirmed.
      const body = (note.text ?? "")
        .replace(/\r\n?/g, "\n")
        .replace(/\t/g, "    ")
        .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, "")
        .trim();
      return `${INTERACTIVE_NOTE_OPEN}${JSON.stringify(note.name)}>\n${body}\n</attached_note>`;
    })
    .join("");
}

/**
 * Interactive types a prompt's first letter and pastes the rest; the native
 * transcript then stores it folded: `T\n\n<pasted_content id="x">\nhis is…\n</pasted_content id="x">`.
 * Return the prompt as sent. Only that exact single-fold shape is unfolded.
 */
export function unfoldInteractivePaste(text: string): string {
  const folded =
    /^([^<]{0,8}?)\n{0,2}<pasted_content id="([A-Za-z0-9_-]{1,64})">\n([\s\S]*?)\n?<\/pasted_content(?: id="\2")?>\s*$/.exec(
      text,
    );
  return folded ? folded[1] + folded[3] : text;
}

/** Mirror interactive_delivery::paste_payload without changing the submitted text. */
function inputParts(text: string): InputPart[] {
  const offset = text.search(/[\p{Alphabetic}\p{Number}]/u);
  if (offset < 0) return [{ text, pasted: true }];
  const end = offset + String.fromCodePoint(text.codePointAt(offset)!).length;
  return [
    { text: text.slice(0, offset), pasted: true },
    { text: text.slice(offset, end), pasted: false },
    { text: text.slice(end), pasted: true },
  ].filter((part) => part.text.length > 0);
}

function partEnds(actual: string, from: number, part: InputPart): number[] {
  const ends: number[] = [];
  if (actual.startsWith(part.text, from)) ends.push(from + part.text.length);
  if (!part.pasted) return ends;
  // Claude can put blank-line separators around a folded paste. Match the
  // expected body verbatim, including literal user markup; never strip tags
  // globally or accept a truncated/changed native prompt.
  for (const separator of ["", "\n", "\n\n"]) {
    if (!actual.startsWith(separator, from)) continue;
    const start = from + separator.length;
    const header = /^<pasted_content id="([A-Za-z0-9_-]{1,64})">\n/.exec(
      actual.slice(start, start + 100),
    );
    if (!header) continue;
    const body = start + header[0].length;
    const close = body + part.text.length;
    if (!actual.startsWith(part.text, body)) continue;
    // The native CLI repeats the opening ID in its closing tag. A paste
    // ending in a newline already supplies the delimiter before that tag.
    // Retain the earlier plain-tag representation without weakening the body
    // comparison or accepting a mismatched closing ID.
    const closings = [
      `${part.text.endsWith("\n") ? "" : "\n"}</pasted_content id="${header[1]}">`,
      "\n</pasted_content>",
    ];
    for (const closing of closings) {
      if (!actual.startsWith(closing, close)) continue;
      const end = close + closing.length;
      for (const trailing of ["", "\n", "\n\n"])
        if (actual.startsWith(trailing, end)) ends.push(end + trailing.length);
    }
  }
  return ends;
}

function matchesParts(actual: string, parts: InputPart[]): boolean {
  let positions = new Set([0]);
  for (const part of parts) {
    const next = new Set<number>();
    for (const from of positions)
      for (const end of partEnds(actual, from, part)) next.add(end);
    if (!next.size) return false;
    positions = next;
  }
  return positions.has(actual.length);
}

/** Confirm only the exact prompt or Claude's equivalent of our known paste parts. */
export function interactivePromptMatches(
  expected: string,
  actual: unknown,
): boolean {
  if (typeof actual !== "string") return false;
  if (actual === expected) return true;
  if (!expected || expected === "/compact") return false;
  return matchesParts(actual, inputParts(expected));
}

/** A pasted image path, quoted or not: Claude replaces it with "[Image #N]". */
const IMAGE_PATH =
  /(["'`]?)(?:file:\/\/\/)?(?:[A-Za-z]:[\\/]|[\\/~])[^\r\n"'`<>|?*]*?\.(?:png|jpe?g|gif|webp|bmp)\1/gi;

/** The words of a prompt, without what Claude changes in its prompt box. */
function promptWords(text: string): string {
  return text
    .replace(/<\/?pasted_content(?: id="[A-Za-z0-9_-]{1,64}")?>/g, "")
    .replace(/\[Image #\d+\]/g, "")
    .replace(IMAGE_PATH, "")
    .replace(/[\s\p{Cf}]+/gu, "");
}

/**
 * Fork (L-584): the prompt as sent, except for what Claude rewrites while it is
 * pasted: image paths become "[Image #N]" and can land in the middle of the
 * text ("a[Image #1] lso, remove those"), and invisible characters go missing.
 * Every word must still be there, in order, so this is our message arriving and
 * not other input. Without it the chat was locked while Claude was answering.
 */
export function interactivePromptRewritten(
  expected: string,
  actual: unknown,
): boolean {
  if (typeof actual !== "string" || !expected || expected === "/compact")
    return false;
  const sent = promptWords(expected);
  const got = promptWords(actual);
  // Only images: at least one has to have arrived.
  if (!sent) return !got && /\[Image #\d+\]/.test(actual);
  if (got === sent) return true;
  // The one letter typed outside the paste, doubled or lost (see below).
  const at = sent.search(/[\p{Alphabetic}\p{Number}]/u);
  if (at < 0) return false;
  const letter = String.fromCodePoint(sent.codePointAt(at)!);
  const before = sent.slice(0, at);
  const after = sent.slice(at + letter.length);
  return (
    got === before + letter + letter + after ||
    (!!after && got === before + after)
  );
}

/**
 * The prompt as sent except for its one typed letter: doubled (the letter
 * landed, then a repaste after a dropped paste typed it again) or missing (a
 * repaste sends only the pasted parts). Only our own delivery explains either,
 * so this counts as delivered instead of "different input" (fork, L-187).
 * Every pasted part must still match exactly.
 */
export function interactivePromptNearlyMatches(
  expected: string,
  actual: unknown,
): boolean {
  if (typeof actual !== "string" || !expected || expected === "/compact")
    return false;
  const parts = inputParts(expected);
  const typed = parts.findIndex((part) => !part.pasted);
  if (typed < 0) return false;
  const letter = parts[typed].text;
  const before = parts.slice(0, typed);
  const after = parts.slice(typed + 1);
  const pasted = [...before, ...after];
  const variants: InputPart[][] = [
    [...before, { text: letter + letter, pasted: false }, ...after],
    pasted,
  ];
  // Two adjacent pastes may reach Claude as one.
  if (pasted.length === 2)
    variants.push([{ text: pasted[0].text + pasted[1].text, pasted: true }]);
  return variants.some(
    (variant) => variant.length > 0 && matchesParts(actual, variant),
  );
}
