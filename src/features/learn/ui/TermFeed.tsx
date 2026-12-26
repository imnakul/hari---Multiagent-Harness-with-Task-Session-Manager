import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, ChevronLeft, ChevronRight, MessageSquare } from "../../../shared/ui/icons";
import { RevealHeight } from "../../../shared/ui/RevealHeight";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { AgentMarkdown } from "../../sessions/ui/AgentMarkdown";
import { inFeed, termCard } from "../model/cards";
import { termFacts } from "../model/cards/facts";
import { askPanels } from "../model/cards/pictures";
import { getLearnState, useLearnState } from "../model/learnStore";
import { markCard, seenCard, termFeed, withNewTerms, type FeedItem } from "../model/termFeed";
import { TOPIC_LABEL, type LearnQuestion } from "../model/types";
import { SaveTerm, Trust } from "./AnswerBlock";
import { Discussion } from "./Discussion";
import { useLearnPage } from "./learnPage";
import { useOnScreen, useReducedMotion } from "./motion";
import { ActionRow, EmptyState, FOCUS_RING, IconAction } from "./parts";
import { SceneView } from "./SceneView";
import { TermFacts } from "./TermFacts";
import { DragPicture, SideLabel, TermPicture } from "./TermPicture";

const CARD = "flex flex-col gap-5 rounded-xl border p-5";
/** A read card loses its fill and its bright title. */
const NEW_CARD = "border-content/10 bg-content/[0.05] backdrop-blur-sm";
const READ_CARD = "border-dashed border-content/15";
const READ_MS = 1_200;

/** Terms already counted as seen since the app started. */
const noted = new Set<string>();

function TermCardView({ question, read }: { question: LearnQuestion; read: boolean }): ReactNode {
  const { active, save } = useLearnPage();
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const moving = useOnScreen(ref) && active && !reduced;
  const [asking, setAsking] = useState(false);
  const card = useMemo(() => termCard(question), [question]);
  const facts = termFacts(question.id);
  const { term, examples = [] } = question;

  useEffect(() => {
    if (!active || noted.has(question.id)) return;
    const timer = window.setTimeout(() => {
      noted.add(question.id);
      const known = getLearnState().tables.card.get(question.id);
      void save({ kind: "card", value: seenCard(known, question.id, Date.now()) });
    }, READ_MS);
    return () => window.clearTimeout(timer);
  }, [active, question.id, save]);

  return (
    <article ref={ref} aria-label={term?.term ?? question.prompt} className={`${CARD} ${read ? READ_CARD : NEW_CARD}`}>
      <header className="flex flex-col gap-1">
        <p className="flex justify-between text-[11px] text-content/45">
          {TOPIC_LABEL[question.topic]}
          {read ? (
            <span className="inline-flex items-center gap-1">
              <Check aria-hidden className="size-3" strokeWidth={2} />
              Read
            </span>
          ) : null}
        </p>
        <h2 className={`text-balance text-[18px] font-medium leading-snug ${read ? "text-content/65" : "text-content"}`}>{term?.term ?? question.prompt}</h2>
        {card.rule ? <p className="text-pretty text-[14px] leading-relaxed text-content/75">{card.rule}</p> : null}
      </header>
      {card.drag && card.picture?.kind === "value" ? (
        <DragPicture picture={card.picture} drag={card.drag} moving={moving} />
      ) : card.picture ? (
        <TermPicture picture={card.picture} moving={moving} />
      ) : null}
      <AgentMarkdown text={question.answer} className="text-[13px] leading-relaxed" />
      <TermFacts facts={facts} />
      {term ? (
        <dl className="grid grid-cols-1 gap-3 border-t border-content/10 pt-4 text-[13px] leading-relaxed sm:grid-cols-2">
          <div>
            <dt className="text-[11px] text-content/45">What you&apos;d say</dt>
            <dd className="mt-0.5 text-content/80">{term.say}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-content/45">What to ask for</dt>
            <dd className="mt-0.5 text-content">{term.ask}</dd>
          </div>
          {examples[0] ? (
            <div className="sm:col-span-2">
              <dt className="text-[11px] text-content/45">For example</dt>
              <dd className="mt-0.5">
                <AgentMarkdown text={examples[0]} className="text-[13px] leading-relaxed" />
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      <div>
        <ActionRow left={facts.some((fact) => fact.source?.url === question.source?.url) ? null : <Trust question={question} />}>
          <SaveTerm question={question} />
          <SecondaryButton aria-expanded={asking} onClick={() => setAsking((open) => !open)}>
            <MessageSquare aria-hidden className="size-3.5" strokeWidth={1.75} />
            Ask
          </SecondaryButton>
        </ActionRow>
        <RevealHeight open={asking}>
          <div className="pt-4">
            <Discussion question={question} answerShown />
          </div>
        </RevealHeight>
      </div>
    </article>
  );
}

/** One tap, no score: which of the two drawings is right? */
function WhichCard({ item }: { item: Extract<FeedItem, { kind: "which" }> }): ReactNode {
  const { active } = useLearnPage();
  const { question, rightFirst } = item;
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const moving = useOnScreen(ref) && active && !reduced;
  const [picked, setPicked] = useState<number | null>(null);
  const { rule, picture } = useMemo(() => termCard(question), [question]);
  const panels = useMemo(() => {
    const all = picture ? askPanels(picture) : [];
    const right = all.filter((panel) => panel.good);
    const wrong = all.filter((panel) => !panel.good);
    return rightFirst ? [...right, ...wrong] : [...wrong, ...right];
  }, [picture, rightFirst]);
  return (
    <article ref={ref} aria-label="Which one is right?" className={`${CARD} ${NEW_CARD}`}>
      <header className="flex flex-col gap-1">
        <p className="text-[11px] text-content/45">{question.term?.term}</p>
        <h2 className="text-[18px] font-medium leading-snug text-content">Which one is right?</h2>
      </header>
      <div className="grid grid-cols-2 gap-4">
        {panels.map((panel, index) => (
          <button
            key={index}
            type="button"
            aria-label={picked === null ? `Drawing ${index + 1}` : `Drawing ${index + 1}: ${panel.label}`}
            aria-pressed={picked === index}
            onClick={() => setPicked((before) => before ?? index)}
            className={`flex min-w-0 flex-col gap-2 rounded-lg border p-3 transition-[scale,background-color,border-color] duration-150 ${FOCUS_RING} ${
              picked === null
                ? "border-content/10 hover:bg-content/[0.04] active:scale-96"
                : picked === index
                  ? "cursor-default border-content/35"
                  : "cursor-default border-transparent"
            }`}
          >
            <SceneView scene={panel.scene} moving={moving} maxWidth={320} />
            {picked === null ? null : <SideLabel label={panel.label} good={panel.good === true} />}
          </button>
        ))}
      </div>
      <p role="status" className="min-h-10 text-pretty text-center text-[13px] leading-relaxed text-content/75">
        {picked === null ? (
          <span className="text-content/45">Pick one, or go on to the next.</span>
        ) : (
          `${panels[picked].good ? "Yes." : "Not this one."} ${rule}`
        )}
      </p>
    </article>
  );
}

/** Keys belong to whatever is being typed in, dragged or picked from. */
function usesArrows(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    target.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="radiogroup"], [role="tablist"], [role="listbox"], [role="menu"]') !== null
  );
}

/** Terminology as picture cards, one at a time (fork, L-570, L-571). */
export function TermFeed({
  questions,
  startId,
  opened,
  includeRead,
  onIncludeRead,
  onCurrent,
}: {
  questions: readonly LearnQuestion[];
  startId?: string;
  /** `startId` was chosen in History or Saved, so it shows even when it is read. */
  opened: boolean;
  includeRead: boolean;
  onIncludeRead: () => void;
  onCurrent: (id: string) => void;
}): ReactNode {
  const { active, save } = useLearnPage();
  const still = useReducedMotion();
  const seen = useLearnState().tables.card;
  // Built once, so a card marked as read stays where it is.
  const [feed, setFeed] = useState(() =>
    termFeed(questions, getLearnState().tables.card, { first: startId, opened, includeRead, still }),
  );
  const [key, setKey] = useState(feed[0].key);
  const [back, setBack] = useState(false);
  const at = Math.max(0, feed.findIndex((item) => item.key === key));
  const item = feed[at];
  const latest = useRef(key);
  latest.current = key;
  useEffect(() => {
    setFeed((before) => withNewTerms(before, questions, latest.current));
  }, [questions]);

  const place = useRef(onCurrent);
  place.current = onCurrent;
  useEffect(() => {
    if (item.kind === "term") place.current(item.question.id);
  }, [item]);

  const row = useRef<HTMLDivElement>(null);
  const go = (index: number): void => {
    const next = feed[index];
    if (!next) return;
    setBack(index < at);
    setKey(next.key);
    row.current?.closest("[data-learn-scroll]")?.scrollTo?.({ top: 0 });
  };
  const step = useRef(go);
  step.current = go;
  const now = useRef(at);
  now.current = at;
  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (usesArrows(event.target)) return;
      event.preventDefault();
      step.current(now.current + (event.key === "ArrowRight" ? 1 : -1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active]);

  const isRead = (question: LearnQuestion): boolean => seen.get(question.id)?.readAt !== undefined;
  const cards = questions.filter((question) => inFeed(question));
  const allRead = cards.length > 0 && cards.every(isRead);
  const read = item.kind === "term" && isRead(item.question);
  return (
    <div className="flex flex-col gap-3">
      {feed.length > 1 ? (
        <div ref={row} className="flex items-center gap-1">
          <IconAction icon={ChevronLeft} label="Previous card (←)" disabled={at === 0} onClick={() => go(at - 1)} />
          <IconAction icon={ChevronRight} label="Next card (→)" disabled={at === feed.length - 1} onClick={() => go(at + 1)} />
          {item.kind === "term" ? (
            <div className="ml-auto">
              <SecondaryButton
                aria-pressed={read}
                onClick={() => {
                  const { id } = item.question;
                  void save({ kind: "card", value: markCard(getLearnState().tables.card.get(id), id, Date.now(), !read) });
                }}
              >
                <Check aria-hidden className="size-3.5" strokeWidth={1.75} />
                {read ? "Read" : "Mark as read"}
              </SecondaryButton>
            </div>
          ) : null}
        </div>
      ) : null}
      <div
        key={item.key}
        className={`transition-[opacity,translate] duration-200 ease-out motion-reduce:transition-none starting:opacity-0 ${
          back ? "starting:-translate-x-3" : "starting:translate-x-3"
        }`}
      >
        {item.kind === "term" ? (
          <TermCardView question={item.question} read={read} />
        ) : item.kind === "which" ? (
          <WhichCard item={item} />
        ) : allRead && !includeRead ? (
          <EmptyState title={`You've read all ${cards.length} cards`}>
            Make more, or go through these again.
            <SecondaryButton onClick={onIncludeRead}>Include read</SecondaryButton>
          </EmptyState>
        ) : feed.length > 1 ? (
          <EmptyState title="That was the last card">
            “Make more” adds new ones.
            <SecondaryButton
              onClick={() => {
                const next = termFeed(questions, getLearnState().tables.card, { includeRead, still });
                setFeed(next);
                setKey(next[0].key);
              }}
            >
              Start again
            </SecondaryButton>
          </EmptyState>
        ) : (
          <EmptyState title="No cards here yet">Make some with “Make more”.</EmptyState>
        )}
      </div>
    </div>
  );
}
