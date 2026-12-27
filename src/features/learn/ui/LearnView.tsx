import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { OverlayNav } from "../../../app/shell/TitleBar";
import { WindowControls } from "../../../app/shell/WindowControls";
import { IS_MAC } from "../../../platform/tauri/platform";
import { useLockOverscroll } from "../../../shared/hooks/useLockOverscroll";
import { BookOpen } from "../../../shared/ui/icons";
import { SearchableSelect } from "../../../shared/ui/SearchableSelect";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { SegmentedSwitch, type SegmentedOption } from "../../../shared/ui/SegmentedSwitch";
import { Toggle } from "../../../shared/ui/Toggle";
import { questionBank, questionsFor } from "../model/bank";
import { loadLearn, removeLearn, saveLearn, useLearnState } from "../model/learnStore";
import { inFeed } from "../model/cards";
import { loadIncludeRead, loadLearnAgent, loadTermPlace, saveIncludeRead, saveLearnAgent, saveTermPlace, type LearnAgent } from "../model/prefs";
import { readCount } from "../model/termFeed";
import { startLearnSync } from "../model/learnSync";
import { waitingAttempts } from "../model/stats";
import {
  LEARN_TOPICS,
  LEARN_TRACKS,
  TOPIC_LABEL,
  TRACK_LABEL,
  type LearnMode,
  type LearnTopic,
  type LearnTrack,
  type LearnWrite,
} from "../model/types";
import { AgentChoice } from "./AgentChoice";
import { ExamplesPanel } from "./ExamplesPanel";
import { HistoryPanel } from "./HistoryPanel";
import { InteractivePane } from "./InteractivePane";
import { CloudSyncButton } from "../../cloud-sync/ui/CloudSyncButton";
import { isTyping, LearnPageContext, useLearnPage, type LearnNotice, type LearnPage } from "./learnPage";
import { MakeMore } from "./MakeMore";
import { EmptyState } from "./parts";
import { ReadPane } from "./ReadPane";
import { SavedPanel } from "./SavedPanel";
import { TermFeed } from "./TermFeed";
import { WaitingPanel } from "./WaitingPanel";

const NOTICE_MS = 6_000;

type Panel = "waiting" | "history" | "saved" | "examples";
type Section = LearnTrack | Panel;

const TRACK_OPTIONS: SegmentedOption<Section>[] = LEARN_TRACKS.map((id) => ({
  id,
  label: TRACK_LABEL[id],
}));
const MODE_OPTIONS: { value: LearnMode; label: string }[] = [
  { value: "interactive", label: "Interactive" },
  { value: "read", label: "Read" },
];

/** Where the person was, so coming back to Learn opens the same place. */
const remembered: {
  section: Section;
  mode: LearnMode;
  topics: Partial<Record<LearnTrack, LearnTopic | "all">>;
  questions: Record<string, string>;
  /** The term opened from History or Saved: it shows even when it is read. */
  opened?: string;
} = { section: "design", mode: "interactive", topics: {}, questions: {} };

function trackOf(section: Section): LearnTrack | null {
  return LEARN_TRACKS.find((track) => track === section) ?? null;
}

function Practice({ track }: { track: LearnTrack }): ReactNode {
  const { bank } = useLearnPage();
  const [mode, setMode] = useState(remembered.mode);
  const [topic, setTopic] = useState(remembered.topics[track] ?? "all");
  const pictures = track === "terminology";
  const all = questionsFor(bank, track).filter((question) => !pictures || inFeed(question));
  const topics = LEARN_TOPICS.filter((id) => all.some((question) => question.topic === id));
  const filter = topic !== "all" && topics.includes(topic) ? topic : "all";
  // The feed also gets terms without a picture, so any of them can be opened from History.
  const questions = questionsFor(bank, track, filter);
  const place = `${track}-${filter}`;
  const [includeRead, setIncludeRead] = useState(loadIncludeRead);
  const showRead = (on: boolean): void => {
    saveIncludeRead(on);
    setIncludeRead(on);
  };
  const count = readCount(questions, useLearnState().tables.card);
  const startId = pictures ? loadTermPlace(filter) : remembered.questions[place];
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        {pictures ? null : (
          <SearchableSelect
            label="Way to learn"
            variant="pill"
            searchable={false}
            options={MODE_OPTIONS}
            value={mode}
            onChange={(value) => {
              const next: LearnMode = value === "read" ? "read" : "interactive";
              remembered.mode = next;
              setMode(next);
            }}
          />
        )}
        {topics.length > 1 ? (
          <SearchableSelect
            label="Topic"
            variant="pill"
            searchable={false}
            value={filter}
            onChange={(value) => {
              const next = topics.find((id) => id === value) ?? "all";
              remembered.topics[track] = next;
              setTopic(next);
            }}
            options={[{ value: "all", label: "All topics" }, ...topics.map((id) => ({ value: id, label: TOPIC_LABEL[id] }))]}
          />
        ) : null}
        {pictures ? (
          <>
            <p className="text-[12px] tabular-nums text-content/50">
              {count.read} of {count.total} read
            </p>
            <span className="flex items-center gap-2 text-[12px] text-content/70">
              Include read
              <Toggle label="Include read" on={includeRead} onChange={showRead} />
            </span>
          </>
        ) : null}
        <div className="ml-auto">
          <MakeMore key={track} track={track} />
        </div>
      </div>
      {pictures ? (
        <TermFeed
          key={`${place}-${includeRead}`}
          questions={questions}
          startId={startId}
          opened={startId !== undefined && startId === remembered.opened}
          includeRead={includeRead}
          onIncludeRead={() => showRead(true)}
          onCurrent={(id) => saveTermPlace(filter, id)}
        />
      ) : mode === "read" ? (
        <ReadPane key={place} questions={questions} />
      ) : (
        <InteractivePane
          key={place}
          questions={questions}
          startId={startId}
          onCurrent={(id) => {
            remembered.questions[place] = id;
          }}
        />
      )}
    </div>
  );
}

function Loading(): ReactNode {
  return (
    <div aria-label="Loading" role="status" className="flex flex-col gap-4">
      {["h-6 w-48", "h-7 w-full", "h-32 w-full"].map((size) => (
        <div key={size} className={`rounded-md bg-content/[0.05] motion-safe:animate-pulse ${size}`} />
      ))}
    </div>
  );
}

/** Learn (fork, L-565): practise design, product and technical words, with AI feedback. */
export function LearnView({
  tabbed = false,
  active = true,
  besideRail = false,
  compactRail = false,
  onClose,
  onToggleSidebar,
}: {
  tabbed?: boolean;
  active?: boolean;
  besideRail?: boolean;
  compactRail?: boolean;
  onClose: () => void;
  onToggleSidebar: () => void;
}): ReactNode {
  const { status, error, tables } = useLearnState();
  const [section, setSectionState] = useState(remembered.section);
  const [agent, setAgentState] = useState(loadLearnAgent);
  const [notice, setNotice] = useState<LearnNotice | null>(null);
  /** Bumped to reopen Practice at a chosen question. */
  const [startKey, setStartKey] = useState(0);
  const lock = useLockOverscroll<HTMLDivElement>();

  useEffect(() => {
    startLearnSync();
    void loadLearn();
  }, []);

  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      event.stopPropagation();
      // The first Escape leaves the text field, so half an answer isn't closed by accident.
      if (isTyping(event.target)) (event.target as HTMLElement).blur();
      else closeRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const setSection = useCallback((next: Section): void => {
    remembered.section = next;
    setSectionState(next);
  }, []);
  const setAgent = useCallback((next: LearnAgent): void => {
    saveLearnAgent(next);
    setAgentState(next);
  }, []);
  const save = useCallback(async (...changes: LearnWrite[]): Promise<boolean> => {
    try {
      await saveLearn(...changes);
      return true;
    } catch (failure) {
      setNotice({ text: `Couldn't save. ${failure instanceof Error ? failure.message : String(failure)}` });
      return false;
    }
  }, []);
  const remove = useCallback(
    (record: LearnWrite, label?: string): void => {
      if (label) setNotice({ text: label, undo: () => void save(record) });
      removeLearn(record.kind, record.value.id).catch((failure: unknown) =>
        setNotice({ text: `Couldn't delete. ${failure instanceof Error ? failure.message : String(failure)}` }),
      );
    },
    [save],
  );

  const bank = useMemo(() => questionBank([...tables.question.values()]), [tables.question]);
  const openQuestion = useCallback(
    (id: string): void => {
      const question = bank.find((entry) => entry.id === id);
      if (!question) return;
      // Terminology has no modes: it opens at the term's card.
      if (question.track === "terminology") {
        saveTermPlace("all", id);
        remembered.opened = id;
      }
      else remembered.mode = "interactive";
      remembered.topics[question.track] = "all";
      remembered.questions[`${question.track}-all`] = id;
      setStartKey((key) => key + 1);
      setSection(question.track);
    },
    [bank, setSection],
  );

  const page = useMemo<LearnPage>(
    () => ({ active, bank, agent, setAgent, notify: setNotice, save, remove, openQuestion }),
    [active, bank, agent, setAgent, save, remove, openQuestion],
  );

  const waiting = waitingAttempts([...tables.attempt.values()]).length;
  const panels: SegmentedOption<Section>[] = [
    { id: "waiting", label: "Waiting", ...(waiting ? { count: waiting } : {}) },
    { id: "history", label: "History" },
    { id: "saved", label: "Saved" },
    { id: "examples", label: "My examples" },
  ];
  const track = trackOf(section);

  return (
    <LearnPageContext value={page}>
      <div
        role="region"
        aria-label="Learn"
        data-app-learn
        className="relative flex min-h-0 min-w-0 flex-1 flex-col text-content"
      >
        {tabbed ? null : (
          <div
            data-app-view-header
            className="flex h-10 shrink-0 select-none items-center border-b border-stroke"
            data-tauri-drag-region="deep"
          >
            {IS_MAC && compactRail ? <div className="w-4 shrink-0" /> : null}
            {IS_MAC && !besideRail ? <div className="w-[78px] shrink-0" /> : null}
            {besideRail ? null : <OverlayNav onBack={onClose} onToggleSidebar={onToggleSidebar} />}
            <div className="flex min-w-0 flex-1 items-center gap-2 px-3 text-[13px]">
              <BookOpen className="size-3.5 shrink-0 text-content/45" strokeWidth={1.75} />
              <span className="min-w-0 truncate text-content">Learn</span>
            </div>
            {IS_MAC ? null : <WindowControls />}
          </div>
        )}
        <div className="flex min-h-10 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-stroke px-3 py-1">
          <SegmentedSwitch ariaLabel="Subject" options={TRACK_OPTIONS} value={section} onChange={setSection} />
          <SegmentedSwitch ariaLabel="Your work" options={panels} value={section} onChange={setSection} />
          <div className="ml-auto flex min-w-0 items-center gap-1">
            <CloudSyncButton space="learn" active={active} />
            <AgentChoice />
          </div>
        </div>
        <div ref={lock} data-learn-scroll className="min-h-0 flex-1 overflow-y-auto overscroll-none">
          <div className="mx-auto w-full max-w-[760px] px-4 pb-20 pt-6 sm:px-6">
            {status === "error" ? (
              <EmptyState title="Couldn't open your learning data">
                <p>{error}</p>
                <SecondaryButton onClick={() => void loadLearn()}>Try again</SecondaryButton>
              </EmptyState>
            ) : status !== "ready" ? (
              <Loading />
            ) : track ? (
              <Practice key={`${track}-${startKey}`} track={track} />
            ) : section === "waiting" ? (
              <WaitingPanel />
            ) : section === "history" ? (
              <HistoryPanel />
            ) : section === "saved" ? (
              <SavedPanel />
            ) : (
              <ExamplesPanel />
            )}
          </div>
        </div>
        <div role="status" className="pointer-events-none absolute inset-x-0 bottom-5 flex justify-center px-4">
          {notice ? (
            <div className="agent-chat-fade-in pointer-events-auto flex max-w-full items-center gap-3 rounded-lg border border-content/10 bg-background-base/90 py-2 pl-3 pr-2 text-[12px] text-content/80 shadow-lg backdrop-blur-md">
              <span className="min-w-0 break-words py-0.5">{notice.text}</span>
              {notice.undo ? (
                <SecondaryButton
                  onClick={() => {
                    notice.undo?.();
                    setNotice(null);
                  }}
                >
                  Undo
                </SecondaryButton>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </LearnPageContext>
  );
}
