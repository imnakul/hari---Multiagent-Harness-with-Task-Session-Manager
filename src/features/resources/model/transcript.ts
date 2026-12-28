import { clock } from "./resourceModel";

/**
 * Turns a video's subtitles (WebVTT) into text to read (fork, L-581):
 * paragraphs of about a minute, each with its time.
 */

type Line = { at: number; text: string };

const PARAGRAPH_S = 60;
/** Without punctuation (most automatic subtitles) a paragraph ends here. */
const LONGEST_S = 90;
const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&nbsp;": " ",
  "&quot;": '"',
  "&lrm;": "",
  "&rlm;": "",
};

function plainEntity(entity: string): string {
  const code = /^&#(x[\da-f]{1,6}|\d{1,7});$/i.exec(entity)?.[1];
  if (!code) return ENTITIES[entity] ?? entity;
  const point = /^x/i.test(code) ? parseInt(code.slice(1), 16) : Number(code);
  return point <= 0x10ffff ? String.fromCodePoint(point) : "";
}

function secondsOf(time: string): number {
  return time.split(":").reduce((total, part) => total * 60 + Number(part), 0);
}

function linesOf(vtt: string): Line[] {
  const lines: Line[] = [];
  for (const block of vtt.replace(/\r\n?/g, "\n").split(/\n{2,}/)) {
    const rows = block.split("\n");
    const timing = rows.findIndex((row) => row.includes("-->"));
    const start = /^\s*([\d:.]+)\s+-->/.exec(rows[timing] ?? "")?.[1];
    if (!start) continue;
    const at = secondsOf(start);
    for (const row of rows.slice(timing + 1)) {
      const text = row
        .replace(/<[^>]*>/g, "")
        .replace(/&#?\w+;/g, plainEntity)
        .replace(/\s+/g, " ")
        .trim();
      // Automatic subtitles roll: each line comes again above the next one.
      if (text && !lines.slice(-2).some((line) => line.text === text)) lines.push({ at, text });
    }
  }
  return lines;
}

/** Plain words as Markdown that shows the same words. */
export function plainMarkdown(text: string): string {
  return text
    .replace(/https?:\/\/\S+|[\\`*_[\]<>]/g, (part) => (part.length > 1 ? part : `\\${part}`))
    .replace(/^(\s*)([#+-])/gm, "$1\\$2")
    .replace(/^(\s*\d+)([.)])(?=\s)/gm, "$1\\$2");
}

/** The transcript as Markdown; empty when the subtitles have no words. */
export function transcriptOf(vtt: string): string {
  const paragraphs: { at: number; texts: string[] }[] = [];
  for (const { at, text } of linesOf(vtt)) {
    const last = paragraphs.at(-1);
    const length = last ? at - last.at : 0;
    const ended = /[.!?…।]["”’)]?$/.test(last?.texts.at(-1) ?? "");
    if (!last || length > LONGEST_S || (length > PARAGRAPH_S && ended)) paragraphs.push({ at, texts: [text] });
    else last.texts.push(text);
  }
  return paragraphs.map(({ at, texts }) => `**${clock(at)}** ${plainMarkdown(texts.join(" "))}`).join("\n\n");
}
