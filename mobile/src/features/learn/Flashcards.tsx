import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";

import { Chip } from "@/features/pc/ComputerParts";
import * as Haptics from "@/ui/haptics";
import { radii, themedStyles, withAlpha } from "@/ui/theme";

import { AnswerBlock } from "./AnswerBlock";
import { Discussion } from "./Discussion";
import {
  EmptyBox,
  forget,
  keep,
  PrimaryButton,
  questionBookmark,
  SaveButton,
  TextButton,
} from "./LearnParts";
import { useLearnState } from "./learnStore";
import { WEEKLY_EXERCISE_ID } from "./shared/bank";
import { cardQueue, nextDueAt, reviewCard, untilLabel } from "./shared/schedule";
import { TOPIC_LABEL, type LearnCard, type LearnQuestion } from "./shared/types";

const TICK = 30_000;

/** Saves how it went and says when that was, or null when it couldn't be saved. */
function review(before: LearnCard | undefined, id: string, knew: boolean): number | null {
  const at = Date.now();
  return keep({ kind: "card", value: reviewCard(before, id, knew, at) }) ? at : null;
}

/** Fork (Hari, L-565): think, show, then say if you knew it. Missed cards return sooner. */
export function Flashcards({ questions }: { questions: readonly LearnQuestion[] }) {
  const styles = useStyles();
  const { card: cards } = useLearnState().tables;
  const [now, setNow] = useState(() => Date.now());
  const [shown, setShown] = useState<{ id: string; open: boolean } | null>(null);
  /** Cards left in a "Review anyway" round. */
  const [extra, setExtra] = useState<readonly string[]>([]);
  const [last, setLast] = useState<{ id: string; before?: LearnCard; extra: readonly string[] } | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK);
    return () => clearInterval(timer);
  }, []);

  // The weekly exercise needs a screen of your own, so it isn't a flashcard.
  const deck = questions.filter((question) => question.id !== WEEKLY_EXERCISE_ID);
  const queue = cardQueue(deck, cards, now);
  const held = deck.find((question) => question.id === shown?.id);
  const question = held ?? deck.find((entry) => entry.id === extra[0]) ?? queue[0];
  // Hold on to this card, so another one becoming due doesn't replace it mid-thought.
  if (question && shown?.id !== question.id) setShown({ id: question.id, open: false });

  const grade = (knew: boolean) => {
    if (!question) return;
    const before = cards.get(question.id);
    const at = review(before, question.id, knew);
    if (at === null) return;
    void Haptics.selectionAsync();
    setLast({ id: question.id, before, extra });
    setExtra(extra.filter((id) => id !== question.id));
    setNow(at);
    setShown(null);
  };
  const undo = () => {
    if (!last) return;
    if (last.before) keep({ kind: "card", value: last.before });
    else forget("card", last.id);
    setExtra(last.extra);
    setShown({ id: last.id, open: true });
    setLast(null);
  };
  const undoButton = last ? <TextButton label="Undo last" onPress={undo} /> : null;

  if (!question) {
    if (!deck.length) return <EmptyBox title="No cards here yet" />;
    const next = nextDueAt(deck, cards);
    return (
      <EmptyBox
        title="You’re done for now"
        text={next === null ? undefined : `The next card comes back ${untilLabel(next, now)}.`}
      >
        {undoButton}
        <Chip
          label="Review anyway"
          onPress={() =>
            setExtra(
              [...deck]
                .sort((a, b) => (cards.get(a.id)?.dueAt ?? 0) - (cards.get(b.id)?.dueAt ?? 0))
                .map((entry) => entry.id),
            )
          }
        />
      </EmptyBox>
    );
  }

  const left = extra.length || queue.length;
  return (
    <View>
      <View style={styles.head}>
        <Text style={styles.position} numberOfLines={1}>
          {TOPIC_LABEL[question.topic]} · {left} {left === 1 ? "card" : "cards"} left
        </Text>
        {undoButton}
        <SaveButton item={questionBookmark(question)} />
      </View>
      <Text style={styles.prompt} accessibilityRole="header">
        {question.prompt}
      </Text>
      {shown?.id === question.id && shown.open ? (
        <Animated.View key={question.id} entering={FadeIn.duration(180)} style={styles.open}>
          <AnswerBlock question={question} />
          <View style={styles.grades}>
            <Chip label="Not yet" onPress={() => grade(false)} />
            <PrimaryButton label="Knew it" onPress={() => grade(true)} />
          </View>
          <Discussion question={question} answerShown />
        </Animated.View>
      ) : (
        <Pressable
          accessibilityRole="button"
          onPress={() => setShown({ id: question.id, open: true })}
          style={({ pressed }) => [styles.reveal, pressed && styles.pressed]}
        >
          <Text style={styles.revealLabel}>Show answer</Text>
          <Text style={styles.position}>Say it in your head first</Text>
        </Pressable>
      )}
    </View>
  );
}

const useStyles = themedStyles((colors) => ({
  head: { flexDirection: "row", alignItems: "center", minHeight: 38, gap: 8, marginRight: -8 },
  position: { flexShrink: 1, flexGrow: 0, color: colors.muted, fontSize: 13, marginRight: "auto" },
  prompt: {
    color: colors.content,
    fontSize: 20,
    lineHeight: 27,
    fontWeight: "600",
    marginTop: 6,
    marginBottom: 16,
  },
  open: { gap: 18 },
  grades: { flexDirection: "row", justifyContent: "flex-end", gap: 8 },
  reveal: {
    minHeight: 160,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderRadius: radii.row,
    backgroundColor: withAlpha(colors.content, 0.05),
  },
  revealLabel: { color: colors.content, fontSize: 16, fontWeight: "600" },
  pressed: { opacity: 0.7, transform: [{ scale: 0.99 }] },
}));
