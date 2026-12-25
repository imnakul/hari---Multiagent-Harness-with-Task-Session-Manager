import { useEffect, useRef, useState, type ReactNode } from "react";
import { RevealHeight } from "../../../shared/ui/RevealHeight";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { WEEKLY_EXERCISE_ID } from "../model/bank";
import { useLearnState } from "../model/learnStore";
import { cardQueue, nextDueAt, reviewCard, untilLabel } from "../model/schedule";
import { TOPIC_LABEL, type LearnCard, type LearnQuestion } from "../model/types";
import { AnswerBlock } from "./AnswerBlock";
import { Discussion } from "./Discussion";
import { isTyping, useLearnPage } from "./learnPage";
import { ActionRow, EmptyState, FOCUS_RING, PrimaryButton, SaveButton } from "./parts";

const TICK = 30_000;

/** The card on screen: which one, and how its answer was opened. */
type Shown = { id: string; answer: "hidden" | "clicked" | "key" };

/** Flashcards: think, reveal, then say if you knew it. Missed cards return sooner. */
export function ReadPane({ questions }: { questions: readonly LearnQuestion[] }): ReactNode {
  const { active, save, remove } = useLearnPage();
  const { card: cards } = useLearnState().tables;
  const [now, setNow] = useState(() => Date.now());
  const [shown, setShown] = useState<Shown | null>(null);
  /** Cards left in a "Review anyway" round. */
  const [extra, setExtra] = useState<readonly string[]>([]);
  const [last, setLast] = useState<{ id: string; before?: LearnCard; extra: readonly string[] } | null>(null);
  const reveal = useRef<HTMLButtonElement>(null);
  const [focusReveal, setFocusReveal] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), TICK);
    return () => window.clearInterval(timer);
  }, []);

  // The weekly exercise needs a screen of your own, so it isn't a flashcard.
  const deck = questions.filter((question) => question.id !== WEEKLY_EXERCISE_ID);
  const queue = cardQueue(deck, cards, now);
  const held = deck.find((question) => question.id === shown?.id);
  const question = held ?? deck.find((entry) => entry.id === extra[0]) ?? queue[0];
  // Hold on to this card, so another one becoming due doesn't replace it mid-thought.
  if (question && shown?.id !== question.id) setShown({ id: question.id, answer: "hidden" });
  const answer = question && shown?.id === question.id ? shown.answer : "hidden";

  const grade = (knew: boolean): void => {
    if (!question || answer === "hidden") return;
    const at = Date.now();
    const before = cards.get(question.id);
    setLast({ id: question.id, before, extra });
    setExtra(extra.filter((id) => id !== question.id));
    setNow(at);
    setShown(null);
    setFocusReveal(true);
    void save({ kind: "card", value: reviewCard(before, question.id, knew, at) });
  };
  const undo = (): void => {
    if (!last) return;
    const graded = cards.get(last.id);
    if (last.before) void save({ kind: "card", value: last.before });
    else if (graded) remove({ kind: "card", value: graded });
    setExtra(last.extra);
    setShown({ id: last.id, answer: "key" });
    setLast(null);
  };

  // Grading removes the button that had focus; the next card takes it.
  useEffect(() => {
    if (!focusReveal) return;
    setFocusReveal(false);
    reveal.current?.focus({ preventScroll: true });
  }, [focusReveal]);

  const keys = useRef<(event: KeyboardEvent) => void>(() => undefined);
  keys.current = (event) => {
    if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (isTyping(event.target)) return;
    if (event.key === " " && question && answer === "hidden") {
      const target = event.target;
      if (target instanceof HTMLButtonElement && target !== reveal.current) return;
      event.preventDefault();
      setShown({ id: question.id, answer: "key" });
    } else if (event.key === "1" || event.key === "2") {
      if (answer === "hidden") return;
      event.preventDefault();
      grade(event.key === "2");
    }
  };
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent): void => keys.current(event);
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active]);

  const undoButton = last ? <SecondaryButton onClick={undo}>Undo last</SecondaryButton> : null;

  if (!question) {
    const next = nextDueAt(deck, cards);
    return deck.length ? (
      <EmptyState title="You're done for now">
        {next === null ? null : <p>The next card comes back {untilLabel(next, now)}.</p>}
        <div className="flex gap-2">
          {undoButton}
          <SecondaryButton
            onClick={() =>
              setExtra(
                [...deck]
                  .sort((a, b) => (cards.get(a.id)?.dueAt ?? 0) - (cards.get(b.id)?.dueAt ?? 0))
                  .map((entry) => entry.id),
              )
            }
          >
            Review anyway
          </SecondaryButton>
        </div>
      </EmptyState>
    ) : (
      <EmptyState title="No cards here yet" />
    );
  }

  const left = extra.length || queue.length;
  return (
    <article className="flex flex-col gap-4">
      <div className="flex min-h-7 items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-[11px] text-content/45">
          {TOPIC_LABEL[question.topic]} · {left} {left === 1 ? "card" : "cards"} left
        </span>
        {undoButton}
        <SaveButton
          item={{
            id: `question-${question.id}`,
            kind: "question",
            title: question.prompt,
            body: "",
            questionId: question.id,
          }}
        />
      </div>
      <h2 className="text-balance text-[17px] font-medium leading-snug text-content">{question.prompt}</h2>
      {answer === "hidden" ? (
        <button
          ref={reveal}
          type="button"
          onClick={(event) =>
            // Pressing Enter also clicks; keyboard use skips the animation.
            setShown({ id: question.id, answer: event.detail === 0 ? "key" : "clicked" })
          }
          className={`flex min-h-32 w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-content/15 text-[13px] text-content/60 transition-[transform,color,background-color] duration-150 hover:bg-content/[0.03] hover:text-content active:scale-[0.99] ${FOCUS_RING}`}
        >
          Show answer
          <span className="text-[11px] text-content/40">Say it in your head first · Space</span>
        </button>
      ) : (
        <div key={question.id} className="flex flex-col gap-5">
          <RevealHeight animateIn={answer === "clicked"}>
            <AnswerBlock question={question} />
          </RevealHeight>
          <ActionRow left={<span className="text-[11px] text-content/40">1 = Not yet · 2 = Knew it</span>}>
            <SecondaryButton title="1" onClick={() => grade(false)}>
              Not yet
            </SecondaryButton>
            <PrimaryButton title="2" onClick={() => grade(true)}>
              Knew it
            </PrimaryButton>
          </ActionRow>
          <Discussion question={question} answerShown />
        </div>
      )}
    </article>
  );
}
