import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MessageSquare } from "../../../shared/ui/icons";
import { RevealHeight } from "../../../shared/ui/RevealHeight";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { AgentMarkdown } from "../../sessions/ui/AgentMarkdown";
import { termCard } from "../model/cards";
import { askPanels } from "../model/cards/pictures";
import { getLearnState } from "../model/learnStore";
import { seenCard, termFeed, withNewTerms, type FeedItem } from "../model/termFeed";
import { TOPIC_LABEL, type LearnQuestion } from "../model/types";
import { SaveTerm, Trust } from "./AnswerBlock";
import { Discussion } from "./Discussion";
import { useLearnPage } from "./learnPage";
import { useOnScreen, useReducedMotion } from "./motion";
import { ActionRow, EmptyState, FOCUS_RING } from "./parts";
import { SceneView } from "./SceneView";
import { DragPicture, SideLabel, TermPicture } from "./TermPicture";

const CARD = "flex flex-col gap-5 rounded-xl border border-content/10 bg-content/[0.03] p-5 backdrop-blur-sm";
/** Only the middle of the page counts as reading. */
const READING = "-45% 0px -45% 0px";
const READ_MS = 1_200;
const PAGE_SIZE = 8;

/** Terms already counted as seen since the app started. */
const noted = new Set<string>();

function TermCardView({ question, onRead }: { question: LearnQuestion; onRead: (id: string) => void }): ReactNode {
  const { active, save } = useLearnPage();
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const moving = useOnScreen(ref) && active && !reduced;
  const reading = useOnScreen(ref, READING) && active;
  const [asking, setAsking] = useState(false);
  const card = useMemo(() => termCard(question), [question]);
  const { term, examples = [] } = question;

  const read = useRef(onRead);
  read.current = onRead;
  useEffect(() => {
    if (!reading) return;
    read.current(question.id);
    if (noted.has(question.id)) return;
    const timer = window.setTimeout(() => {
      noted.add(question.id);
      const known = getLearnState().tables.card.get(question.id);
      void save({ kind: "card", value: seenCard(known, question.id, Date.now()) });
    }, READ_MS);
    return () => window.clearTimeout(timer);
  }, [question.id, reading, save]);

  return (
    <article ref={ref} aria-label={term?.term ?? question.prompt} className={CARD}>
      <header className="flex flex-col gap-1">
        <p className="text-[11px] text-content/45">{TOPIC_LABEL[question.topic]}</p>
        <h2 className="text-balance text-[18px] font-medium leading-snug text-content">{term?.term ?? question.prompt}</h2>
        {card.rule ? <p className="text-pretty text-[14px] leading-relaxed text-content/75">{card.rule}</p> : null}
      </header>
      {card.drag && card.picture?.kind === "value" ? (
        <DragPicture picture={card.picture} drag={card.drag} moving={moving} />
      ) : card.picture ? (
        <TermPicture picture={card.picture} moving={moving} />
      ) : null}
      <AgentMarkdown text={question.answer} className="text-[13px] leading-relaxed" />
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
        <ActionRow left={<Trust question={question} />}>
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
    <article ref={ref} aria-label="Which one is right?" className={CARD}>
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
          <span className="text-content/45">Tap one, or just scroll on.</span>
        ) : (
          `${panels[picked].good ? "Yes." : "Not this one."} ${rule}`
        )}
      </p>
    </article>
  );
}

/** Terminology as a scrolling column of picture cards (fork, L-570). */
export function TermFeed({
  questions,
  startId,
  onCurrent,
}: {
  questions: readonly LearnQuestion[];
  startId?: string;
  onCurrent: (id: string) => void;
}): ReactNode {
  const still = useReducedMotion();
  // Built once, so nothing moves around while reading.
  const [feed, setFeed] = useState(() => termFeed(questions, getLearnState().tables.card, { first: startId, still }));
  const [shown, setShown] = useState(PAGE_SIZE);
  const current = useRef(startId);
  useEffect(() => {
    setFeed((before) => withNewTerms(before, questions, current.current));
  }, [questions]);

  const end = useRef<HTMLDivElement>(null);
  const nearEnd = useOnScreen(end, "0px 0px 1200px 0px");
  useEffect(() => {
    if (nearEnd) setShown((count) => Math.min(feed.length, count + PAGE_SIZE));
  }, [feed.length, nearEnd]);

  if (!feed.length) return <EmptyState title="No cards here yet">Make some with “Make more”.</EmptyState>;
  return (
    <div className="flex flex-col gap-6">
      {feed.slice(0, shown).map((item) =>
        item.kind === "term" ? (
          <TermCardView
            key={item.key}
            question={item.question}
            onRead={(id) => {
              current.current = id;
              onCurrent(id);
            }}
          />
        ) : item.kind === "which" ? (
          <WhichCard key={item.key} item={item} />
        ) : (
          <p key={item.key} className="py-4 text-center text-[12px] text-content/50">
            You&apos;ve seen everything new. These are cards from before, oldest first.
          </p>
        ),
      )}
      <div ref={end} aria-hidden className="h-px" />
      {shown >= feed.length ? (
        <p className="pb-6 text-center text-[12px] text-content/50">That&apos;s all of them. “Make more” adds new cards.</p>
      ) : null}
    </div>
  );
}
