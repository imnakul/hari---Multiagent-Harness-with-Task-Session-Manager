/**
 * Local autocomplete for the composer (fork, L-528). Pure: ranks ways to
 * finish what the owner is typing from what this computer already has,
 * with no AI call. The first suggestion is the grey ghost text.
 */

export type SuggestionSource =
  | "history"
  | "saved"
  | "glossary"
  | "file"
  | "chat";

export type Suggestion = {
  /** Text appended at the end of the draft when accepted. */
  completion: string;
  source: SuggestionSource;
};

export type AutocompleteSources = {
  /** Sent prompts, newest first: this chat's, then this computer's. */
  history: readonly string[];
  /** Saved prompt bodies (L-60). */
  saved: readonly string[];
  /** Glossary lines, `term = meaning`. */
  glossary: readonly string[];
  /** Project-relative file paths. */
  files: readonly string[];
  /**
   * This chat's recent replies, newest first (L-539): the words and names
   * the conversation is using right now.
   */
  chat: readonly string[];
};

export const EMPTY_SOURCES: AutocompleteSources = {
  history: [],
  saved: [],
  glossary: [],
  files: [],
  chat: [],
};

/** Shorter lines than this get no suggestions: too little to go on. */
export const MIN_LINE_CHARS = 3;
const MAX_COMPLETION_CHARS = 120;
const MAX_PHRASE_WORDS = 8;
const PHRASE_WORDS = [4, 3, 2] as const;
const MIN_WORD_CHARS = 2;
const VOCAB_MIN_CHARS = 5;
const DEFAULT_LIMIT = 3;

function currentLine(text: string): string {
  return text.slice(text.lastIndexOf("\n") + 1);
}

/** Up to the end of the sentence, at most `MAX_COMPLETION_CHARS` on a word edge. */
function clipCompletion(rest: string): string {
  const firstLine = rest.split("\n")[0] ?? "";
  const sentence = /^(.*?[.!?])(?=\s|$)/.exec(firstLine);
  let clipped = sentence ? sentence[1]! : firstLine;
  if (clipped.length > MAX_COMPLETION_CHARS) {
    const cut = clipped.slice(0, MAX_COMPLETION_CHARS);
    const edge = cut.lastIndexOf(" ");
    clipped = edge > 20 ? cut.slice(0, edge) : cut;
  }
  return clipped.trimEnd();
}

/** The next few words, stopping at a comma, sentence end or line end. */
function clipPhrase(rest: string): string {
  const firstLine = rest.split("\n")[0] ?? "";
  const stop = /[,;:.!?]/.exec(firstLine);
  const upTo = stop ? firstLine.slice(0, stop.index + 1) : firstLine;
  const words = upTo.match(/^\s*\S+(?:\s+\S+)*/)?.[0] ?? "";
  const leading = /^\s*/.exec(words)?.[0] ?? "";
  const kept = words.trim().split(/\s+/).slice(0, MAX_PHRASE_WORDS).join(" ");
  return kept ? `${leading}${kept}` : "";
}

function isWordBoundary(text: string, index: number): boolean {
  return index === 0 || /[\s([{"'`]/.test(text[index - 1] ?? "");
}

/** A whole line of an earlier prompt that starts with what is typed. */
function linePrefixMatches(line: string, prompts: readonly string[]): string[] {
  const typed = line.toLowerCase();
  const found: string[] = [];
  for (const prompt of prompts) {
    for (const candidate of prompt.split("\n")) {
      if (candidate.length <= line.length) continue;
      if (!candidate.toLowerCase().startsWith(typed)) continue;
      const completion = clipCompletion(candidate.slice(line.length));
      if (completion.trim()) found.push(completion);
    }
  }
  return found;
}

/** The last few typed words found inside an earlier prompt: what came next. */
function phraseMatches(line: string, prompts: readonly string[]): string[] {
  const endsWithSpace = /\s$/.test(line);
  const words = line.trim().split(/\s+/).filter(Boolean);
  const found: string[] = [];
  for (const count of PHRASE_WORDS) {
    if (words.length < count) continue;
    const query = `${words.slice(-count).join(" ").toLowerCase()}${endsWithSpace ? " " : ""}`;
    for (const prompt of prompts) {
      const lower = prompt.toLowerCase();
      let index = lower.indexOf(query);
      while (index >= 0) {
        if (isWordBoundary(lower, index)) {
          const rest = prompt.slice(index + query.length);
          const completion = clipPhrase(rest);
          // A partial last word must be finished, not skipped over.
          const continues = endsWithSpace || !/^\s/.test(rest);
          if (completion.trim() && continues) found.push(completion);
          break;
        }
        index = lower.indexOf(query, index + 1);
      }
    }
    if (found.length > 0) break;
  }
  return found;
}

function glossaryTerms(lines: readonly string[]): string[] {
  return lines
    .map((line) => (line.split(/\s*[=:—–]\s*/)[0] ?? "").trim())
    .filter((term) => term.length > 1);
}

function vocabulary(prompts: readonly string[]): string[] {
  const seen = new Set<string>();
  const words: string[] = [];
  for (const prompt of prompts) {
    for (const word of prompt.match(/[A-Za-z][\w-]*/g) ?? []) {
      const key = word.toLowerCase();
      if (word.length < VOCAB_MIN_CHARS || seen.has(key)) continue;
      seen.add(key);
      words.push(word);
    }
  }
  return words;
}

/** Names quoted as code in replies (`useThing`, `src/a.ts`): no spaces. */
function codeTerms(texts: readonly string[]): string[] {
  const seen = new Set<string>();
  const terms: string[] = [];
  for (const text of texts) {
    for (const match of text.matchAll(/`([^`\s]{3,80})`/g)) {
      const term = match[1]!;
      const key = term.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      terms.push(term);
    }
  }
  return terms;
}

/** Finish the word being typed from a list, keeping what was typed. */
function finishWord(partial: string, options: readonly string[]): string[] {
  const lower = partial.toLowerCase();
  return options
    .filter(
      (option) =>
        option.length > partial.length &&
        option.toLowerCase().startsWith(lower),
    )
    .map((option) => option.slice(partial.length));
}

function finishFile(partial: string, files: readonly string[]): string[] {
  const lower = partial.toLowerCase();
  const found: string[] = [];
  for (const file of files) {
    const path = file.replace(/\\/g, "/");
    if (path.length > partial.length && path.toLowerCase().startsWith(lower)) {
      found.push(path.slice(partial.length));
      continue;
    }
    // Without a slash, the file name alone is finished.
    const name = path.slice(path.lastIndexOf("/") + 1);
    if (
      !partial.includes("/") &&
      name.length > partial.length &&
      name.toLowerCase().startsWith(lower)
    )
      found.push(name.slice(partial.length));
  }
  return found;
}

/**
 * Ways to finish `text`, best first. Call only with the caret at the end of
 * the text; the first one is the ghost text.
 */
export function suggestCompletions(
  text: string,
  sources: AutocompleteSources,
  limit = DEFAULT_LIMIT,
): Suggestion[] {
  const line = currentLine(text);
  if (line.trim().length < MIN_LINE_CHARS) return [];
  const results: Suggestion[] = [];
  const seen = new Set<string>();
  const add = (completions: readonly string[], source: SuggestionSource) => {
    for (const completion of completions) {
      if (results.length >= limit) return;
      const key = completion.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      results.push({ completion, source });
    }
  };

  add(linePrefixMatches(line, sources.history), "history");
  add(linePrefixMatches(line, sources.saved), "saved");
  add(phraseMatches(line, sources.history), "history");
  add(phraseMatches(line, sources.saved), "saved");
  add(phraseMatches(line, sources.chat), "chat");

  const partial = /(?:^|\s)(\S+)$/.exec(line)?.[1] ?? "";
  if (partial.length >= MIN_WORD_CHARS) {
    add(finishWord(partial, glossaryTerms(sources.glossary)), "glossary");
    add(finishWord(partial, codeTerms(sources.chat)), "chat");
    add(finishWord(partial, vocabulary(sources.chat)), "chat");
    add(finishFile(partial, sources.files), "file");
    add(finishWord(partial, vocabulary(sources.history)), "history");
  }
  return results;
}
