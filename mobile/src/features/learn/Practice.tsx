import { useState, type ReactNode } from "react";
import { Text, View } from "react-native";

import { makeCommandId } from "@/features/connection/nativeLink";
import { Chip } from "@/features/pc/ComputerParts";
import { readDraft, writeDraft } from "@/features/sessions/drafts";
import { Collapsible } from "@/ui/Collapsible";
import { themedStyles } from "@/ui/theme";

import { AnswerBlock } from "./AnswerBlock";
import { Discussion } from "./Discussion";
import { FeedbackCard, FeedbackStatus } from "./FeedbackCard";
import { requestFeedback } from "./learnJobs";
import {
  ActionRow,
  confirmDelete,
  EmptyBox,
  Field,
  IconAction,
  keep,
  OwnAnswer,
  PrimaryButton,
  questionBookmark,
  SaveButton,
  TextButton,
} from "./LearnParts";
import { useLearnState } from "./learnStore";
import { WEEKLY_EXERCISE_ID } from "./shared/bank";
import { latestAttempts, practiceOrder, weeklyExerciseDue } from "./shared/stats";
import { TOPIC_LABEL, type LearnAttempt, type LearnQuestion } from "./shared/types";

const loadDraft = (id: string): string => readDraft(`learn:${id}`).text;
const saveDraft = (id: string, text: string): void => writeDraft(`learn:${id}`, { text, attachments: [] });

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
}) {
  const styles = useStyles();
  const [text, setText] = useState(() => loadDraft(question.id) || previous?.answer || "");
  const missing = previous?.feedback?.missing;
  const empty = !text.trim();

  const submit = (now: boolean) => {
    const answer = text.trim();
    if (!answer) return;
    // An answer still waiting is edited in place; a marked one becomes a new attempt.
    const waiting = previous && !previous.feedback ? previous : undefined;
    const attempt: LearnAttempt = {
      id: waiting?.id ?? makeCommandId(),
      questionId: question.id,
      prompt: question.prompt,
      track: question.track,
      topic: question.topic,
      answer,
      createdAt: Date.now(),
    };
    if (!keep({ kind: "attempt", value: attempt })) return;
    saveDraft(question.id, "");
    if (now) void requestFeedback([attempt.id]);
    onDone();
  };

  return (
    <View style={styles.form}>
      {missing ? (
        <View style={styles.missing}>
          <Text style={styles.missingText}>
            <Text style={styles.quiet}>Missing last time: </Text>
            {missing}
          </Text>
          <Text style={styles.quiet}>
            Add what was missing and get a new score. Your earlier answer stays in History.
          </Text>
        </View>
      ) : null}
      <Field
        value={text}
        onChangeText={(next) => {
          setText(next);
          saveDraft(question.id, next);
        }}
        multiline
        minHeight={132}
        accessibilityLabel="Your answer"
        placeholder="Say it like you would in an interview: your idea, the term for it, and one example."
      />
      <ActionRow left={left}>
        {onCancel ? (
          <TextButton
            label="Cancel"
            onPress={() => {
              saveDraft(question.id, "");
              onCancel();
            }}
          />
        ) : null}
        <Chip label="Save" disabled={empty} onPress={() => submit(false)} />
        <PrimaryButton label="Get feedback" disabled={empty} onPress={() => submit(true)} />
      </ActionRow>
    </View>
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
}) {
  const styles = useStyles();
  // A half-written improvement opens again where it was left.
  const [writing, setWriting] = useState(() => attempt !== undefined && loadDraft(question.id) !== "");
  const [shown, setShown] = useState(false);
  // Feedback that was already here is simply shown; new feedback fades in.
  const [markedOnOpen] = useState(attempt?.feedback?.at);
  const modelAnswer = (
    <TextButton
      label={shown ? "Hide answer" : "Model answer"}
      expanded={shown}
      onPress={() => setShown((value) => !value)}
    />
  );

  return (
    <View style={styles.question}>
      {!attempt || writing ? (
        <AnswerForm
          question={question}
          previous={attempt}
          left={modelAnswer}
          onDone={() => setWriting(false)}
          onCancel={attempt ? () => setWriting(false) : undefined}
        />
      ) : (
        <View style={styles.answered}>
          <OwnAnswer>{attempt.answer}</OwnAnswer>
          <FeedbackStatus attempt={attempt} left={modelAnswer} onEdit={() => setWriting(true)} />
          {attempt.feedback ? (
            <>
              <FeedbackCard key={attempt.id} attempt={attempt} enters={attempt.feedback.at !== markedOnOpen} />
              <ActionRow left={modelAnswer}>
                <Chip label="Rewrite" onPress={() => setWriting(true)} />
                <PrimaryButton label="Next" onPress={onNext} />
              </ActionRow>
            </>
          ) : null}
        </View>
      )}
      <Collapsible open={shown}>
        <AnswerBlock question={question} />
      </Collapsible>
      <Discussion
        question={question}
        attempt={attempt}
        answerShown={shown || attempt?.feedback !== undefined}
      />
    </View>
  );
}

/**
 * Fork (Hari, L-565): type an answer, one question at a time. The order is
 * fixed while the page is open, so answering a question doesn't move it.
 */
export function Practice({
  questions,
  startId,
  onCurrent,
}: {
  questions: readonly LearnQuestion[];
  startId?: string;
  onCurrent: (id: string) => void;
}) {
  const styles = useStyles();
  const { tables } = useLearnState();
  const attempts = [...tables.attempt.values()];
  const [openedAt] = useState(() => Date.now());
  const [order, setOrder] = useState(() =>
    practiceOrder(questions, attempts, openedAt, startId).map((question) => question.id),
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
  if (!question) return <EmptyBox title="No questions here yet" />;

  const index = Math.max(0, order.indexOf(question.id));
  const go = (step: number) => {
    const next = order[(index + step + order.length) % order.length];
    setCurrentId(next);
    onCurrent(next);
  };
  // The weekly exercise starts empty again once a week has passed.
  const attempt =
    question.id === WEEKLY_EXERCISE_ID && weeklyExerciseDue(attempts, openedAt)
      ? undefined
      : latestAttempts(attempts).get(question.id);

  return (
    <View>
      <View style={styles.head}>
        <Text style={styles.position} numberOfLines={1}>
          {TOPIC_LABEL[question.topic]} · {index + 1} of {order.length}
        </Text>
        {question.origin === "generated" ? (
          <IconAction
            icon="trash"
            label="Delete question"
            onPress={() => confirmDelete("Delete this question?", question.prompt, "question", question.id)}
          />
        ) : null}
        <SaveButton item={questionBookmark(question)} />
        <IconAction icon="arrowLeft" label="Previous question" disabled={order.length < 2} onPress={() => go(-1)} />
        <IconAction icon="chevronRight" label="Next question" disabled={order.length < 2} onPress={() => go(1)} />
      </View>
      <Text style={styles.prompt} accessibilityRole="header">
        {question.prompt}
      </Text>
      <PracticeQuestion key={question.id} question={question} attempt={attempt} onNext={() => go(1)} />
    </View>
  );
}

const useStyles = themedStyles((colors) => ({
  head: { flexDirection: "row", alignItems: "center", marginRight: -8 },
  position: { flex: 1, color: colors.muted, fontSize: 13, fontVariant: ["tabular-nums"] },
  prompt: {
    color: colors.content,
    fontSize: 20,
    lineHeight: 27,
    fontWeight: "600",
    marginTop: 6,
    marginBottom: 16,
  },
  question: { gap: 20 },
  form: { gap: 12 },
  answered: { gap: 14 },
  missing: { gap: 4 },
  missingText: { color: colors.content, fontSize: 14, lineHeight: 20 },
  quiet: { color: colors.muted, fontSize: 14, lineHeight: 20 },
}));
