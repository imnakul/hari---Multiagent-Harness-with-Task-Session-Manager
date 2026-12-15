import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { improvePrompt } from "../../../integrations/harness/core/promptImproveHelper";
import { ALT, MOD } from "../../../platform/tauri/platform";
import {
  HARNESS_TITLE,
  type Block,
  type HarnessId,
} from "../../sessions/model/session";
import {
  keybindingPressed,
  keybindingShortcutLabel,
  type ShortcutEvent,
} from "../../settings/model/settings";
import { addRuleToAgentsFile } from "../model/agentsRule";
import { improveBlockReason } from "../model/promptImprove";
import {
  glossaryLine,
  type LessonItem,
  type PromptMode,
  type ReframeChoice,
} from "../model/promptModes";
import {
  addGlossaryTerm,
  addPromptHistory,
  applyLearned,
  glossaryHasTerm,
  loadPromptHistory,
  loadPromptImproveSettings,
  loadPromptMemory,
  memoryProjectKey,
  recordSentRewrite,
  ruleSuggestion,
  savePromptHistory,
  savePromptMemory,
  setRuleState,
  subscribePromptImproveSettings,
  subscribePromptMemory,
} from "../model/promptImproveStore";
import type { RewriteRevealEvent } from "./RewriteReveal";

export const IMPROVE_PROMPT_COMMAND = "Composer: Improve Prompt";

/** Mod+Alt+I, matched by physical key since Alt (Option) changes the character on macOS. */
export function isImprovePromptShortcut(event: ShortcutEvent): boolean {
  return keybindingPressed(
    IMPROVE_PROMPT_COMMAND,
    event,
    (event.metaKey || event.ctrlKey) &&
      event.altKey &&
      !event.shiftKey &&
      event.code === "KeyI",
  );
}

/** The shortcut as shown in tooltips, or null when the owner turned it off. */
export function improveShortcutLabel(): string | null {
  return keybindingShortcutLabel(IMPROVE_PROMPT_COMMAND, `${MOD}${ALT}I`);
}

export const REFRAME_PROMPT_COMMAND = "Composer: Reframe Prompt";
export const SHARPEN_PROMPT_COMMAND = "Composer: Sharpen Prompt";

const MODE_SHORTCUTS: Record<
  Exclude<PromptMode, "improve">,
  { command: string; code: string; keys: string }
> = {
  reframe: { command: REFRAME_PROMPT_COMMAND, code: "KeyR", keys: `${MOD}${ALT}R` },
  sharpen: { command: SHARPEN_PROMPT_COMMAND, code: "KeyS", keys: `${MOD}${ALT}S` },
};

/** Mod+Alt+R or Mod+Alt+S (L-527), matched by physical key like Improve's. */
export function promptModeShortcut(event: ShortcutEvent): PromptMode | null {
  if (isImprovePromptShortcut(event)) return "improve";
  for (const mode of ["reframe", "sharpen"] as const) {
    const { command, code } = MODE_SHORTCUTS[mode];
    if (
      keybindingPressed(
        command,
        event,
        (event.metaKey || event.ctrlKey) &&
          event.altKey &&
          !event.shiftKey &&
          event.code === code,
      )
    )
      return mode;
  }
  return null;
}

/** A mode's shortcut for the menu, or null when turned off. */
export function promptModeShortcutLabel(mode: PromptMode): string | null {
  if (mode === "improve") return improveShortcutLabel();
  const { command, keys } = MODE_SHORTCUTS[mode];
  return keybindingShortcutLabel(command, keys);
}

/**
 * Where a rewrite stands. `applied` keeps both versions: the slot not on
 * screen is updated when the owner switches, so no edit is lost.
 */
/** What a Reframe or Sharpen run taught (L-527); empty for Improve. */
export type RewriteLesson = {
  mode: PromptMode;
  lesson: LessonItem[];
  choices: ReframeChoice[];
  /** The helper checked its links on the web. */
  webAccess: boolean;
};

export type ImproveView =
  | { kind: "idle" }
  | {
      kind: "running";
      mode: PromptMode;
      /** `performance.now()` at the start, for the elapsed time. */
      startedAt: number;
    }
  | ({
      kind: "applied";
      original: string;
      rewrite: string;
      /** The helper's own text, to tell an accepted rewrite from an edited one. */
      generated: string;
      showing: "rewrite" | "original";
      helper: string;
      /** Why the chosen helper was passed over, when a fallback wrote this. */
      fallbackReason?: string;
    } & RewriteLesson)
  | ({
      kind: "stale";
      rewrite: string;
      helper: string;
      fallbackReason?: string;
    } & RewriteLesson)
  | { kind: "failed"; message: string };

export type RuleOffer =
  | { kind: "offer"; rule: string }
  | { kind: "adding"; rule: string }
  | { kind: "done"; message: string }
  | { kind: "error"; message: string };

export type PromptImprove = {
  /** ✨ shows: the composer allows it and Settings has it on. */
  visible: boolean;
  view: ImproveView;
  /** Why ✨ is disabled for the current text, or null. */
  blockReason: string | null;
  running: boolean;
  /** The version not on screen, while the Original button is held. */
  peekText: string | null;
  ruleOffer: RuleOffer | null;
  /** The last rewrite put into the composer, for its reveal animation. */
  reveal: RewriteRevealEvent | null;
  /** Starts an Improve rewrite, or cancels the one running. */
  trigger: () => void;
  /** Starts a rewrite in this mode, or cancels the one running (L-527). */
  run: (mode: PromptMode) => void;
  /** The lesson card is open (Reframe and Sharpen). */
  lessonOpen: boolean;
  toggleLesson: () => void;
  /** Rerun Reframe for one reading of a vague draft. */
  pickChoice: (choice: ReframeChoice) => void;
  /** Save a Reframe term to this project's glossary. */
  saveTerm: (item: LessonItem) => void;
  isTermSaved: (item: LessonItem) => boolean;
  /** Esc: true when it cancelled a run. */
  cancel: () => boolean;
  toggleOriginal: () => void;
  setPeeking: (peeking: boolean) => void;
  restoreOriginal: () => void;
  acceptRewrite: () => void;
  dismiss: () => void;
  /** Call with the composer text once a send is accepted. */
  recordSend: (sent: string) => void;
  addRule: () => void;
  snoozeRule: () => void;
  neverRule: () => void;
};

/**
 * Improve prompt (fork, L-252) for one composer. The rewrite replaces the
 * text in place; the original stays one click away until the next send.
 * Learned lines go to local memory; nothing is written to the project
 * unless the owner taps "Add to AGENTS.md".
 */
export function usePromptImprove(options: {
  /** False for remote chats and composers where it can't run. */
  available: boolean;
  /** Changing this (another chat) drops any rewrite in progress. */
  scopeKey: string;
  text: string;
  cwd: string;
  harness: HarnessId;
  blocks?: readonly Block[];
  getText: () => string;
  /** Replace the whole text and keep the caret at the end. */
  setText: (text: string) => void;
}): PromptImprove {
  const settings = useSyncExternalStore(
    subscribePromptImproveSettings,
    loadPromptImproveSettings,
  );
  const memory = useSyncExternalStore(subscribePromptMemory, loadPromptMemory);
  const [view, setView] = useState<ImproveView>({ kind: "idle" });
  const [lessonOpen, setLessonOpen] = useState(false);
  const [peeking, setPeeking] = useState(false);
  const [ruleOffer, setRuleOfferState] = useState<RuleOffer | null>(null);
  const [reveal, setReveal] = useState<RewriteRevealEvent | null>(null);
  const revealIdRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);
  const runIdRef = useRef(0);
  const latest = useRef(options);
  latest.current = options;
  const viewRef = useRef(view);
  const ruleOfferRef = useRef(ruleOffer);
  const visible = options.available && settings.enabled;

  const showRewrite = useCallback((from: string, rewrite: string) => {
    latest.current.setText(rewrite);
    revealIdRef.current += 1;
    setReveal({ id: revealIdRef.current, from, at: performance.now() });
  }, []);

  const showView = useCallback((next: ImproveView) => {
    viewRef.current = next;
    setView(next);
  }, []);

  const setRuleOffer = useCallback((next: RuleOffer | null) => {
    ruleOfferRef.current = next;
    setRuleOfferState(next);
  }, []);

  const stopRun = useCallback((): boolean => {
    if (viewRef.current.kind !== "running") return false;
    runIdRef.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
    return true;
  }, []);

  const reset = useCallback(() => {
    stopRun();
    showView({ kind: "idle" });
    setPeeking(false);
    setLessonOpen(false);
  }, [showView, stopRun]);

  useEffect(() => () => controllerRef.current?.abort(), []);

  // Another chat, or ✨ turned off: nothing from the old rewrite carries over.
  useEffect(() => {
    reset();
    setRuleOffer(null);
  }, [options.scopeKey, visible, reset, setRuleOffer]);

  // A cleared composer ends the rewrite (the strip has nothing left to act on).
  useEffect(() => {
    if (options.text.trim()) return;
    if (view.kind === "applied" || view.kind === "failed") reset();
  }, [options.text, view.kind, reset]);

  const offerRule = useCallback(
    (cwd: string) => {
      if (ruleOfferRef.current || !loadPromptImproveSettings().suggestRules)
        return;
      // A chat with no project folder ("~") has no AGENTS.md to add to.
      if (!/^(?:[A-Za-z]:[\\/]|\/|\\\\)/.test(cwd)) return;
      const rule = ruleSuggestion(
        loadPromptMemory().projects[memoryProjectKey(cwd)],
      );
      if (rule) setRuleOffer({ kind: "offer", rule: rule.text });
    },
    [setRuleOffer],
  );

  const start = useCallback(
    (fromText: string, original: string, mode: PromptMode, focus?: string) => {
      const { cwd, harness, blocks } = latest.current;
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      const runId = ++runIdRef.current;
      showView({ kind: "running", mode, startedAt: performance.now() });
      setPeeking(false);
      setLessonOpen(false);
      const finish = (next: ImproveView): void => {
        controllerRef.current = null;
        showView(next);
      };
      void improvePrompt({
        text: fromText,
        cwd,
        harness,
        blocks,
        mode,
        ...(focus ? { focus } : {}),
        signal: controller.signal,
      }).then(
        (outcome) => {
          if (runId !== runIdRef.current) return;
          if (!outcome.ok) {
            finish(
              outcome.cancelled
                ? { kind: "idle" }
                : { kind: "failed", message: outcome.message },
            );
            return;
          }
          savePromptMemory(
            applyLearned(loadPromptMemory(), {
              cwd,
              learned: outcome.learned,
              usedSamples: outcome.usedSamples,
            }),
          );
          const helper = HARNESS_TITLE[outcome.helper.provider];
          const fallback = outcome.fallbackReason
            ? { fallbackReason: outcome.fallbackReason }
            : {};
          const lesson: RewriteLesson = {
            mode: outcome.mode,
            lesson: outcome.lesson,
            choices: outcome.choices,
            webAccess: outcome.webAccess,
          };
          // The owner kept typing: their text wins; the rewrite waits in the strip.
          if (latest.current.getText() !== fromText) {
            finish({
              kind: "stale",
              rewrite: outcome.prompt,
              helper,
              ...fallback,
              ...lesson,
            });
          } else {
            showRewrite(fromText, outcome.prompt);
            finish({
              kind: "applied",
              original,
              rewrite: outcome.prompt,
              generated: outcome.prompt,
              showing: "rewrite",
              helper,
              ...fallback,
              ...lesson,
            });
            setLessonOpen(lesson.lesson.length > 0 || lesson.choices.length > 0);
          }
          offerRule(cwd);
        },
        (error: unknown) => {
          if (runId !== runIdRef.current) return;
          const reason = error instanceof Error ? error.message : String(error);
          finish({
            kind: "failed",
            message: `Couldn't improve the prompt: ${reason}. Your text is unchanged.`,
          });
        },
      );
    },
    [offerRule, showRewrite, showView],
  );

  const cancel = useCallback((): boolean => {
    if (!stopRun()) return false;
    showView({ kind: "idle" });
    return true;
  }, [showView, stopRun]);

  const blockReason = improveBlockReason(options.text);

  const run = useCallback(
    (mode: PromptMode) => {
      if (cancel()) return;
      if (!latest.current.available || !loadPromptImproveSettings().enabled)
        return;
      const current = latest.current.getText();
      if (improveBlockReason(current)) return;
      const previous = viewRef.current;
      // The same mode again on an untouched rewrite tries a fresh one from
      // the first draft; another mode builds on the rewrite on screen.
      if (
        previous.kind === "applied" &&
        previous.showing === "rewrite" &&
        current === previous.rewrite &&
        previous.mode === mode
      ) {
        start(previous.original, previous.original, mode);
        return;
      }
      const original =
        previous.kind === "applied" ? previous.original : current;
      start(current, original, mode);
    },
    [cancel, start],
  );

  const trigger = useCallback(() => run("improve"), [run]);

  const pickChoice = useCallback(
    (choice: ReframeChoice) => {
      const previous = viewRef.current;
      if (previous.kind !== "applied") return;
      const focus = choice.term
        ? `${choice.problem} (${choice.term})`
        : choice.problem;
      start(previous.original, previous.original, "reframe", focus);
    },
    [start],
  );

  const toggleLesson = useCallback(() => setLessonOpen((open) => !open), []);

  const saveTerm = useCallback((item: LessonItem) => {
    if (item.kind !== "term") return;
    savePromptMemory(
      addGlossaryTerm(loadPromptMemory(), latest.current.cwd, glossaryLine(item)),
    );
  }, []);

  const isTermSaved = useCallback(
    (item: LessonItem) =>
      item.kind === "term" &&
      glossaryHasTerm(memory, options.cwd, glossaryLine(item)),
    [memory, options.cwd],
  );

  const toggleOriginal = useCallback(() => {
    const previous = viewRef.current;
    if (previous.kind !== "applied") return;
    const current = latest.current.getText();
    // Keep edits made to the version being left.
    const next: ImproveView =
      previous.showing === "rewrite"
        ? { ...previous, rewrite: current, showing: "original" }
        : { ...previous, original: current, showing: "rewrite" };
    latest.current.setText(
      next.showing === "rewrite" ? next.rewrite : next.original,
    );
    showView(next);
    setPeeking(false);
  }, [showView]);

  const restoreOriginal = useCallback(() => {
    const previous = viewRef.current;
    if (previous.kind !== "applied") return;
    if (previous.showing === "rewrite")
      latest.current.setText(previous.original);
    reset();
  }, [reset]);

  const acceptRewrite = useCallback(() => {
    const previous = viewRef.current;
    if (previous.kind !== "stale") return;
    const original = latest.current.getText();
    showRewrite(original, previous.rewrite);
    showView({
      kind: "applied",
      original,
      rewrite: previous.rewrite,
      generated: previous.rewrite,
      showing: "rewrite",
      helper: previous.helper,
      ...(previous.fallbackReason
        ? { fallbackReason: previous.fallbackReason }
        : {}),
      mode: previous.mode,
      lesson: previous.lesson,
      choices: previous.choices,
      webAccess: previous.webAccess,
    });
    setLessonOpen(previous.lesson.length > 0 || previous.choices.length > 0);
  }, [showRewrite, showView]);

  const recordSend = useCallback(
    (sent: string) => {
      const previous = viewRef.current;
      reset();
      const settings = loadPromptImproveSettings();
      // Autocomplete (L-528) learns from what was sent, on this computer only.
      if (settings.autocomplete)
        savePromptHistory(addPromptHistory(loadPromptHistory(), sent));
      if (previous.kind !== "applied" || previous.showing !== "rewrite") return;
      // Only Improve learns the owner's style from their edits.
      if (previous.mode !== "improve" || !settings.learn) return;
      savePromptMemory(
        recordSentRewrite(loadPromptMemory(), {
          rewrite: previous.generated,
          sent,
          now: Date.now(),
        }),
      );
    },
    [reset],
  );

  const changeRule = useCallback(
    (change: { state: "never" } | { snooze: true }) => {
      const offer = ruleOfferRef.current;
      if (offer?.kind !== "offer") return;
      savePromptMemory(
        setRuleState(
          loadPromptMemory(),
          latest.current.cwd,
          offer.rule,
          change,
        ),
      );
      setRuleOffer(null);
    },
    [setRuleOffer],
  );

  const addRule = useCallback(() => {
    const offer = ruleOfferRef.current;
    if (offer?.kind !== "offer") return;
    const { cwd } = latest.current;
    const rule = offer.rule;
    setRuleOffer({ kind: "adding", rule });
    void addRuleToAgentsFile(cwd, rule).then((result) => {
      if (ruleOfferRef.current?.kind !== "adding") return;
      if (!result.ok) {
        setRuleOffer({ kind: "error", message: result.message });
        return;
      }
      savePromptMemory(
        setRuleState(loadPromptMemory(), cwd, rule, { state: "added" }),
      );
      setRuleOffer({
        kind: "done",
        message: result.created
          ? "Created AGENTS.md with this rule."
          : "Added to AGENTS.md.",
      });
    });
  }, [setRuleOffer]);

  const snoozeRule = useCallback(
    () => changeRule({ snooze: true }),
    [changeRule],
  );
  const neverRule = useCallback(
    () => changeRule({ state: "never" }),
    [changeRule],
  );

  // A finished or failed rule offer clears itself.
  useEffect(() => {
    if (ruleOffer?.kind !== "done" && ruleOffer?.kind !== "error") return;
    const timer = window.setTimeout(() => setRuleOffer(null), 6_000);
    return () => window.clearTimeout(timer);
  }, [ruleOffer, setRuleOffer]);

  const peekText =
    peeking && view.kind === "applied"
      ? view.showing === "rewrite"
        ? view.original
        : view.rewrite
      : null;

  return {
    visible,
    view,
    blockReason,
    running: view.kind === "running",
    peekText,
    ruleOffer,
    reveal,
    trigger,
    run,
    lessonOpen,
    toggleLesson,
    pickChoice,
    saveTerm,
    isTermSaved,
    cancel,
    toggleOriginal,
    setPeeking,
    restoreOriginal,
    acceptRewrite,
    dismiss: reset,
    recordSend,
    addRule,
    snoozeRule,
    neverRule,
  };
}
