import { useHeaderHeight } from "expo-router/react-navigation";
import { useIsFocused } from "expo-router";
import { memo, use, useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { FlatList, Pressable, Text, View, type ViewToken } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import Animated, { FadeIn, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Markdown } from "@/features/sessions/Markdown";
import { AnimationsPaused } from "@/ui/AnimationsPaused";
import * as Haptics from "@/ui/haptics";
import { radii, themedStyles, withAlpha } from "@/ui/theme";

import { SaveTerm, Trust } from "./AnswerBlock";
import { Discussion } from "./Discussion";
import { feedStops } from "./feedStops";
import { ActionRow, EmptyBox, keep, Label, TextButton } from "./LearnParts";
import { getLearnState } from "./learnStore";
import { SceneView } from "./SceneView";
import { termCard } from "./shared/cards";
import { askPanels } from "./shared/cards/pictures";
import { seenCard, termFeed, withNewTerms, type FeedItem } from "./shared/termFeed";
import { TOPIC_LABEL, type LearnQuestion } from "./shared/types";
import { DragPicture, PANEL_GAP, SideLabel, TermPicture } from "./TermPicture";

const READ_MS = 1_200;
const SIDE = 20;
const PADDING = 16;
const CHOICE_PADDING = 10;
/** The gap under each card. */
const GAP = 12;

/** Terms already counted as seen since the app started. */
const noted = new Set<string>();

type Card = Exclude<FeedItem, { kind: "again" }>;

const TermCardView = memo(function TermCardView({
  question,
  current,
  moving,
  width,
}: {
  question: LearnQuestion;
  current: boolean;
  moving: boolean;
  width: number;
}) {
  const styles = useStyles();
  const [asking, setAsking] = useState(false);
  const card = useMemo(() => termCard(question), [question]);
  const { term, examples = [] } = question;

  useEffect(() => {
    if (!current || noted.has(question.id)) return;
    const timer = setTimeout(() => {
      noted.add(question.id);
      keep({ kind: "card", value: seenCard(getLearnState().tables.card.get(question.id), question.id, Date.now()) });
    }, READ_MS);
    return () => clearTimeout(timer);
  }, [current, question.id]);

  return (
    <>
      <View style={styles.head}>
        <Label>{TOPIC_LABEL[question.topic]}</Label>
        <Text style={styles.title} accessibilityRole="header">
          {term?.term ?? question.prompt}
        </Text>
        {card.rule ? <Text style={styles.rule}>{card.rule}</Text> : null}
      </View>
      {card.drag && card.picture?.kind === "value" ? (
        <DragPicture picture={card.picture} drag={card.drag} moving={moving} width={width} />
      ) : card.picture ? (
        <TermPicture picture={card.picture} moving={moving} width={width} />
      ) : null}
      <Markdown text={question.answer} />
      {term ? (
        <View style={styles.use}>
          <View style={styles.part}>
            <Label>What you’d say</Label>
            <Text style={styles.text}>{term.say}</Text>
          </View>
          <View style={styles.part}>
            <Label>What to ask for</Label>
            <Text style={styles.text} selectable>
              {term.ask}
            </Text>
          </View>
          {examples[0] ? (
            <View style={styles.part}>
              <Label>For example</Label>
              <Markdown text={examples[0]} />
            </View>
          ) : null}
        </View>
      ) : null}
      <View style={styles.foot}>
        <ActionRow
          left={
            <View style={styles.trust}>
              <Trust question={question} />
            </View>
          }
        >
          <TextButton label="Ask" expanded={asking} onPress={() => setAsking(!asking)} />
          <SaveTerm question={question} />
        </ActionRow>
        {asking ? (
          <Animated.View entering={FadeIn.duration(180)}>
            <Discussion question={question} answerShown />
          </Animated.View>
        ) : null}
      </View>
    </>
  );
});

/** One tap, no score: which of the two drawings is right? */
const WhichCard = memo(function WhichCard({
  question,
  rightFirst,
  moving,
  width,
}: {
  question: LearnQuestion;
  rightFirst: boolean;
  moving: boolean;
  width: number;
}) {
  const styles = useStyles();
  const [picked, setPicked] = useState<number | null>(null);
  const { rule, picture } = useMemo(() => termCard(question), [question]);
  const panels = useMemo(() => {
    const all = picture ? askPanels(picture) : [];
    const right = all.filter((panel) => panel.good);
    const wrong = all.filter((panel) => !panel.good);
    return rightFirst ? [...right, ...wrong] : [...wrong, ...right];
  }, [picture, rightFirst]);
  return (
    <>
      <View style={styles.head}>
        <Label>{question.term?.term}</Label>
        <Text style={styles.title} accessibilityRole="header">
          Which one is right?
        </Text>
      </View>
      <View style={styles.choices}>
        {panels.map((panel, index) => (
          <Pressable
            key={index}
            accessibilityRole="button"
            accessibilityLabel={
              picked === null
                ? `Drawing ${index + 1}`
                : `Drawing ${index + 1}, ${panel.good ? "right" : "wrong"}: ${panel.label}`
            }
            accessibilityState={{ selected: picked === index }}
            onPress={() => {
              if (picked !== null) return;
              void Haptics.selectionAsync();
              setPicked(index);
            }}
            style={({ pressed }) => [
              styles.choice,
              picked === index && styles.choiceOn,
              pressed && picked === null && styles.pressed,
            ]}
          >
            <SceneView
              scene={panel.scene}
              moving={moving}
              width={(width - PANEL_GAP) / 2 - 2 * (CHOICE_PADDING + 1)}
            />
            {picked === null ? null : <SideLabel label={panel.label} good={panel.good === true} />}
          </Pressable>
        ))}
      </View>
      <Text style={[styles.text, styles.centered, picked === null && styles.hint]} accessibilityLiveRegion="polite">
        {picked === null
          ? "Tap one, or just scroll on."
          : `${panels[picked].good ? "Yes." : "Not this one."} ${rule}`}
      </Text>
    </>
  );
});

/** The feed without its "seen before" line: that goes on top of the card after it. */
function cardsOf(feed: readonly FeedItem[]): { cards: Card[]; againAt: string | undefined } {
  const at = feed.findIndex((item) => item.kind === "again");
  return {
    cards: feed.filter((item): item is Card => item.kind !== "again"),
    againAt: at < 0 ? undefined : feed[at + 1]?.key,
  };
}

const VIEWABILITY = { viewAreaCoveragePercentThreshold: 50 };

/** Fork (Hari, L-570): Terminology as picture cards, one to a screen. Works without the computer. */
export function TermFeed({
  questions,
  startId,
  onCurrent,
  controls,
}: {
  questions: readonly LearnQuestion[];
  startId?: string;
  onCurrent: (id: string) => void;
  /** The page's pickers: they scroll away above the first card. */
  controls: ReactElement;
}) {
  const styles = useStyles();
  const still = useReducedMotion();
  const paused = use(AnimationsPaused);
  const focused = useIsFocused();
  const headerHeight = useHeaderHeight();
  const { bottom } = useSafeAreaInsets();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [top, setTop] = useState(0);
  const [heights, setHeights] = useState<Readonly<Record<string, number>>>({});
  const [current, setCurrent] = useState<string>();
  // Built once, so nothing moves around while reading.
  const [feed, setFeed] = useState(() => termFeed(questions, getLearnState().tables.card, { first: startId, still }));
  const reading = useRef(startId);
  useEffect(() => {
    setFeed((before) => withNewTerms(before, questions, reading.current));
  }, [questions]);

  const { cards, againAt } = useMemo(() => cardsOf(feed), [feed]);
  const page = size.height - headerHeight - bottom;
  const stops = useMemo(
    () => feedStops(top, cards.map((card) => heights[card.key] ?? page), page),
    [cards, heights, page, top],
  );

  const latest = useRef(onCurrent);
  useEffect(() => {
    latest.current = onCurrent;
  });
  const onViewable = useCallback(({ viewableItems }: { viewableItems: ViewToken<Card>[] }) => {
    const card = viewableItems[0]?.item;
    setCurrent(card?.key);
    if (card?.kind !== "term") return;
    reading.current = card.key;
    latest.current(card.question.id);
  }, []);

  const width = size.width - 2 * (SIDE + PADDING);
  const active = focused && !paused;
  return (
    <View
      style={styles.fill}
      onLayout={({ nativeEvent: { layout } }) => setSize({ width: layout.width, height: layout.height })}
    >
      {page > 0 ? (
        <FlatList
          data={cards}
          keyExtractor={(card) => card.key}
          extraData={current}
          renderScrollComponent={(props) => <KeyboardAwareScrollView {...props} bottomOffset={24} />}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={{ paddingTop: headerHeight, paddingBottom: bottom }}
          snapToOffsets={stops}
          snapToEnd={false}
          decelerationRate="fast"
          initialNumToRender={2}
          maxToRenderPerBatch={2}
          windowSize={5}
          viewabilityConfig={VIEWABILITY}
          onViewableItemsChanged={onViewable}
          ListHeaderComponent={
            <View style={styles.controls} onLayout={({ nativeEvent }) => setTop(nativeEvent.layout.height)}>
              {controls}
            </View>
          }
          ListEmptyComponent={
            <EmptyBox title="No cards here yet" text="Make some from the menu at the top: Make more questions." />
          }
          ListFooterComponent={
            cards.length ? <Text style={styles.end}>That’s all of them. Make more from the menu at the top.</Text> : null
          }
          renderItem={({ item, index }) => {
            const on = active && item.key === current;
            const moving = on && !still;
            return (
              <View
                style={[styles.cell, { minHeight: index === 0 ? page - top : page }]}
                onLayout={({ nativeEvent }) => {
                  const height = nativeEvent.layout.height;
                  setHeights((before) =>
                    Math.abs((before[item.key] ?? page) - height) < 1 ? before : { ...before, [item.key]: height },
                  );
                }}
              >
                {item.key === againAt ? (
                  <Text style={styles.again}>You’ve seen everything new. These are cards from before, oldest first.</Text>
                ) : null}
                <View style={styles.card}>
                  {item.kind === "term" ? (
                    <TermCardView question={item.question} current={on} moving={moving} width={width} />
                  ) : (
                    <WhichCard question={item.question} rightFirst={item.rightFirst} moving={moving} width={width} />
                  )}
                </View>
              </View>
            );
          }}
        />
      ) : null}
    </View>
  );
}

const useStyles = themedStyles((colors) => ({
  fill: { flex: 1 },
  controls: { paddingHorizontal: SIDE, paddingTop: 12 },
  cell: { paddingHorizontal: SIDE, paddingBottom: GAP },
  card: {
    flexGrow: 1,
    gap: 16,
    padding: PADDING,
    borderRadius: radii.row,
    backgroundColor: withAlpha(colors.content, 0.05),
  },
  head: { gap: 4 },
  title: { color: colors.content, fontSize: 20, lineHeight: 26, fontWeight: "600" },
  rule: { color: colors.muted, fontSize: 15, lineHeight: 21 },
  use: { gap: 10, paddingTop: 14, borderTopWidth: 1, borderTopColor: withAlpha(colors.content, 0.08) },
  part: { gap: 2 },
  text: { color: colors.content, fontSize: 15, lineHeight: 21 },
  foot: { gap: 12, marginTop: "auto" },
  trust: { flexShrink: 1 },
  choices: { flexDirection: "row", gap: PANEL_GAP },
  choice: {
    flex: 1,
    gap: 8,
    padding: CHOICE_PADDING,
    borderWidth: 1,
    borderRadius: radii.row,
    borderColor: withAlpha(colors.content, 0.12),
  },
  choiceOn: { borderColor: withAlpha(colors.content, 0.4) },
  pressed: { transform: [{ scale: 0.97 }], opacity: 0.85 },
  centered: { textAlign: "center" },
  hint: { color: colors.muted },
  again: { paddingVertical: 12, color: colors.muted, fontSize: 13, lineHeight: 18, textAlign: "center" },
  end: { paddingVertical: 16, paddingHorizontal: SIDE, color: colors.muted, fontSize: 13, textAlign: "center" },
}));
