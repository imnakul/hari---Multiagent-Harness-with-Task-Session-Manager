import { useEffect, useState, type ReactNode } from "react";
import { Shimmer } from "../../../shared/ui/Shimmer";
import { openWebLink } from "../../browser/model/openWebLink";
import {
  BookOpen,
  Bulb,
  Check,
  CircleDashed,
  Crosshair,
  ExternalLink,
  Globe,
  LoaderCircle,
  Repeat,
  Sparkles,
  Square,
  X,
} from "../../../shared/ui/icons";
import {
  PROMPT_MODE_META,
  type LessonItem,
  type LessonKind,
  type PromptMode,
} from "../model/promptModes";
import type { PromptImprove } from "./usePromptImprove";
import { SharedHoverHighlight } from "../../sessions/ui/SharedHoverHighlight";
import { TranscriptSelectionMenu } from "../../sessions/ui/TranscriptSelectionMenu";
import type { TranscriptSelection } from "../../sessions/model/transcriptSelection";

/** What a click on a new word can do (L-539), from the composer. */
export type TermActions = {
  /** Put the word into the draft at the caret. */
  onAddToPrompt?: (text: string) => void;
  onAddToNotes?: (text: string) => void | Promise<void>;
};

/**
 * Cards above the composer for Reframe and Sharpen (fork, L-527): progress
 * while the helper runs, then the lesson. Glass over the wallpaper, like the
 * composer's other floating menus.
 */

const CARD =
  "popover-open pointer-events-auto relative overflow-hidden rounded-xl border border-content/10 bg-content/5 shadow-xl backdrop-blur-xl [--popover-lift:6px] [transform-origin:50%_100%]";

const CARD_BUTTON =
  "inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium text-content/65 outline-none transition-[transform,background-color,color] duration-150 hover:bg-selection-hover hover:text-content focus-visible:ring-1 focus-visible:ring-accent active:scale-96 disabled:pointer-events-none disabled:opacity-40";

/**
 * The progress card's Stop (L-539): colour-only hover and no native tooltip.
 * The card's text shimmers and its timer ticks every second, so a press
 * scale and a tooltip on top made the button look like it twitched.
 */
const STOP_BUTTON =
  "inline-flex h-6 shrink-0 items-center gap-0.5 rounded-md px-1.5 text-[11px] font-medium text-content/65 outline-none transition-[background-color,color] duration-150 hover:bg-selection-hover hover:text-content focus-visible:ring-1 focus-visible:ring-accent";

const MODE_ICON: Record<PromptMode, typeof Repeat> = {
  improve: Sparkles,
  reframe: Repeat,
  sharpen: Crosshair,
};

const WORKING_STEP: Record<PromptMode, string> = {
  improve: "Rewriting",
  reframe: "Finding the expert words",
  sharpen: "Working out how a pro would do it",
};

function useElapsedSeconds(startedAt: number | null): number {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (startedAt === null) return;
    const timer = window.setInterval(() => setNow(performance.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [startedAt]);
  return startedAt === null
    ? 0
    : Math.max(0, Math.floor((now - startedAt) / 1_000));
}

/** Same box for every step icon, so glyphs of different sizes line up. */
function StepIcon({ children }: { children: ReactNode }): ReactNode {
  return (
    <span aria-hidden className="grid size-4 shrink-0 place-items-center">
      {children}
    </span>
  );
}

/** "Sharpening your prompt…" with real steps: no step is shown before it starts. */
export function ModeProgressCard({
  improve,
}: {
  improve: PromptImprove;
}): ReactNode {
  const { view } = improve;
  const seconds = useElapsedSeconds(
    view.kind === "running" && view.mode !== "improve" ? view.startedAt : null,
  );
  if (view.kind !== "running" || view.mode === "improve") return null;
  const meta = PROMPT_MODE_META[view.mode];
  const Icon = MODE_ICON[view.mode];
  return (
    <div
      role="status"
      aria-live="polite"
      data-dialog-popover
      className={`${CARD} px-4 py-3.5`}
    >
      <div className="flex items-center gap-2">
        <Icon
          aria-hidden
          className="size-4 shrink-0 text-accent"
          strokeWidth={1.7}
        />
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-content/80">
          <Shimmer>{meta.running}</Shimmer>
        </span>
        <span className="min-w-[4ch] text-right text-[11px] tabular-nums text-content/40">
          {seconds}s
        </span>
        <button
          type="button"
          aria-label="Stop and keep your text (Esc)"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => improve.cancel()}
          className={STOP_BUTTON}
        >
          <StepIcon>
            <Square className="size-2 fill-current" strokeWidth={0} />
          </StepIcon>
          Stop
        </button>
      </div>
      <div aria-hidden className="mt-3 flex flex-col gap-2">
        <span className="prompt-mode-skeleton h-2 w-11/12 rounded-full" />
        <span className="prompt-mode-skeleton h-2 w-4/5 rounded-full [animation-delay:120ms]" />
        <span className="prompt-mode-skeleton h-2 w-1/2 rounded-full [animation-delay:240ms]" />
      </div>
      <ol className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] leading-4">
        <li className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-300/90">
          <StepIcon>
            <Check aria-hidden className="size-3.5" strokeWidth={2} />
          </StepIcon>
          Read the draft and chat
        </li>
        <li className="flex items-center gap-1.5 text-accent">
          <StepIcon>
            <LoaderCircle
              aria-hidden
              className="size-3 motion-safe:animate-spin"
              strokeWidth={1.8}
            />
          </StepIcon>
          {WORKING_STEP[view.mode]}
        </li>
        <li className="flex items-center gap-1.5 text-content/40">
          <StepIcon>
            <CircleDashed aria-hidden className="size-3" strokeWidth={1.8} />
          </StepIcon>
          Rewriting in place
        </li>
      </ol>
    </div>
  );
}

const KIND_LABEL: Record<LessonKind, string> = {
  term: "Term",
  field: "From a neighbouring field",
  watch: "Worth caring about",
  pro: "What a pro would add",
  source: "Start from",
  method: "Method",
  proof: "Proven by",
};

/** The text a term's actions copy or save: the word and what it means. */
export function termText(item: LessonItem): string {
  return `${item.title}: ${item.detail}`;
}

function TermRow({
  item,
  improve,
  onOpenMenu,
}: {
  item: LessonItem;
  improve: PromptImprove;
  onOpenMenu?: (item: LessonItem, rect: DOMRect) => void;
}): ReactNode {
  const saved = improve.isTermSaved(item);
  return (
    <li
      data-shared-hover-item
      className="relative flex items-start gap-2.5 rounded-lg px-2 py-1.5"
    >
      <BookOpen
        aria-hidden
        className="relative mt-0.5 size-3.5 shrink-0 text-content/45"
        strokeWidth={1.7}
      />
      <div className="relative min-w-0 flex-1">
        <button
          type="button"
          aria-haspopup="menu"
          aria-label={`${item.title}: copy, add to prompt, notes or Resources`}
          disabled={!onOpenMenu}
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            // At the pointer for a click; under the text for Enter or Space.
            const rect =
              event.detail > 0
                ? new DOMRect(event.clientX, event.clientY, 1, 1)
                : event.currentTarget.getBoundingClientRect();
            onOpenMenu?.(item, rect);
          }}
          className="block w-full cursor-default rounded-md text-left outline-none focus-visible:ring-1 focus-visible:ring-accent disabled:pointer-events-none"
        >
          <span className="block text-[13px] leading-5 text-content/70">
            <span className="font-semibold text-content">{item.title}.</span>{" "}
            {item.detail}
          </span>
          {item.anchor ? (
            <span className="mt-0.5 block truncate text-[11px] text-content/45">
              Names “{item.anchor}” in your draft
            </span>
          ) : null}
        </button>
        <div className="mt-1 flex flex-wrap items-center gap-1">
          {item.link ? (
            <button
              type="button"
              title={item.link.url}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => item.link && openWebLink(item.link.url)}
              className={`${CARD_BUTTON} -ml-1.5`}
            >
              <ExternalLink aria-hidden className="size-3" strokeWidth={1.8} />
              {item.link.verified ? "Source" : "Look it up"}
              {item.link.verified ? null : (
                <span className="text-content/40">· not verified</span>
              )}
            </button>
          ) : null}
          <button
            type="button"
            disabled={saved}
            aria-label={
              saved
                ? `${item.title} is in the glossary`
                : `Save ${item.title} to the glossary`
            }
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => improve.saveTerm(item)}
            className={`${CARD_BUTTON} ${saved ? "text-emerald-600 disabled:opacity-100 dark:text-emerald-300/90" : ""}`}
          >
            {saved ? (
              <Check aria-hidden className="size-3" strokeWidth={2} />
            ) : (
              <BookOpen aria-hidden className="size-3" strokeWidth={1.8} />
            )}
            {saved ? "In glossary" : "Save to glossary"}
          </button>
        </div>
      </div>
    </li>
  );
}

function PointRow({ item }: { item: LessonItem }): ReactNode {
  return (
    <li className="flex items-start gap-2.5 px-2 py-1.5">
      <Check
        aria-hidden
        className="mt-1 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-300/90"
        strokeWidth={2}
      />
      <p className="min-w-0 flex-1 text-[13px] leading-5 text-content/70">
        <span className="sr-only">{KIND_LABEL[item.kind]}: </span>
        <span className="font-semibold text-content">{item.title}.</span>{" "}
        {item.detail}
      </p>
    </li>
  );
}

/** "What changed and why": the lesson of the last Reframe or Sharpen. */
export function LessonCard({
  improve,
  actions,
}: {
  improve: PromptImprove;
  actions?: TermActions;
}): ReactNode {
  const { view } = improve;
  const [menu, setMenu] = useState<{
    item: LessonItem;
    selection: TranscriptSelection;
  } | null>(null);
  if (view.kind !== "applied" || view.mode === "improve" || !improve.lessonOpen)
    return null;
  if (view.lesson.length === 0 && view.choices.length === 0) return null;
  const terms = view.lesson.filter((item) => item.kind === "term");
  const points = view.lesson.filter((item) => item.kind !== "term");
  const anyLink = terms.some((item) => item.link);
  return (
    <section
      aria-label="What changed and why"
      className={`${CARD} flex max-h-[min(22rem,45vh)] flex-col`}
    >
      {/* The same gliding hover as menus; each term row is one item. */}
      <SharedHoverHighlight />
      <header className="flex items-center gap-2 px-4 pb-1 pt-3">
        <Bulb
          aria-hidden
          className="size-4 shrink-0 text-yellow-300/80"
          strokeWidth={1.7}
        />
        <h2 className="min-w-0 flex-1 truncate text-[13px] font-medium text-content">
          {view.mode === "reframe"
            ? "New words for this"
            : "What changed and why"}
        </h2>
        {view.mode === "reframe" && anyLink ? (
          <span
            className="flex items-center gap-1 text-[11px] text-content/45"
            title={
              view.webAccess
                ? `${view.helper} opened each source on the web`
                : `${view.helper} can't browse, so these are search links`
            }
          >
            <Globe aria-hidden className="size-3" strokeWidth={1.8} />
            {view.webAccess ? "Sources checked" : "Links not verified"}
          </span>
        ) : null}
        <button
          type="button"
          aria-label="Close what changed"
          onMouseDown={(event) => event.preventDefault()}
          onClick={improve.toggleLesson}
          className={`${CARD_BUTTON} px-1`}
        >
          <X aria-hidden className="size-3.5" strokeWidth={1.8} />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-3">
        {view.choices.length > 0 ? (
          <div className="px-2 pb-2 pt-1">
            <p className="text-[11px] text-content/50">
              Your draft could mean more than one thing. Pick one to reframe
              again:
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {view.choices.map((choice) => (
                <button
                  key={choice.problem}
                  type="button"
                  title={
                    choice.sign ? `Tell-tale sign: ${choice.sign}` : undefined
                  }
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => improve.pickChoice(choice)}
                  className="rounded-md border border-content/10 bg-content/5 px-2 py-1 text-left text-[12px] text-content/80 outline-none transition-[transform,background-color,border-color] duration-150 hover:border-content/20 hover:bg-content/10 focus-visible:ring-1 focus-visible:ring-accent active:scale-96"
                >
                  {choice.problem}
                  {choice.term ? (
                    <span className="text-content/45"> · {choice.term}</span>
                  ) : null}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {points.length > 0 ? (
          <ul aria-label="Changes" role="list">
            {points.map((item, index) => (
              <PointRow key={`${item.kind}-${index}`} item={item} />
            ))}
          </ul>
        ) : null}
        {terms.length > 0 ? (
          <ul
            aria-label="Terms"
            role="list"
            className={points.length > 0 ? "mt-1" : ""}
          >
            {terms.map((item) => (
              <TermRow
                key={item.title}
                item={item}
                improve={improve}
                onOpenMenu={(picked, rect) =>
                  setMenu({
                    item: picked,
                    selection: { text: termText(picked), rect },
                  })
                }
              />
            ))}
          </ul>
        ) : null}
      </div>
      <TranscriptSelectionMenu
        selection={menu?.selection ?? null}
        addToChatLabel="Add to prompt"
        onAddToChat={
          actions?.onAddToPrompt && menu
            ? () => actions.onAddToPrompt?.(menu.item.title)
            : undefined
        }
        onAddToNotes={actions?.onAddToNotes}
        onDismiss={() => setMenu(null)}
      />
    </section>
  );
}

/** Both cards, stacked; nothing when neither has something to show. */
export function PromptModeCards({
  improve,
  termActions,
}: {
  improve: PromptImprove;
  termActions?: TermActions;
}): ReactNode {
  if (!improve.visible) return null;
  return (
    <>
      <ModeProgressCard improve={improve} />
      <LessonCard improve={improve} actions={termActions} />
    </>
  );
}
