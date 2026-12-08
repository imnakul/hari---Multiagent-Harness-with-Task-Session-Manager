/**
 * Fork (Hari, L-489): the names that builds released under the app's former
 * name stored, and how they map to Hari's. Used once, to bring localStorage
 * from such a build over (see `importLegacyStorage.ts`).
 *
 * This file and `src-tauri/src/legacy_import.rs` are the only places in the
 * code that know the former names; both follow the same rules, listed in
 * `monocode2harimigration.md` at the repository root.
 */

/** Literal renames applied before the word rules (most specific first). */
const LITERALS: ReadonlyArray<readonly [string, string]> = [
  ["com.hardbeat920.monocode-mobile", "com.nakulsrivastava.hari.phone"],
  ["com.hardbeat920.monocodemobile", "com.nakulsrivastava.hari.phone"],
  ["com.monocode.", "com.nakulsrivastava.hari."],
  ["railmonospinnedchange", "railsakhaspinnedchange"],
  ["monoartifact", "sakhaartifact"],
  ["--mono-", "--sakha-"],
];

/** Text right before "mono" that makes it a font name, not the agent name. */
const FONT_BEFORE =
  /(?:font|system|sf|taste|geist|jetbrains|reddit|cascadia|ui)[-_]$|--$|(?:Font|Reddit|Geist|Cascadia|SF|Liberation|Roboto|Ubuntu|Sans|Plex|Fira|Space|Noto|Source|Courier|DejaVu|Nerd|JetBrains|IBM|Menlo) $/i;
const FONT_IDENT_BEFORE = /(?:JetBrains|SF|Geist|Cascadia|Fira|Roboto)$/;

const isLower = (c: string | undefined): boolean =>
  c !== undefined && /[a-z]/.test(c);
const isLetter = (c: string | undefined): boolean =>
  c !== undefined && /[A-Za-z]/.test(c);
const isAlnum = (c: string | undefined): boolean =>
  c !== undefined && /[A-Za-z0-9]/.test(c);

function renameBrand(text: string): string {
  return text.replace(/monocode(?![xX])/gi, (word: string): string => {
    if (word === "MONOCODE") return "HARI";
    return word.startsWith("M") ? "Hari" : "hari";
  });
}

function renameAgent(text: string): string {
  let out = "";
  let last = 0;
  const pattern = /mono/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    const index = match.index;
    const word = match[0];
    const kind =
      word === "mono" ? "lower" : word === "Mono" ? "title" : word === "MONO" ? "upper" : null;
    if (!kind) continue;
    const before = text[index - 1];
    const next = text[index + 4];
    const next2 = text[index + 5];
    const okBefore =
      kind === "title"
        ? !isAlnum(before) || isLower(before) || /[0-9]/.test(before ?? "")
        : !isAlnum(before);
    if (!okBefore) continue;
    let plural = false;
    if (kind === "upper") {
      if (next === "S" && !isLetter(next2)) plural = true;
      else if (isLetter(next)) continue;
    } else if (next === "s" && !isLower(next2)) plural = true;
    else if (isLower(next)) continue;
    const prefix = text.slice(Math.max(0, index - 16), index);
    if (FONT_BEFORE.test(prefix)) continue;
    if (kind === "title" && FONT_IDENT_BEFORE.test(prefix)) continue;
    const replacement = kind === "upper" ? "SAKHA" : kind === "title" ? "Sakha" : "sakha";
    out += text.slice(last, index) + replacement + (plural ? (kind === "upper" ? "S" : "s") : "");
    last = index + 4 + (plural ? 1 : 0);
    pattern.lastIndex = last;
  }
  return out + text.slice(last);
}

/**
 * Renames the former brand to Hari and the former agent name to Sakha, by
 * word, leaving font names and words such as "monospace" alone.
 */
export function renameLegacyName(text: string): string {
  if (!text.toLowerCase().includes("mono")) return text;
  let out = text;
  for (const [from, to] of LITERALS) out = out.split(from).join(to);
  return renameAgent(renameBrand(out));
}

/** True for a value that is one name or id, not text or a path. */
export function isLegacyToken(text: string): boolean {
  return text.length > 0 && text.length <= 200 && /^[A-Za-z0-9_.:$@#+=-]+$/.test(text);
}

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

function renameJson(value: Json): Json {
  if (typeof value === "string") return renameLegacyValue(value);
  if (Array.isArray(value)) return value.map(renameJson);
  if (value && typeof value === "object") {
    const next: { [key: string]: Json } = {};
    for (const [key, item] of Object.entries(value)) {
      const renamed = isLegacyToken(key) ? renameLegacyName(key) : key;
      // A key already in its new form wins over a renamed one.
      if (!(renamed in next) || renamed === key) next[renamed] = renameJson(item);
    }
    return next;
  }
  return value;
}

/**
 * Rewrites a stored value: JSON is rewritten inside (keys and single-token
 * values); a single name or id is renamed; free text is left as it is.
 */
export function renameLegacyValue(text: string): string {
  if (!text.toLowerCase().includes("mono")) return text;
  const trimmed = text.trimStart();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(text) as Json;
      const next = JSON.stringify(renameJson(parsed));
      return next === JSON.stringify(parsed) ? text : next;
    } catch {
      return text;
    }
  }
  return isLegacyToken(text) ? renameLegacyName(text) : text;
}
