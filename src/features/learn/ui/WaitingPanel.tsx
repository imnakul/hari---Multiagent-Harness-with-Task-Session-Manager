import type { ReactNode } from "react";
import { Trash2 } from "../../../shared/ui/icons";
import { feedbackJob, isRunning } from "../model/jobKeys";
import { requestFeedback, useLearnJobs } from "../model/learnJobs";
import { useLearnState } from "../model/learnStore";
import { waitingAttempts } from "../model/stats";
import { FeedbackStatus } from "./InteractivePane";
import { useLearnPage } from "./learnPage";
import { dayLabel, EmptyState, IconAction, PanelHeading, PrimaryButton, QuestionLink } from "./parts";

export function WaitingPanel(): ReactNode {
  const { agent, remove } = useLearnPage();
  const waiting = waitingAttempts([...useLearnState().tables.attempt.values()]);
  const jobs = useLearnJobs();
  const idle = waiting.filter((attempt) => !isRunning(jobs, feedbackJob(attempt.id)));
  if (!waiting.length) {
    return (
      <EmptyState title="Nothing is waiting">
        <p>Answers you save for later show up here, so you can get feedback on several at once.</p>
      </EmptyState>
    );
  }
  return (
    <section className="flex flex-col gap-4">
      <PanelHeading title="Waiting for feedback">
        <PrimaryButton
          disabled={!idle.length}
          onClick={() => void requestFeedback(idle.map((attempt) => attempt.id), agent)}
        >
          {idle.length > 1 ? `Get feedback on all ${idle.length}` : "Get feedback"}
        </PrimaryButton>
      </PanelHeading>
      <ul className="flex flex-col divide-y divide-stroke">
        {waiting.map((attempt) => (
          <li key={attempt.id} className="flex flex-col gap-2 py-4 first:pt-0">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <QuestionLink id={attempt.questionId} prompt={attempt.prompt} />
                <p className="mt-1 line-clamp-3 whitespace-pre-wrap break-words text-[12px] leading-relaxed text-content/60">
                  {attempt.answer}
                </p>
              </div>
              <span className="shrink-0 py-1 text-[11px] text-content/45">{dayLabel(attempt.createdAt)}</span>
              <IconAction
                icon={Trash2}
                label="Delete answer"
                disabled={isRunning(jobs, feedbackJob(attempt.id))}
                onClick={() => remove({ kind: "attempt", value: attempt }, "Answer deleted")}
              />
            </div>
            <FeedbackStatus attempt={attempt} />
          </li>
        ))}
      </ul>
    </section>
  );
}
