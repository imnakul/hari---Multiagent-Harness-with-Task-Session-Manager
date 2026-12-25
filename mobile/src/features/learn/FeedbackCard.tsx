import { Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";

import { Chip } from "@/features/pc/ComputerParts";
import { Markdown } from "@/features/sessions/Markdown";
import { Shimmer } from "@/ui/Shimmer";
import { radii, themedStyles, withAlpha } from "@/ui/theme";

import { requestFeedback, stopLearnJob, useLearnJobs } from "./learnJobs";
import { ActionRow, dayLabel, Label, PrimaryButton, SaveButton, ScoreMark } from "./LearnParts";
import { feedbackJob } from "./shared/jobKeys";
import type { LearnAttempt } from "./shared/types";
import type { ReactNode } from "react";

const PARTS = [
  ["good", "Good"],
  ["missing", "Missing"],
  ["stronger", "A stronger answer"],
  ["term", "Term to remember"],
] as const;

/** Fork (Hari, L-565): the score and notes for one answer. */
export function FeedbackCard({ attempt, enters = false }: { attempt: LearnAttempt; enters?: boolean }) {
  const styles = useStyles();
  const { feedback } = attempt;
  if (!feedback) return null;
  const parts = PARTS.filter(([key]) => feedback[key]);
  return (
    <Animated.View entering={enters ? FadeIn.duration(220) : undefined} style={styles.card}>
      <View style={styles.head}>
        <ScoreMark score={feedback.score} />
        <Text style={styles.by} numberOfLines={1}>
          {feedback.by} · {dayLabel(feedback.at)}
        </Text>
        <SaveButton
          item={{
            id: `feedback-${attempt.id}`,
            kind: "feedback",
            title: attempt.prompt,
            body: parts.map(([key, label]) => `**${label}:** ${feedback[key]}`).join("\n\n"),
            questionId: attempt.questionId,
          }}
        />
      </View>
      {parts.map(([key, label]) => (
        <View key={key} style={styles.part}>
          <Label>{label}</Label>
          <Markdown text={feedback[key]} />
        </View>
      ))}
    </Animated.View>
  );
}

/** Where feedback for one answer stands: on its way, failed, or not asked for yet. */
export function FeedbackStatus({
  attempt,
  left,
  onEdit,
}: {
  attempt: LearnAttempt;
  /** At the start of the button row. */
  left?: ReactNode;
  onEdit?: () => void;
}) {
  const styles = useStyles();
  const key = feedbackJob(attempt.id);
  const job = useLearnJobs().get(key);
  if (attempt.feedback) return null;
  if (job?.state === "running") {
    return (
      <View style={styles.status} accessibilityLiveRegion="polite">
        <Shimmer style={styles.note}>Reading your answer…</Shimmer>
        <ActionRow left={left}>
          <Chip label="Stop" onPress={() => stopLearnJob(key)} />
        </ActionRow>
      </View>
    );
  }
  return (
    <View style={styles.status} accessibilityLiveRegion="polite">
      {job ? <Text style={styles.failed}>{job.message}</Text> : <Text style={styles.note}>Saved in Waiting</Text>}
      <ActionRow left={left}>
        {onEdit ? <Chip label="Edit" onPress={onEdit} /> : null}
        <PrimaryButton
          label={job ? "Try again" : "Get feedback"}
          onPress={() => void requestFeedback([attempt.id])}
        />
      </ActionRow>
    </View>
  );
}

const useStyles = themedStyles((colors) => ({
  card: {
    gap: 14,
    padding: 14,
    borderRadius: radii.row,
    backgroundColor: withAlpha(colors.content, 0.05),
  },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  by: { flex: 1, color: colors.muted, fontSize: 13 },
  part: { gap: 4 },
  status: { gap: 8 },
  note: { color: colors.muted, fontSize: 14 },
  failed: { color: colors.deletions, fontSize: 14, lineHeight: 20 },
}));
