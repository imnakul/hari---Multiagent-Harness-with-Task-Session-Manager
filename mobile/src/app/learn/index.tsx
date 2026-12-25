import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { Flashcards } from "@/features/learn/Flashcards";
import { LearnPage, useBank } from "@/features/learn/LearnParts";
import { useLearnState } from "@/features/learn/learnStore";
import { placeKey, rememberQuestion, setLearnView, useLearnView } from "@/features/learn/learnView";
import { Practice } from "@/features/learn/Practice";
import { questionsFor } from "@/features/learn/shared/bank";
import { inFeed } from "@/features/learn/shared/cards";
import { waitingAttempts } from "@/features/learn/shared/stats";
import {
  LEARN_TOPICS,
  LEARN_TRACKS,
  TOPIC_LABEL,
  TRACK_LABEL,
  type LearnMode,
} from "@/features/learn/shared/types";
import { TermFeed } from "@/features/learn/TermFeed";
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

function Dropdown<T extends string>({
  title,
  value,
  options,
  onChange,
}: {
  title: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  const picked = options.find((option) => option.value === value)?.label;
  return (
    <ChoiceMenu
      label={`${title}: ${picked}`}
      title={title}
      style={styles.dropdown}
      actions={options.map((option) => ({
        label: option.label,
        selected: option.value === value,
        onPress: () => onChange(option.value),
      }))}
    >
      <Text style={styles.dropdownLabel} numberOfLines={1}>
        {picked}
      </Text>
      <Icon name="chevronDown" size={14} color={colors.muted} />
    </ChoiceMenu>
  );
}

/** Fork (Hari, L-565): practise design, product and technical words. Works without the computer. */
export default function LearnScreen() {
  const styles = useStyles();
  const colors = useColors();
  usePlaceSwipes();
  const { track, mode, topics, questions: remembered, opened } = useLearnView();
  const waiting = waitingAttempts([...useLearnState().tables.attempt.values()]).length;
  const { error } = useLearnState();
  const pictures = track === "terminology";
  const inTrack = questionsFor(useBank(), track);
  const offered = LEARN_TOPICS.filter((candidate) => inTrack.some((question) => question.topic === candidate && (!pictures || inFeed(question))));
  const picked = topics[track] ?? "all";
  // A topic whose last question was deleted leaves its filter.
  const topic = picked !== "all" && offered.includes(picked) ? picked : "all";
  const questions = questionsFor(inTrack, track, topic);
  const place = placeKey(track, topic);

  const top = (
    <View style={styles.top}>
      <Segments label="Subject" value={track} options={TRACKS} onChange={(next) => setLearnView({ track: next })} />
      {pictures && offered.length < 2 ? null : (
        <View style={styles.row}>
          {pictures ? null : (
            <Dropdown
              title="Way to learn"
              value={mode}
              options={MODES}
              onChange={(next) => setLearnView({ mode: next })}
            />
          )}
          {offered.length > 1 ? (
            <Dropdown
              title="Topic"
              value={topic}
              options={[
                { value: "all", label: "All topics" },
                ...offered.map((candidate) => ({ value: candidate, label: TOPIC_LABEL[candidate] })),
              ]}
              onChange={(next) => setLearnView({ topics: { ...topics, [track]: next } })}
            />
          ) : null}
        </View>
      )}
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
  );

  if (pictures && !error) {
    return (
      <TermFeed
        key={`${place}:${opened}`}
        questions={questions}
        startId={remembered[place]}
        onCurrent={(id) => rememberQuestion(place, id)}
        controls={top}
      />
    );
  }
  return (
    <LearnPage>
      {top}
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
  row: { flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "stretch" },
  // The same pill as a task's menus, at the height of the switch above it.
  dropdown: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: radii.pill,
    backgroundColor: withAlpha(colors.content, 0.06),
    flexShrink: 1,
  },
  dropdownLabel: { color: colors.content, fontSize: 14, fontWeight: "500", flexShrink: 1 },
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
