import { useState, type ReactNode } from "react";
import { ChevronRight, Trash2 } from "../../../shared/ui/icons";
import { RevealHeight } from "../../../shared/ui/RevealHeight";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { historyEntries, type LearnHistoryEntry } from "../model/history";
import { feedbackJob, isRunning } from "../model/jobKeys";
import { useLearnJobs } from "../model/learnJobs";
import { useLearnState } from "../model/learnStore";
import { trackScore, weakTopics } from "../model/stats";
import {
  LEARN_TRACKS,
  TOPIC_LABEL,
  TRACK_LABEL,
  type LearnAttempt,
} from "../model/types";
import { TalkMessages } from "./Discussion";
import { FeedbackCard } from "./FeedbackCard";
import { useLearnPage } from "./learnPage";
import { dayLabel, EmptyState, FOCUS_RING, IconAction, PanelHeading, ScoreMark } from "./parts";

function Summary({ attempts }: { attempts: readonly LearnAttempt[] }): ReactNode {
  const weak = weakTopics(attempts);
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-content/10 bg-content/[0.03] p-4">
      <dl className="grid grid-cols-3 gap-3">
        {LEARN_TRACKS.map((track) => {
          const { average, answered } = trackScore(attempts, track);
          return (
            <div key={track}>
              <dt className="text-[11px] text-content/45">{TRACK_LABEL[track]}</dt>
              <dd className="mt-0.5 text-[17px] font-medium tabular-nums text-content">
                {average === null ? "–" : average.toFixed(1)}
                <span className="text-[11px] font-normal text-content/45"> of 3 · {answered} answered</span>
              </dd>
            </div>
          );
        })}
      </dl>
      {weak.length ? (
        <p className="text-[12px] text-content/60">
          <span className="text-content/45">Practise next: </span>
          {weak.map((entry) => `${TOPIC_LABEL[entry.topic]} (${entry.average.toFixed(1)})`).join(", ")}
        </p>
      ) : null}
    </div>
  );
}

function HistoryRow({ entry }: { entry: LearnHistoryEntry }): ReactNode {
  const { bank, openQuestion, remove } = useLearnPage();
  const jobs = useLearnJobs();
  const [open, setOpen] = useState(false);
  const { attempts, talk } = entry;
  const score = attempts.find((attempt) => attempt.feedback)?.feedback?.score;
  const exists = bank.some((question) => question.id === entry.questionId);
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={`flex w-full items-center gap-2 rounded-md px-2 py-2.5 text-left transition-colors duration-100 hover:bg-content/[0.04] ${FOCUS_RING}`}
      >
        <ChevronRight
          aria-hidden
          className={`size-3.5 shrink-0 text-content/45 transition-transform duration-200 motion-reduce:transition-none ${
            open ? "rotate-90" : ""
          }`}
          strokeWidth={1.75}
        />
        <span className="min-w-0 flex-1 truncate text-[13px] text-content">{entry.prompt}</span>
        {score !== undefined ? (
          <ScoreMark score={score} />
        ) : (
          <span className="text-[11px] text-content/45">{attempts.length ? "Waiting" : "Discussion"}</span>
        )}
        <span className="w-20 shrink-0 text-right text-[11px] tabular-nums text-content/45">
          {dayLabel(entry.at)}
        </span>
      </button>
      <RevealHeight open={open}>
        <div className="flex flex-col gap-5 py-3 pl-8 pr-2">
          <p className="text-[13px] leading-relaxed text-content">{entry.prompt}</p>
          {attempts.map((attempt, index) => (
            <div key={attempt.id} className="flex flex-col gap-3">
              <div className="flex items-center">
                <p className="min-w-0 flex-1 text-[11px] text-content/45">
                  {attempts.length > 1 ? `Answer ${attempts.length - index}` : "Your answer"} ·{" "}
                  {dayLabel(attempt.createdAt)}
                </p>
                <IconAction
                  icon={Trash2}
                  label="Delete answer"
                  disabled={isRunning(jobs, feedbackJob(attempt.id))}
                  onClick={() => remove({ kind: "attempt", value: attempt }, "Answer deleted")}
                />
              </div>
              <p className="whitespace-pre-wrap break-words border-l-2 border-content/15 pl-3 text-[13px] leading-relaxed text-content/75">
                {attempt.answer}
              </p>
              <FeedbackCard attempt={attempt} />
            </div>
          ))}
          {talk ? (
            <div className="flex flex-col gap-3">
              <p className="text-[11px] text-content/45">Discussion</p>
              <TalkMessages talk={talk} animateFrom={talk.messages.length} />
            </div>
          ) : null}
          {exists ? (
            <div className="flex">
              <SecondaryButton onClick={() => openQuestion(entry.questionId)}>Open question</SecondaryButton>
            </div>
          ) : null}
        </div>
      </RevealHeight>
    </li>
  );
}

export function HistoryPanel(): ReactNode {
  const { tables } = useLearnState();
  const attempts = [...tables.attempt.values()];
  const entries = historyEntries(attempts, tables.talk);
  if (!entries.length) {
    return (
      <EmptyState title="No history yet">
        <p>Every answer, score and discussion is kept here, with the topics to practise next.</p>
      </EmptyState>
    );
  }
  return (
    <section className="flex flex-col gap-4">
      <PanelHeading title="History" />
      <Summary attempts={attempts} />
      <ul className="-mx-2 flex flex-col">
        {entries.map((entry) => (
          <HistoryRow key={entry.questionId} entry={entry} />
        ))}
      </ul>
    </section>
  );
}
