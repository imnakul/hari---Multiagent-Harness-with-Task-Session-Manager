/**
 * Fork (L-274): what Aside's "Ask Aside" panel sends to MonoCode's local
 * OpenAI-compatible endpoint, read without trusting it.
 *
 * Aside resends the whole chat on every request and names no conversation, so
 * each request is classified here: the chat-title and memory-extraction
 * requests are answered without a CLI, and a turn yields the newest user text
 * plus what MonoCode needs to find or rebuild the session it belongs to.
 */

export type AsideRole = "system" | "developer" | "user" | "assistant" | "tool";

export type AsideMessage = {
  role: AsideRole;
  text: string;
  /** The message carried an image. */
  hasImage: boolean;
  /** Inline images as data URLs (`data:image/png;base64,…`). */
  images: string[];
};

export type AsideRequest = {
  model: string;
  stream: boolean;
  /** Aside's Reasoning menu choice, already mapped through `thinkingLevelMap`. */
  effort?: string;
  messages: AsideMessage[];
  toolCount: number;
  maxTokens?: number;
};

export type AsideExchange = { role: "user" | "assistant"; text: string };

export type AsideWork =
  | { kind: "title"; title: string }
  | { kind: "memory" }
  /** Aside's background pass that tidies its memories; nothing to change. */
  | { kind: "dream" }
  | {
      kind: "turn";
      /** Every real user text in order, the newest last; keys the conversation. */
      texts: string[];
      /** The user texts before this turn; keys the session it continues. */
      priorTexts: string[];
      /** The newest user text. */
      text: string;
      /** The page Aside has open (its newest note), without the side-panel guide. */
      page: string;
      /** Aside's side-panel instructions; a new session needs them once. */
      guide: string;
      /** This turn brought a page note that differs from the one before it. */
      pageChanged: boolean;
      /** Files this turn attached, as Aside names them (`./attachments/…`). */
      files: string[];
      /** Inline images this turn carried, as data URLs. */
      images: string[];
      /** Earlier user and assistant texts, oldest first. */
      exchanges: AsideExchange[];
      /**
       * Sent from Aside's side panel with the open tab. A chat started by
       * `aside exec` (an agent delegating to Aside) has no such note.
       */
      fromPanel: boolean;
    }
  | { kind: "unsupported"; message: string };

const ROLES: readonly AsideRole[] = ["system", "developer", "user", "assistant", "tool"];
const MAX_MESSAGES = 5_000;
const PAGE_NOTE = "<system_message>";
const MEMORIES = "<recalled_memories>";
const MEMORY_TASK = "You are now acting as the memory extraction subagent";
const TITLE_TASK = "You name conversations";
const DREAM_TASK = "You are Aside's memory dreaming pass";
const DREAM_SESSION = "aside:aux:memory-dream";
const PANEL_NOTE = "You're being opened as a sidepanel";
/** Aside asks for a title with a tiny budget and no tools. */
const TITLE_MAX_TOKENS = 256;
const MAX_PROMPT = 100_000;
const MAX_HISTORY = 20_000;
const MAX_IMAGES = 10;
const FILES_NOTE = "User attached the following files:";
const GUIDE_BLOCK = /<sidepanel_instructions>[\s\S]*?<\/sidepanel_instructions>/g;
const PAGE_PART = /<aside_page>\n?([\s\S]*?)\n?<\/aside_page>\s*$/;
const HISTORY_PART = /^Earlier in this Aside chat:\s*<aside_history>[\s\S]*?<\/aside_history>\s*/;
const PAGE_TAB = /title="([^"]*)"\s+url="([^"]*)"/;
const MAX_NOTE = 2_000;

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? // A non-array object; TypeScript cannot narrow `object` to an index signature.
      (value as Record<string, unknown>)
    : undefined;
}

/** An inline image's data URL, from OpenAI's `image_url` or a bare `image` part. */
function imageData(entry: Record<string, unknown>): string | undefined {
  const url =
    typeof entry.image_url === "string" ? entry.image_url : record(entry.image_url)?.url;
  if (typeof url === "string" && /^data:image\/[\w.+-]+;base64,/.test(url)) return url;
  if (typeof entry.data === "string" && typeof entry.mimeType === "string")
    return `data:${entry.mimeType};base64,${entry.data}`;
  return undefined;
}

function readContent(content: unknown): Omit<AsideMessage, "role"> {
  if (typeof content === "string") return { text: content, hasImage: false, images: [] };
  if (!Array.isArray(content)) return { text: "", hasImage: false, images: [] };
  let hasImage = false;
  const parts: string[] = [];
  const images: string[] = [];
  for (const part of content) {
    const entry = record(part);
    if (!entry) continue;
    if (entry.type === "text" && typeof entry.text === "string") parts.push(entry.text);
    else if (entry.type === "image_url" || entry.type === "image") {
      hasImage = true;
      const data = imageData(entry);
      if (data && images.length < MAX_IMAGES) images.push(data);
    }
  }
  return { text: parts.join("\n"), hasImage, images };
}

/**
 * The request as far as MonoCode uses it.
 * @throws Error with a message Aside can show when the body is malformed.
 */
export function parseAsideRequest(body: unknown): AsideRequest {
  const root = record(body);
  if (!root) throw new Error("Expected a JSON object");
  if (typeof root.model !== "string" || !root.model || root.model.length > 300)
    throw new Error("Missing model");
  if (!Array.isArray(root.messages) || root.messages.length === 0)
    throw new Error("Missing messages");
  if (root.messages.length > MAX_MESSAGES) throw new Error("The chat is too long");
  const messages = root.messages.map((raw): AsideMessage => {
    const entry = record(raw);
    const role = ROLES.find((candidate) => candidate === entry?.role);
    if (!entry || !role) throw new Error("Unknown message role");
    return { role, ...readContent(entry.content) };
  });
  const maxTokens = [root.max_completion_tokens, root.max_tokens].find(
    (value): value is number => typeof value === "number" && Number.isFinite(value),
  );
  return {
    model: root.model,
    stream: root.stream === true,
    ...(typeof root.reasoning_effort === "string" && root.reasoning_effort.length <= 32
      ? { effort: root.reasoning_effort }
      : {}),
    messages,
    toolCount: Array.isArray(root.tools) ? root.tools.length : 0,
    ...(maxTokens === undefined ? {} : { maxTokens }),
  };
}

const isNote = (message: AsideMessage): boolean =>
  message.role === "user" && message.text.trimStart().startsWith(PAGE_NOTE);
const isMemories = (message: AsideMessage): boolean =>
  message.role === "user" && message.text.trimStart().startsWith(MEMORIES);
const isUserText = (message: AsideMessage): boolean =>
  message.role === "user" && !isNote(message) && !isMemories(message);

function stripNote(text: string): string {
  return text.replace(/<\/?system_message>/g, "").trim();
}

const isFilesNote = (message: AsideMessage): boolean =>
  isNote(message) && stripNote(message.text).startsWith(FILES_NOTE);
const isPageNote = (message: AsideMessage): boolean => isNote(message) && !isFilesNote(message);

/** A page note split into the page itself and Aside's side-panel instructions. */
function splitPage(note: string): { page: string; guide: string } {
  const text = stripNote(note);
  const guide = (text.match(GUIDE_BLOCK) ?? []).join("\n");
  const page = text
    .replace(GUIDE_BLOCK, "")
    .split("\n")
    .filter((line) => !line.includes(PANEL_NOTE))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { page: page.slice(0, MAX_NOTE), guide: guide.slice(0, MAX_NOTE) };
}

/** The `./attachments/…` paths a files note lists. */
function notedFiles(note: string): string[] {
  return [...stripNote(note).matchAll(/^\s*\d+\.\s*File:\s*"([^"\n]+)"/gm)]
    .map((match) => match[1])
    .slice(0, MAX_IMAGES);
}

/** A short title from the user's first words, as Aside's titler would give. */
export function asideTitle(text: string): string {
  const words = text
    .replace(/<[^>]*>/g, " ")
    .replace(/[\r\n]+/g, " ")
    .split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter(Boolean)
    .slice(0, 6);
  const title = words.join(" ").slice(0, 60).trim();
  return title ? title[0].toUpperCase() + title.slice(1) : "New chat";
}

function keepEnd(text: string, limit: number): string {
  return text.length <= limit ? text : `…${text.slice(text.length - limit)}`;
}

/**
 * @param session Aside's own chat ID from its `x-session-affinity` header,
 * when the model asks for it; background passes are named `aside:aux:…`.
 */
export function classifyAsideRequest(request: AsideRequest, session?: string): AsideWork {
  const { messages } = request;
  const system = messages
    .filter((message) => message.role === "system" || message.role === "developer")
    .map((message) => message.text)
    .join("\n");
  const users = messages.filter(isUserText);
  const lastUser = users[users.length - 1];
  // Fork (L-495): the memory pass can ask a second step (action items) after
  // its first answer, so any memory task in the request marks it.
  if (users.some((message) => message.text.trimStart().startsWith(MEMORY_TASK)))
    return { kind: "memory" };
  if (session === DREAM_SESSION || system.trimStart().startsWith(DREAM_TASK))
    return { kind: "dream" };
  if (
    system.trimStart().startsWith(TITLE_TASK) ||
    (request.toolCount === 0 &&
      request.maxTokens !== undefined &&
      request.maxTokens <= TITLE_MAX_TOKENS)
  )
    return { kind: "title", title: asideTitle(lastUser?.text ?? "") };

  const last = messages[messages.length - 1];
  if (last.role !== "user")
    return {
      kind: "unsupported",
      message: "Hari answers in its own words and doesn't run Aside's tools. Send your message again.",
    };
  // The newest turn: the user messages after the last reply.
  let start = messages.length;
  while (start > 0 && messages[start - 1].role === "user") start -= 1;
  const turn = messages.slice(start);
  const texts = turn.filter(isUserText);
  const files = turn.filter(isFilesNote).flatMap((message) => notedFiles(message.text));
  const images = turn.flatMap((message) => message.images).slice(0, MAX_IMAGES);
  const text = texts.map((message) => message.text.trim()).filter(Boolean).join("\n\n");
  if (!text && !files.length && !images.length)
    return { kind: "unsupported", message: "Type a message for Hari to answer." };
  const pageBefore = messages.slice(0, start).reverse().find(isPageNote);
  const pageNow = [...turn].reverse().find(isPageNote);
  const current = splitPage((pageNow ?? pageBefore)?.text ?? "");
  const previous = pageBefore ? splitPage(pageBefore.text).page : "";
  return {
    kind: "turn",
    texts: users.map((message) => message.text.trim()),
    priorTexts: messages
      .slice(0, start)
      .filter(isUserText)
      .map((message) => message.text.trim()),
    text: text.slice(0, MAX_PROMPT),
    page: current.page,
    guide: current.guide,
    pageChanged: !!pageNow && current.page !== previous,
    files,
    images,
    exchanges: messages
      .slice(0, start)
      .filter(
        (message) =>
          (isUserText(message) || message.role === "assistant") && message.text.trim(),
      )
      .map((message) => ({
        role: message.role === "assistant" ? "assistant" : "user",
        text: message.text.trim(),
      })),
    fromPanel: messages.some(
      (message) => message.role === "user" && message.text.includes(PANEL_NOTE),
    ),
  };
}

/**
 * What the CLI is sent for a turn. A new session gets the page and Aside's
 * side-panel instructions; a continuing one only a page that changed.
 */
export function asidePrompt(
  work: Pick<Extract<AsideWork, { kind: "turn" }>, "text" | "page" | "guide" | "pageChanged">,
  newSession: boolean,
): string {
  const page = newSession
    ? [work.page, work.guide].filter(Boolean).join("\n\n")
    : work.pageChanged
      ? work.page
      : "";
  return (page ? `${work.text}\n\n<aside_page>\n${page}\n</aside_page>` : work.text).slice(
    0,
    MAX_PROMPT,
  );
}

/** Earlier exchanges as one block of text, keeping the newest when it is long. */
export function asideHistory(exchanges: readonly AsideExchange[]): string {
  return keepEnd(
    exchanges
      .map((entry) => `${entry.role === "assistant" ? "Assistant" : "User"}: ${entry.text}`)
      .join("\n\n"),
    MAX_HISTORY,
  );
}

/** The exchanges after the first `seen` user texts: what a session has not had yet. */
export function unseenExchanges(
  exchanges: readonly AsideExchange[],
  seen: number,
): AsideExchange[] {
  let users = 0;
  const index = exchanges.findIndex((entry) => entry.role === "user" && users++ === seen);
  return index < 0 ? [] : exchanges.slice(index);
}

export type AsidePromptParts = {
  text: string;
  /** The page's tab, when the note names one; otherwise its first line. */
  page?: { title: string; url?: string };
  /** The message carried earlier Aside chat for a new session. */
  history: boolean;
};

/** A sent prompt without the parts MonoCode added, for the user's bubble. */
export function splitAsidePrompt(prompt: string): AsidePromptParts {
  const history = HISTORY_PART.test(prompt);
  const text = history ? prompt.replace(HISTORY_PART, "") : prompt;
  const open = text.lastIndexOf("<aside_page>");
  const note = open < 0 ? undefined : text.slice(open).match(PAGE_PART)?.[1];
  if (note === undefined) return { text, history };
  const tab = note.match(PAGE_TAB);
  const first = note.split("\n").find((line) => line.trim())?.trim() ?? "Page";
  return {
    text: text.slice(0, open).trimEnd(),
    history,
    page: tab ? { title: tab[1] || tab[2], url: tab[2] } : { title: first.slice(0, 80) },
  };
}

/** The first message of a session that picks up a chat MonoCode never saw. */
export function promptWithHistory(prompt: string, history: string): string {
  if (!history) return prompt;
  return `Earlier in this Aside chat:\n\n<aside_history>\n${history}\n</aside_history>\n\n${prompt}`;
}
