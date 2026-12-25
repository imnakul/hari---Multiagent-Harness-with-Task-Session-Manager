import { router } from "expo-router";
import { Text, View } from "react-native";

import { FeedbackStatus } from "@/features/learn/FeedbackCard";
import { requestFeedback, useLearnJobs } from "@/features/learn/learnJobs";
import {
  ActionRow,
  confirmDelete,
  dayLabel,
  EmptyBox,
  IconAction,
  LearnPage,
  OwnAnswer,
  PrimaryButton,
  QuestionLink,
} from "@/features/learn/LearnParts";
import { useLearnState } from "@/features/learn/learnStore";
import { feedbackJob, isRunning } from "@/features/learn/shared/jobKeys";
import { waitingAttempts } from "@/features/learn/shared/stats";
import { usePlaceSwipes } from "@/features/workspace/PlaceHeader";
import { radii, themedStyles, withAlpha } from "@/ui/theme";

/** Fork (Hari, L-565): answers saved for later, to get feedback on one or all of them. */
export default function LearnWaitingScreen() {
  const styles = useStyles();
  usePlaceSwipes(() => router.back());
  const waiting = waitingAttempts([...useLearnState().tables.attempt.values()]);
  const jobs = useLearnJobs();
  const idle = waiting.filter((attempt) => !isRunning(jobs, feedbackJob(attempt.id)));
  return (
    <LearnPage>
      {waiting.length ? (
        <View style={styles.list}>
          {idle.length > 1 ? (
            <ActionRow>
              <PrimaryButton
                label={`Get feedback on all ${idle.length}`}
                onPress={() => void requestFeedback(idle.map((attempt) => attempt.id))}
              />
            </ActionRow>
          ) : null}
          {waiting.map((attempt) => (
            <View key={attempt.id} style={styles.item}>
              <View style={styles.head}>
                <Text style={styles.day}>{dayLabel(attempt.createdAt)}</Text>
                <IconAction
                  icon="trash"
                  label="Delete answer"
                  disabled={isRunning(jobs, feedbackJob(attempt.id))}
                  onPress={() => confirmDelete("Delete this answer?", attempt.prompt, "attempt", attempt.id)}
                />
              </View>
              <QuestionLink id={attempt.questionId} prompt={attempt.prompt} />
              <OwnAnswer lines={4}>{attempt.answer}</OwnAnswer>
              <FeedbackStatus attempt={attempt} />
            </View>
          ))}
        </View>
      ) : (
        <EmptyBox
          title="Nothing is waiting"
          text="Answers you save for later show up here, so you can get feedback on several at once."
        />
      )}
    </LearnPage>
  );
}

const useStyles = themedStyles((colors) => ({
  list: { gap: 12 },
  item: { gap: 10, padding: 14, borderRadius: radii.row, backgroundColor: withAlpha(colors.content, 0.05) },
  head: { flexDirection: "row", alignItems: "center", marginVertical: -8, marginRight: -8 },
  day: { flex: 1, color: colors.muted, fontSize: 13 },
}));
