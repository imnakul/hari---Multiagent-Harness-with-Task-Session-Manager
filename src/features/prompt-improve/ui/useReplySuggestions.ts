import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from "react";
import {
  suggestReplies,
  warmReplySuggestionHelper,
} from "../../../integrations/harness/core/replySuggestHelper";
import type { Block, HarnessId } from "../../sessions/model/session";
import {
  loadPromptImproveSettings,
  subscribePromptImproveSettings,
} from "../model/promptImproveStore";
import {
  addPick,
  composePicks,
  finishedTurn,
  instantSuggestions,
  mergeSuggestions,
  optionPick,
  type ReplyQuestion,
  type ReplySuggestion,
} from "../model/replySuggestions";

/** Folded to its title line (L-549); remembered on this device. */
const COLLAPSED_KEY = "monocode.replySuggestionsCollapsed";

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

function writeCollapsed(collapsed: boolean): void {
  try {
    if (collapsed) localStorage.setItem(COLLAPSED_KEY, "1");
    else localStorage.removeItem(COLLAPSED_KEY);
  } catch {
    // Storage off: the fold lasts until the app restarts.
  }
}

/** How long a picked row dissolves before it leaves the list. */
export const DISSOLVE_MS = 200;

type AiState = {
  replyId: string;
  status: "loading" | "done";
  messages: string[];
  controller: AbortController;
};

/**
 * AI suggestions by chat, so they survive switching tabs and arrive even if
 * the composer was not on screen when they finished.
 */
const aiBySession = new Map<string, AiState>();
const listeners = new Set<() => void>();

function announce(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return (): void => {
    listeners.delete(listener);
  };
}

/** Drops a chat's AI suggestions and stops a run still writing them. */
export function discardReplySuggestions(sessionId: string): void {
  const state = aiBySession.get(sessionId);
  if (!state) return;
  state.controller.abort();
  aiBySession.delete(sessionId);
  announce();
}

function startAi(
  sessionId: string,
  replyId: string,
  run: (signal: AbortSignal) => Promise<string[] | null>,
): void {
  const previous = aiBySession.get(sessionId);
  if (previous?.replyId === replyId) return;
  previous?.controller.abort();
  const controller = new AbortController();
  const state: AiState = {
    replyId,
    status: "loading",
    messages: [],
    controller,
  };
  aiBySession.set(sessionId, state);
  announce();
  void run(controller.signal)
    .then((messages) => {
      if (aiBySession.get(sessionId) !== state) return;
      aiBySession.set(sessionId, {
        ...state,
        status: "done",
        messages: messages ?? [],
      });
      announce();
    })
    .catch((error: unknown) => {
      console.warn("[reply-suggestions] failed", error);
      if (aiBySession.get(sessionId) !== state) return;
      aiBySession.set(sessionId, { ...state, status: "done" });
      announce();
    });
}

export type ReplySuggestions = {
  /** The card is showing. */
  visible: boolean;
  /** Rows to show, in order; picked messages are gone after they dissolve. */
  items: ReplySuggestion[];
  /** Messages dissolving out right now. */
  leaving: ReadonlySet<string>;
  /** The AI is still writing its suggestions. */
  loading: boolean;
  /** Folded to the title line so the chat behind shows (L-549). */
  collapsed: boolean;
  toggleCollapsed: () => void;
  active: number;
  isPicked: (pick: string) => boolean;
  pickMessage: (text: string) => void;
  pickOption: (question: ReplyQuestion, letter: string) => void;
  /**
   * Routes Tab, Escape, Alt+Up/Down and Ctrl+Z; true when it used the key.
   * Folded, Tab is left alone and Alt+Up/Down unfolds.
   */
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => boolean;
};

/**
 * Suggested replies for one composer (fork, L-544). Instant chips come from
 * the reply itself; AI chips come from one helper call made when a reply
 * finishes while this chat's composer is on screen. The card shows while the
 * box is empty, or holds only what was picked here; typing hides it, clearing
 * the box brings it back, and sending discards it.
 */
export function useReplySuggestions(options: {
  /** False for remote chats and composers where it can't run. */
  available: boolean;
  sessionId?: string;
  cwd: string;
  harness: HarnessId;
  blocks?: readonly Block[];
  busy: boolean;
  /** The agent asked through its own question card, which wins. */
  questionOpen: boolean;
  text: string;
  /** A picker is open, a rewrite runs or the original is peeked. */
  blocked: boolean;
  /** Write the composer text and put the caret at its end. */
  apply: (next: string) => void;
}): ReplySuggestions {
  const settings = useSyncExternalStore(
    subscribePromptImproveSettings,
    loadPromptImproveSettings,
  );
  const enabled =
    options.available && settings.replySuggestions && !!options.sessionId;
  const sessionId = options.sessionId ?? "";
  const turn = useMemo(
    () => (options.busy ? null : finishedTurn(options.blocks ?? [])),
    [options.busy, options.blocks],
  );
  const replyId = turn?.replyId ?? null;
  const instant = useMemo(
    () => (turn ? instantSuggestions(turn.reply) : []),
    [turn?.replyId, turn?.reply],
  );
  const ai = useSyncExternalStore(subscribe, () => aiBySession.get(sessionId));
  const aiForReply = ai && ai.replyId === replyId ? ai : undefined;

  const latest = useRef(options);
  latest.current = options;

  // A reply starts: warm the helper's process; the old suggestions go.
  // `awaiting` stays set until the finished reply shows up, which can be a
  // render after `busy` clears (its last block may still be streaming).
  const wasBusy = useRef(options.busy);
  const awaiting = useRef(false);
  useEffect(() => {
    const before = wasBusy.current;
    wasBusy.current = options.busy;
    if (!enabled) return;
    if (options.busy) {
      if (!before) {
        awaiting.current = true;
        discardReplySuggestions(sessionId);
        warmReplySuggestionHelper(latest.current.cwd, latest.current.harness);
      }
      return;
    }
    // The reply finished while this composer was on screen: ask for more.
    if (awaiting.current && turn) {
      awaiting.current = false;
      const { cwd, harness } = latest.current;
      // The reply's own messages that will show beside the AI's (L-551).
      const offered = mergeSuggestions(instantSuggestions(turn.reply), [], true)
        .flatMap((item) => (item.kind === "message" ? [item.text] : []));
      startAi(sessionId, turn.replyId, (signal) =>
        suggestReplies({ turn, offered, cwd, harness, signal }),
      );
    }
  }, [enabled, options.busy, sessionId, turn]);

  const [picks, setPicks] = useState<string[]>([]);
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const toggleCollapsed = useCallback((): void => {
    setCollapsed((current) => {
      writeCollapsed(!current);
      return !current;
    });
  }, []);

  // A new reply starts with nothing picked.
  useEffect(() => {
    setPicks([]);
    setLeaving(new Set());
    setActive(0);
  }, [replyId]);

  const composed = composePicks(picks);
  const { text } = options;
  // Clearing the box brings every chip back.
  useEffect(() => {
    if (!text.trim() && picks.length > 0) setPicks([]);
  }, [text, picks.length]);

  const loading = aiForReply?.status === "loading";
  const items = useMemo(() => {
    const merged = mergeSuggestions(
      instant,
      aiForReply?.messages ?? [],
      loading,
    );
    return merged.filter(
      (item) =>
        item.kind === "question" ||
        !picks.includes(item.text) ||
        leaving.has(item.text),
    );
  }, [instant, aiForReply?.messages, loading, picks, leaving]);

  const untouched = !text.trim() || (picks.length > 0 && text === composed);
  const visible =
    enabled &&
    !!turn &&
    !options.busy &&
    !options.questionOpen &&
    !options.blocked &&
    untouched &&
    dismissedFor !== replyId &&
    (items.length > 0 || loading);

  const applyPicks = useCallback((next: string[]): void => {
    setPicks(next);
    latest.current.apply(composePicks(next));
  }, []);

  const pickMessage = useCallback(
    (message: string): void => {
      applyPicks(addPick(picks, message));
      setLeaving((current) => new Set(current).add(message));
      window.setTimeout(() => {
        setLeaving((current) => {
          const next = new Set(current);
          next.delete(message);
          return next;
        });
      }, DISSOLVE_MS);
    },
    [applyPicks, picks],
  );

  const pickOption = useCallback(
    (question: ReplyQuestion, letter: string): void => {
      const option = question.options.find((item) => item.letter === letter);
      if (!option) return;
      const pick = optionPick(question, option);
      // A second click on the chosen option takes it back.
      applyPicks(
        picks.includes(pick)
          ? picks.filter((existing) => existing !== pick)
          : addPick(picks, pick),
      );
    },
    [applyPicks, picks],
  );

  const accept = useCallback((): void => {
    const item = items[Math.min(active, items.length - 1)];
    if (!item) return;
    if (item.kind === "message") {
      pickMessage(item.text);
      return;
    }
    const option =
      item.options.find((candidate) => candidate.recommended) ??
      item.options[0];
    if (option) pickOption(item, option.letter);
  }, [active, items, pickMessage, pickOption]);

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLTextAreaElement>): boolean => {
      if (!visible) return false;
      const plain = !event.ctrlKey && !event.metaKey && !event.shiftKey;
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.shiftKey &&
        !event.altKey &&
        event.key.toLowerCase() === "z" &&
        picks.length > 0
      ) {
        // Undo the last pick and give its chip back.
        event.preventDefault();
        applyPicks(picks.slice(0, -1));
        return true;
      }
      if (items.length === 0) return false;
      if (collapsed) {
        if (
          event.altKey &&
          plain &&
          (event.key === "ArrowDown" || event.key === "ArrowUp")
        ) {
          event.preventDefault();
          setCollapsed(false);
          writeCollapsed(false);
          return true;
        }
        if (event.key !== "Escape" || event.altKey) return false;
      }
      if (event.key === "Tab" && plain && !event.altKey) {
        event.preventDefault();
        accept();
        return true;
      }
      if (event.key === "Escape" && !event.altKey) {
        event.preventDefault();
        setDismissedFor(replyId);
        return true;
      }
      if (
        event.altKey &&
        plain &&
        (event.key === "ArrowDown" || event.key === "ArrowUp")
      ) {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        setActive((index) => (index + step + items.length) % items.length);
        return true;
      }
      return false;
    },
    [accept, applyPicks, collapsed, items.length, picks, replyId, visible],
  );

  const isPicked = useCallback(
    (pick: string): boolean => picks.includes(pick),
    [picks],
  );

  return {
    visible,
    items,
    leaving,
    loading,
    collapsed,
    toggleCollapsed,
    active: Math.min(active, Math.max(0, items.length - 1)),
    isPicked,
    pickMessage,
    pickOption,
    onKeyDown,
  };
}
