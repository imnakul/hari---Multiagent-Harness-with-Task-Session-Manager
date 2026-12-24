import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from "react";
import { useSavedPrompts } from "../../prompts/ui/useSavedPrompts";
import {
  recentReplies,
  sentPrompts,
} from "../../sessions/model/promptRecall";
import type { Block } from "../../sessions/model/session";
import {
  MIN_LINE_CHARS,
  suggestCompletions,
  type AutocompleteSources,
  type Suggestion,
} from "../model/autocomplete";
import {
  loadPromptHistory,
  loadPromptImproveSettings,
  loadPromptMemory,
  memoryProjectKey,
  subscribePromptHistory,
  subscribePromptImproveSettings,
  subscribePromptMemory,
} from "../model/promptImproveStore";

/** The list waits for a short pause; the ghost text does not. */
export const LIST_DELAY_MS = 450;
const FILES_MAX = 4_000;

export type PromptAutocomplete = {
  /** Ghost text after the draft, or null. */
  ghost: string | null;
  suggestions: Suggestion[];
  active: number;
  /** The list above the composer is showing. */
  listOpen: boolean;
  /** The draft the suggestions finish (for the list's typed part). */
  text: string;
  setActive: (index: number) => void;
  accept: (index?: number) => void;
  /** Routes Tab, Escape and Alt+Up/Down; true when it used the key. */
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => boolean;
};

/**
 * Local autocomplete for one composer (fork, L-528). Suggestions come from
 * this computer only: sent prompts, saved prompts, the project glossary,
 * file names and this chat's recent replies (L-539). Nothing is sent anywhere while typing.
 */
export function usePromptAutocomplete(options: {
  /** False for remote chats and composers where it can't run. */
  available: boolean;
  text: string;
  /** Caret at the very end, no selection: the only place ghost text fits. */
  caretAtEnd: boolean;
  /** The ghost text is cut at the box's edge: list even a single suggestion. */
  ghostCut?: boolean;
  /** A picker is open, a rewrite runs or the original is peeked. */
  blocked: boolean;
  cwd: string;
  blocks?: readonly Block[];
  files?: readonly string[];
  /** Write the accepted text and put the caret at its end. */
  apply: (next: string) => void;
}): PromptAutocomplete {
  const settings = useSyncExternalStore(
    subscribePromptImproveSettings,
    loadPromptImproveSettings,
  );
  const enabled =
    options.available && settings.enabled && settings.autocomplete;
  const history = useSyncExternalStore(
    subscribePromptHistory,
    loadPromptHistory,
  );
  const memory = useSyncExternalStore(subscribePromptMemory, loadPromptMemory);
  // Saved prompts load once there is something to finish, like the `!` menu,
  // so a composer nobody types in never queries them.
  const [wantSaved, setWantSaved] = useState(false);
  const typed = options.text.trim().length >= MIN_LINE_CHARS;
  useEffect(() => {
    if (enabled && typed) setWantSaved(true);
  }, [enabled, typed]);
  const { prompts: saved } = useSavedPrompts(wantSaved);
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [idleFor, setIdleFor] = useState<string | null>(null);
  const latest = useRef(options);
  latest.current = options;

  const glossary =
    memory.projects[memoryProjectKey(options.cwd)]?.glossary ?? "";
  const sources = useMemo<AutocompleteSources>(
    () => ({
      history: [...sentPrompts(options.blocks ?? []), ...history],
      saved: (saved ?? []).map((prompt) => prompt.body),
      glossary: glossary.split("\n").filter((line) => line.trim()),
      files: (options.files ?? []).slice(0, FILES_MAX),
      chat: recentReplies(options.blocks ?? []),
    }),
    [options.blocks, history, saved, glossary, options.files],
  );

  const { text } = options;
  const suggestions = useMemo(
    () =>
      enabled && options.caretAtEnd && !options.blocked && text !== dismissedFor
        ? suggestCompletions(text, sources)
        : [],
    [enabled, options.caretAtEnd, options.blocked, text, dismissedFor, sources],
  );

  // New text: the first suggestion again, and the list waits for a pause.
  useEffect(() => {
    setActive(0);
    if (suggestions.length === 0) return;
    const timer = window.setTimeout(() => setIdleFor(text), LIST_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [text, suggestions.length]);

  // A dismissal lasts until the text changes.
  useEffect(() => {
    if (dismissedFor !== null && text !== dismissedFor) setDismissedFor(null);
  }, [text, dismissedFor]);

  const current = Math.min(active, Math.max(0, suggestions.length - 1));
  const ghost = suggestions[current]?.completion ?? null;
  const listOpen =
    (suggestions.length > 1 ||
      (suggestions.length === 1 && options.ghostCut === true)) &&
    idleFor === text;

  const accept = useCallback(
    (index?: number) => {
      const pick = suggestions[index ?? current];
      if (!pick) return;
      latest.current.apply(`${latest.current.text}${pick.completion}`);
    },
    [current, suggestions],
  );

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLTextAreaElement>): boolean => {
      if (suggestions.length === 0) return false;
      const plain = !event.ctrlKey && !event.metaKey && !event.shiftKey;
      if (event.key === "Tab" && plain && !event.altKey) {
        event.preventDefault();
        accept();
        return true;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setDismissedFor(latest.current.text);
        return true;
      }
      if (
        event.altKey &&
        plain &&
        (event.key === "ArrowDown" || event.key === "ArrowUp")
      ) {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        setActive(
          (index) => (index + step + suggestions.length) % suggestions.length,
        );
        setIdleFor(latest.current.text);
        return true;
      }
      return false;
    },
    [accept, suggestions.length],
  );

  return {
    ghost,
    suggestions,
    active: current,
    listOpen,
    text,
    setActive,
    accept,
    onKeyDown,
  };
}
