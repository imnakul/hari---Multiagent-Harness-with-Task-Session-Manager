import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { Flashcards } from "@/features/learn/Flashcards";
import { LearnPage, useBank } from "@/features/learn/LearnParts";
import { useLearnState } from "@/features/learn/learnStore";
import { placeKey, rememberQuestion, setLearnView, useLearnView } from "@/features/learn/learnView";
import { Practice } from "@/features/learn/Practice";
import { questionsFor } from "@/features/learn/shared/bank";
import { waitingAttempts } from "@/features/learn/shared/stats";
import {
  LEARN_TOPICS,
  LEARN_TRACKS,
  TOPIC_LABEL,
  TRACK_LABEL,
  type LearnMode,
  type LearnTopic,
} from "@/features/learn/shared/types";
import { Segments } from "@/features/pc/ComputerParts";
import { usePlaceSwipes } from "@/features/workspace/PlaceHeader";
import { ChoiceMenu } from "@/ui/ChoiceMenu";
import { Icon } from "@/ui/Icon";
import { radii, themedStyles, useColors, withAlpha } from "@/ui/theme";

const TRACKS = LEARN_TRACKS.map((track) => ({ value: track, label: TRACK_LABEL[track] }));
const MODES: { value: LearnMode; label: string }[] = [
  { value: "interactive", label: "Interactive" },
  { value: "read", label: "Read" },
];

/** Fork (Hari, L-565): practise design, product and technical words. Works without the computer. */
export default function LearnScreen() {
  const styles = useStyles();
  const colors = useColors();
  usePlaceSwipes();
  const { track, mode, topics, questions: remembered, opened } = useLearnView();
  const waiting = waitingAttempts([...useLearnState().tables.attempt.values()]).length;
  const inTrack = questionsFor(useBank(), track);
  const offered = LEARN_TOPICS.filter((candidate) => inTrack.some((question) => question.topic === candidate));
  const picked = topics[track] ?? "all";
  // A topic whose last question was deleted leaves its filter.
  const topic = picked !== "all" && offered.includes(picked) ? picked : "all";
  const questions = questionsFor(inTrack, track, topic);
  const place = placeKey(track, topic);
  const pick = (next: LearnTopic | "all") => setLearnView({ topics: { ...topics, [track]: next } });

  return (
    <LearnPage>
      <View style={styles.top}>
        <Segments label="Subject" value={track} options={TRACKS} onChange={(next) => setLearnView({ track: next })} />
        <View style={styles.row}>
          <Segments label="Mode" value={mode} options={MODES} onChange={(next) => setLearnView({ mode: next })} />
          {offered.length > 1 ? (
            <ChoiceMenu
              label={`Topic: ${topic === "all" ? "All topics" : TOPIC_LABEL[topic]}`}
              title="Topic"
              style={styles.topic}
              actions={[
                { label: "All topics", selected: topic === "all", onPress: () => pick("all") },
                ...offered.map((candidate) => ({
                  label: TOPIC_LABEL[candidate],
                  selected: topic === candidate,
                  onPress: () => pick(candidate),
                })),
              ]}
            >
              <Text style={styles.topicLabel} numberOfLines={1}>
                {topic === "all" ? "All topics" : TOPIC_LABEL[topic]}
              </Text>
              <Icon name="chevronDown" size={14} color={colors.muted} />
            </ChoiceMenu>
          ) : null}
        </View>
        {waiting ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/learn/waiting")}
            style={({ pressed }) => [styles.waiting, pressed && styles.pressed]}
          >
            <Text style={styles.waitingLabel}>
              {waiting} {waiting === 1 ? "answer" : "answers"} waiting for feedback
            </Text>
            <Icon name="chevronRight" size={16} color={colors.faint} />
          </Pressable>
        ) : null}
      </View>
      {mode === "read" ? (
        <Flashcards key={place} questions={questions} />
      ) : (
        <Practice
          key={`${place}:${opened}`}
          questions={questions}
          startId={remembered[place]}
          onCurrent={(id) => rememberQuestion(place, id)}
        />
      )}
    </LearnPage>
  );
}

const useStyles = themedStyles((colors) => ({
  top: { gap: 12, marginBottom: 16, alignItems: "flex-start" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, alignSelf: "stretch" },
  topic: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 36, flexShrink: 1 },
  topicLabel: { color: colors.muted, fontSize: 14, fontWeight: "500", flexShrink: 1 },
  waiting: {
    alignSelf: "stretch",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 14,
    borderRadius: radii.row,
    backgroundColor: withAlpha(colors.content, 0.05),
  },
  waitingLabel: { flex: 1, color: colors.content, fontSize: 15 },
  pressed: { opacity: 0.7 },
}));
