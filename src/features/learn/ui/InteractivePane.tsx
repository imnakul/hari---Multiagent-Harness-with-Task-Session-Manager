import { useState, type ReactNode } from "react";
import { MOD } from "../../../platform/tauri/platform";
import { ChevronLeft, ChevronRight, Trash2 } from "../../../shared/ui/icons";
import { RevealHeight } from "../../../shared/ui/RevealHeight";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { Shimmer } from "../../../shared/ui/Shimmer";
import { WEEKLY_EXERCISE_ID } from "../model/bank";
import { feedbackJob, isRunning } from "../model/jobKeys";
import { requestFeedback, stopLearnJob, useLearnJobs } from "../model/learnJobs";
import { useLearnState } from "../model/learnStore";
import { loadDraft, saveDraft } from "../model/prefs";
import { latestAttempts, practiceOrder, weeklyExerciseDue } from "../model/stats";
import { TOPIC_LABEL, type LearnAttempt, type LearnQuestion } from "../model/types";
import { AnswerBlock } from "./AnswerBlock";
import { Discussion } from "./Discussion";
import { FeedbackCard } from "./FeedbackCard";
import { useLearnPage } from "./learnPage";
import { ActionRow, EmptyState, FIELD, IconAction, PrimaryButton, SaveButton } from "./parts";

/** Where feedback for one answer stands: on its way, failed, or not asked for yet. */
export function FeedbackStatus({
  attempt,
  left,
  onEdit,
}: {
  attempt: LearnAttempt;
  /** Shown at the start of the button row. */
  left?: ReactNode;
  onEdit?: () => void;
}): ReactNode {
  const { agent } = useLearnPage();
  const jobs = useLearnJobs();
  const key = feedbackJob(attempt.id);
  const job = jobs.get(key);
  if (attempt.feedback) return null;
  return (
    <div role="status" className="flex flex-col gap-2 text-[12px]">
      {job?.state === "failed" ? <p className="text-red-400">{job.message}</p> : null}
      <ActionRow left={left}>
        {isRunning(jobs, key) ? (
          <>
            <Shimmer>Reading your answer…</Shimmer>
            <SecondaryButton onClick={() => stopLearnJob(key)}>Stop</SecondaryButton>
          </>
        ) : (
          <>
            {job?.state === "failed" ? null : (
              <span className="text-content/50">Saved in Waiting</span>
            )}
            {onEdit ? <SecondaryButton onClick={onEdit}>Edit answer</SecondaryButton> : null}
            <PrimaryButton onClick={() => void requestFeedback([attempt.id], agent)}>
              {job?.state === "failed" ? "Try again" : "Get feedback now"}
            </PrimaryButton>
          </>
        )}
      </ActionRow>
    </div>
  );
}

function AnswerForm({
  question,
  previous,
  left,
  onDone,
  onCancel,
}: {
  question: LearnQuestion;
  /** The answer being edited or improved. */
  previous?: LearnAttempt;
  left: ReactNode;
  onDone: () => void;
  onCancel?: () => void;
}): ReactNode {
  const { agent, save } = useLearnPage();
  const [text, setText] = useState(() => loadDraft(question.id) || previous?.answer || "");
  const [saving, setSaving] = useState(false);
  const missing = previous?.feedback?.missing;

  const submit = async (now: boolean): Promise<void> => {
    const answer = text.trim();
    if (!answer || saving) return;
    // An answer still waiting is edited in place; a marked one becomes a new attempt.
    const waiting = previous && !previous.feedback ? previous : undefined;
    const attempt: LearnAttempt = {
      id: waiting?.id ?? crypto.randomUUID(),
      questionId: question.id,
      prompt: question.prompt,
      track: question.track,
      topic: question.topic,
      answer,
      createdAt: Date.now(),
    };
    setSaving(true);
    const saved = await save({ kind: "attempt", value: attempt });
    setSaving(false);
    if (!saved) return;
    saveDraft(question.id, "");
    if (now) void requestFeedback([attempt.id], agent);
    onDone();
  };

  return (
    <div className="flex flex-col gap-3">
      {missing ? (
        <p className="text-[12px] leading-relaxed text-content/60">
          <span className="text-content/45">Missing last time: </span>
          {missing}
          <span className="mt-1 block text-content/45">
            Add what was missing and get a new score. Your earlier answer stays in History.
          </span>
        </p>
      ) : null}
      <textarea
        value={text}
        rows={5}
        aria-label="Your answer"
        placeholder="Say it like you would in an interview: your idea, the term for it, and one example."
        onChange={(event) => {
          setText(event.target.value);
          saveDraft(question.id, event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey)) return;
          event.preventDefault();
          void submit(true);
        }}
        className={`${FIELD} field-sizing-content max-h-[50vh] min-h-32 resize-none`}
      />
      <ActionRow left={left}>
        {onCancel ? (
          <SecondaryButton
            onClick={() => {
              saveDraft(question.id, "");
              onCancel();
            }}
          >
            Cancel
          </SecondaryButton>
        ) : null}
        <SecondaryButton disabled={saving || !text.trim()} onClick={() => void submit(false)}>
          Save for later
        </SecondaryButton>
        <PrimaryButton
          title={`${MOD}Enter`}
          disabled={saving || !text.trim()}
          onClick={() => void submit(true)}
        >
          Get feedback now
        </PrimaryButton>
      </ActionRow>
    </div>
  );
}

function PracticeQuestion({
  question,
  attempt,
  onNext,
}: {
  question: LearnQuestion;
  attempt?: LearnAttempt;
  onNext: () => void;
}): ReactNode {
  // A half-written improvement opens again where it was left.
  const [writing, setWriting] = useState(() => attempt !== undefined && loadDraft(question.id) !== "");
  const [shown, setShown] = useState(false);
  const form = !attempt || writing;
  // Feedback that was already here is simply shown; new feedback grows in.
  const [markedOnOpen] = useState(attempt?.feedback?.at);
  const modelAnswer = (
    <SecondaryButton aria-expanded={shown} onClick={() => setShown((value) => !value)}>
      {shown ? "Hide model answer" : "Show model answer"}
    </SecondaryButton>
  );

  return (
    <div className="flex flex-col gap-5">
      {form ? (
        <AnswerForm
          question={question}
          previous={attempt}
          left={modelAnswer}
          onDone={() => setWriting(false)}
          onCancel={attempt ? () => setWriting(false) : undefined}
        />
      ) : (
        <div className="flex flex-col gap-4">
          <p className="whitespace-pre-wrap break-words border-l-2 border-content/15 pl-3 text-[13px] leading-relaxed text-content/75">
            {attempt.answer}
          </p>
          <FeedbackStatus attempt={attempt} left={modelAnswer} onEdit={() => setWriting(true)} />
          {attempt.feedback ? (
            <>
              <RevealHeight key={attempt.id} animateIn={attempt.feedback.at !== markedOnOpen}>
                <FeedbackCard attempt={attempt} />
              </RevealHeight>
              <ActionRow left={modelAnswer}>
                <SecondaryButton
                  title="Write the answer again with what was missing, and get a new score."
                  onClick={() => setWriting(true)}
                >
                  Rewrite for a new score
                </SecondaryButton>
                <PrimaryButton onClick={onNext}>Next question</PrimaryButton>
              </ActionRow>
            </>
          ) : null}
        </div>
      )}
      <RevealHeight open={shown}>
        <AnswerBlock question={question} />
      </RevealHeight>
      <Discussion
        question={question}
        attempt={attempt}
        answerShown={shown || attempt?.feedback !== undefined}
      />
    </div>
  );
}

/**
 * Type an answer, one question at a time. The order is fixed while the pane is
 * open, so answering a question doesn't move it.
 */
export function InteractivePane({
  questions,
  startId,
  onCurrent,
}: {
  questions: readonly LearnQuestion[];
  startId?: string;
  onCurrent: (id: string) => void;
}): ReactNode {
  const { remove } = useLearnPage();
  const { tables } = useLearnState();
  const attempts = [...tables.attempt.values()];
  const [order, setOrder] = useState(() =>
    practiceOrder(questions, attempts, Date.now(), startId).map((question) => question.id),
  );
  const [currentId, setCurrentId] = useState(startId ?? order[0]);

  const byId = new Map(questions.map((question) => [question.id, question]));
  const known = new Set(order);
  const added = questions.filter((question) => !known.has(question.id)).map((question) => question.id);
  const at = Math.max(0, order.indexOf(currentId));
  if (added.length || order.some((id) => !byId.has(id))) {
    // New questions come right after this one; deleted ones leave.
    const next = [...order.slice(0, at + 1), ...added, ...order.slice(at + 1)].filter((id) => byId.has(id));
    setOrder(next);
    if (!byId.has(currentId)) setCurrentId(next[Math.min(at, next.length - 1)]);
  }

  const question = byId.get(currentId) ?? byId.get(order[0]);
  if (!question) return <EmptyState title="No questions here yet" />;

  const index = Math.max(0, order.indexOf(question.id));
  const go = (step: number): void => {
    const next = order[(index + step + order.length) % order.length];
    setCurrentId(next);
    onCurrent(next);
  };
  // The weekly exercise starts empty again once a week has passed.
  const attempt =
    question.id === WEEKLY_EXERCISE_ID && weeklyExerciseDue(attempts, Date.now())
      ? undefined
      : latestAttempts(attempts).get(question.id);

  return (
    <article className="flex flex-col gap-4">
      <div className="flex items-center gap-1">
        <span className="min-w-0 flex-1 truncate text-[11px] text-content/45">
          {TOPIC_LABEL[question.topic]} · {index + 1} of {order.length}
        </span>
        {question.origin === "generated" ? (
          <IconAction
            icon={Trash2}
            label="Delete question"
            onClick={() => remove({ kind: "question", value: question }, "Question deleted")}
          />
        ) : null}
        <SaveButton
          item={{
            id: `question-${question.id}`,
            kind: "question",
            title: question.prompt,
            body: "",
            questionId: question.id,
          }}
        />
        <IconAction icon={ChevronLeft} label="Previous question" disabled={order.length < 2} onClick={() => go(-1)} />
        <IconAction icon={ChevronRight} label="Next question" disabled={order.length < 2} onClick={() => go(1)} />
      </div>
      <h2 className="text-balance text-[17px] font-medium leading-snug text-content">{question.prompt}</h2>
      <PracticeQuestion key={question.id} question={question} attempt={attempt} onNext={() => go(1)} />
    </article>
  );
}
