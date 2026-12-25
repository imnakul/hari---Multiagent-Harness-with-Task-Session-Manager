import { router } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { TalkMessages } from "@/features/learn/Discussion";
import { FeedbackCard } from "@/features/learn/FeedbackCard";
import { useLearnJobs } from "@/features/learn/learnJobs";
import {
  confirmDelete,
  dayLabel,
  EmptyBox,
  IconAction,
  Label,
  LearnPage,
  OwnAnswer,
  QuestionLink,
  ScoreMark,
} from "@/features/learn/LearnParts";
import { useLearnState } from "@/features/learn/learnStore";
import { historyEntries, type LearnHistoryEntry } from "@/features/learn/shared/history";
import { feedbackJob, isRunning } from "@/features/learn/shared/jobKeys";
import { trackScore, weakTopics } from "@/features/learn/shared/stats";
import { LEARN_TRACKS, TOPIC_LABEL, TRACK_LABEL, type LearnAttempt } from "@/features/learn/shared/types";
import { usePlaceSwipes } from "@/features/workspace/PlaceHeader";
import { Collapsible } from "@/ui/Collapsible";
import { Icon } from "@/ui/Icon";
import { radii, themedStyles, useColors, withAlpha } from "@/ui/theme";

function Summary({ attempts }: { attempts: readonly LearnAttempt[] }) {
  const styles = useStyles();
  const weak = weakTopics(attempts);
  return (
    <View style={styles.card}>
      <View style={styles.tracks}>
        {LEARN_TRACKS.map((track) => {
          const { average, answered } = trackScore(attempts, track);
          return (
            <View key={track} style={styles.track} accessible>
              <Label>{TRACK_LABEL[track]}</Label>
              <Text style={styles.average}>
                {average === null ? "–" : average.toFixed(1)}
                <Text style={styles.small}> of 3</Text>
              </Text>
              <Text style={styles.small}>{answered} answered</Text>
            </View>
          );
        })}
      </View>
      {weak.length ? (
        <Text style={styles.next}>
          <Text style={styles.small}>Practise next: </Text>
          {weak.map((entry) => `${TOPIC_LABEL[entry.topic]} (${entry.average.toFixed(1)})`).join(", ")}
        </Text>
      ) : null}
    </View>
  );
}

function Entry({ entry }: { entry: LearnHistoryEntry }) {
  const styles = useStyles();
  const colors = useColors();
  const jobs = useLearnJobs();
  const [open, setOpen] = useState(false);
  const { attempts, talk } = entry;
  const score = attempts.find((attempt) => attempt.feedback)?.feedback?.score;
  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((value) => !value)}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        <View style={styles.rowText}>
          <Text style={styles.prompt} numberOfLines={2}>
            {entry.prompt}
          </Text>
          <View style={styles.meta}>
            {score !== undefined ? (
              <ScoreMark score={score} />
            ) : (
              <Text style={styles.small}>{attempts.length ? "Waiting" : "Discussion"}</Text>
            )}
            <Text style={styles.small}>· {dayLabel(entry.at)}</Text>
          </View>
        </View>
        <Icon name={open ? "chevronDown" : "chevronRight"} size={16} color={colors.faint} />
      </Pressable>
      <Collapsible open={open}>
        <View style={styles.details}>
          <QuestionLink id={entry.questionId} prompt={entry.prompt} />
          {attempts.map((attempt, index) => (
            <View key={attempt.id} style={styles.attempt}>
              <View style={styles.attemptHead}>
                <Text style={[styles.small, styles.grow]}>
                  {attempts.length > 1 ? `Answer ${attempts.length - index}` : "Your answer"} ·{" "}
                  {dayLabel(attempt.createdAt)}
                </Text>
                <IconAction
                  icon="trash"
                  label="Delete answer"
                  disabled={isRunning(jobs, feedbackJob(attempt.id))}
                  onPress={() => confirmDelete("Delete this answer?", entry.prompt, "attempt", attempt.id)}
                />
              </View>
              <OwnAnswer>{attempt.answer}</OwnAnswer>
              <FeedbackCard attempt={attempt} />
            </View>
          ))}
          {talk ? (
            <View style={styles.attempt}>
              <Label>Discussion</Label>
              <TalkMessages talk={talk} animateFrom={talk.messages.length} />
            </View>
          ) : null}
        </View>
      </Collapsible>
    </View>
  );
}

/** Fork (Hari, L-565): every answer, score and discussion, and the topics to practise next. */
export default function LearnHistoryScreen() {
  const styles = useStyles();
  usePlaceSwipes(() => router.back());
  const { attempt, talk } = useLearnState().tables;
  const attempts = [...attempt.values()];
  const entries = historyEntries(attempts, talk);
  return (
    <LearnPage>
      {entries.length ? (
        <View style={styles.list}>
          <Summary attempts={attempts} />
          {entries.map((entry) => (
            <Entry key={entry.questionId} entry={entry} />
          ))}
        </View>
      ) : (
        <EmptyBox
          title="No history yet"
          text="Every answer, score and discussion is kept here, with the topics to practise next."
        />
      )}
    </LearnPage>
  );
}

const useStyles = themedStyles((colors) => ({
  list: { gap: 10 },
  card: { padding: 14, borderRadius: radii.row, backgroundColor: withAlpha(colors.content, 0.05) },
  tracks: { flexDirection: "row", gap: 12 },
  track: { flex: 1, gap: 2 },
  average: { color: colors.content, fontSize: 20, fontWeight: "600", fontVariant: ["tabular-nums"] },
  small: { color: colors.muted, fontSize: 13, fontWeight: "400" },
  next: { color: colors.content, fontSize: 14, lineHeight: 20, marginTop: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  pressed: { opacity: 0.7 },
  rowText: { flex: 1, gap: 6 },
  prompt: { color: colors.content, fontSize: 15, lineHeight: 21 },
  meta: { flexDirection: "row", alignItems: "center", gap: 6 },
  details: { gap: 18, paddingTop: 16 },
  attempt: { gap: 10 },
  attemptHead: { flexDirection: "row", alignItems: "center", marginVertical: -8, marginRight: -8 },
  grow: { flex: 1 },
}));
