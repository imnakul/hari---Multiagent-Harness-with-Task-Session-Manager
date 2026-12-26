import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { Flashcards } from "@/features/learn/Flashcards";
import { LearnPage, useBank } from "@/features/learn/LearnParts";
import { useLearnState } from "@/features/learn/learnStore";
import { placeKey, rememberQuestion, setLearnView, useLearnView } from "@/features/learn/learnView";
import { Practice } from "@/features/learn/Practice";
import { questionsFor } from "@/features/learn/shared/bank";
import { inFeed } from "@/features/learn/shared/cards";
import { readCount } from "@/features/learn/shared/termFeed";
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
import { AccentSwitch } from "@/ui/AccentSwitch";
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
  short,
  onChange,
}: {
  title: string;
  value: T;
  options: { value: T; label: string }[];
  /** Shown for the first option, where its full name doesn’t fit. */
  short: string;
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
        {value === options[0].value ? short : picked}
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
  const { track, mode, topics, questions: remembered, includeRead, opened, openedId } = useLearnView();
  const { error, tables } = useLearnState();
  const waiting = waitingAttempts([...tables.attempt.values()]).length;
  const pictures = track === "terminology";
  const inTrack = questionsFor(useBank(), track);
  const offered = LEARN_TOPICS.filter((candidate) => inTrack.some((question) => question.topic === candidate && (!pictures || inFeed(question))));
  const picked = topics[track] ?? "all";
  // A topic whose last question was deleted leaves its filter.
  const topic = picked !== "all" && offered.includes(picked) ? picked : "all";
  const questions = questionsFor(inTrack, track, topic);
  const place = placeKey(track, topic);
  const count = readCount(questions, tables.card);
  const showRead = (on: boolean) => setLearnView({ includeRead: on });

  const top = (
    <View style={styles.top}>
      <View style={styles.row}>
        <Segments tall label="Subject" value={track} options={TRACKS} onChange={(next) => setLearnView({ track: next })} />
        {offered.length > 1 ? (
          <Dropdown
            title="Topic"
            value={topic}
            short="All"
            options={[
              { value: "all", label: "All topics" },
              ...offered.map((candidate) => ({ value: candidate, label: TOPIC_LABEL[candidate] })),
            ]}
            onChange={(next) => setLearnView({ topics: { ...topics, [track]: next } })}
          />
        ) : null}
      </View>
      {pictures ? (
        <View style={styles.row}>
          <Text style={styles.count}>
            {count.read} of {count.total} read
          </Text>
          <Pressable
            accessibilityRole="switch"
            accessibilityLabel="Include read"
            accessibilityState={{ checked: includeRead }}
            onPress={() => showRead(!includeRead)}
            style={styles.toggle}
          >
            <Text style={styles.toggleLabel}>Include read</Text>
            <View pointerEvents="none" importantForAccessibility="no-hide-descendants">
              <AccentSwitch value={includeRead} />
            </View>
          </Pressable>
        </View>
      ) : (
        <Segments tall label="Way to learn" value={mode} options={MODES} onChange={(next) => setLearnView({ mode: next })} />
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
        key={`${place}:${opened}:${includeRead}`}
        questions={questions}
        startId={remembered[place]}
        opened={openedId !== undefined && openedId === remembered[place]}
        includeRead={includeRead}
        onIncludeRead={() => showRead(true)}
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
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, alignSelf: "stretch" },
  count: { color: colors.muted, fontSize: 14, fontVariant: ["tabular-nums"] },
  toggle: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 },
  toggleLabel: { color: colors.content, fontSize: 14 },
  dropdown: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 44,
    minWidth: 64,
    justifyContent: "space-between",
    paddingHorizontal: 12,
    borderRadius: radii.row,
    backgroundColor: colors.surface,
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
