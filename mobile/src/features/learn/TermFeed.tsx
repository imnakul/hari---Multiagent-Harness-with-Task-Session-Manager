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
import { Icon } from "@/ui/Icon";
import { SideSwipeArea } from "@/ui/SideScroll";
import { radii, themedStyles, useColors, withAlpha } from "@/ui/theme";

import { SaveTerm, Trust } from "./AnswerBlock";
import { Discussion } from "./Discussion";
import { ActionRow, EmptyBox, keep, Label, TextButton } from "./LearnParts";
import { getLearnState, useLearnState } from "./learnStore";
import { SceneView } from "./SceneView";
import { inFeed, termCard } from "./shared/cards";
import { termFacts } from "./shared/cards/facts";
import { askPanels } from "./shared/cards/pictures";
import { markCard, seenCard, termFeed, withNewTerms, type FeedItem } from "./shared/termFeed";
import { TOPIC_LABEL, type LearnQuestion } from "./shared/types";
import { TermFacts } from "./TermFacts";
import { DragPicture, PANEL_GAP, SideLabel, TermPicture } from "./TermPicture";

const READ_MS = 1_200;
const SIDE = 20;
const PADDING = 16;
const CHOICE_PADDING = 10;
const GAP = 12;

/** Terms already counted as seen since the app started. */
const noted = new Set<string>();

const TermCardView = memo(function TermCardView({
  question,
  current,
  read,
  moving,
  width,
}: {
  question: LearnQuestion;
  current: boolean;
  read: boolean;
  moving: boolean;
  width: number;
}) {
  const styles = useStyles();
  const [asking, setAsking] = useState(false);
  const colors = useColors();
  const card = useMemo(() => termCard(question), [question]);
  const facts = termFacts(question.id);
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
        <View style={styles.meta}>
          <Label>{TOPIC_LABEL[question.topic]}</Label>
          {read ? (
            <View style={styles.readTag}>
              <Icon name="check" size={14} color={colors.muted} />
              <Label>Read</Label>
            </View>
          ) : null}
        </View>
        <Text style={[styles.title, read && styles.titleRead]} accessibilityRole="header">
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
      <TermFacts facts={facts} />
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
              {facts.some((fact) => fact.source?.url === question.source?.url) ? null : <Trust question={question} />}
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
          ? "Tap one, or go on to the next."
          : `${panels[picked].good ? "Yes." : "Not this one."} ${rule}`}
      </Text>
    </>
  );
});

const VIEWABILITY = { itemVisiblePercentThreshold: 60 };

/** Fork (Hari, L-570, L-571): Terminology as picture cards, one at a time: swipe for the next. Works without the computer. */
export function TermFeed({
  questions,
  startId,
  opened,
  includeRead,
  onIncludeRead,
  onCurrent,
  controls,
}: {
  questions: readonly LearnQuestion[];
  startId?: string;
  /** `startId` was chosen in History or Saved, so it shows even when it is read. */
  opened: boolean;
  includeRead: boolean;
  onIncludeRead: () => void;
  onCurrent: (id: string) => void;
  /** The page's pickers, above the card. */
  controls: ReactElement;
}) {
  const styles = useStyles();
  const colors = useColors();
  const still = useReducedMotion();
  const paused = use(AnimationsPaused);
  const focused = useIsFocused();
  const headerHeight = useHeaderHeight();
  const { bottom } = useSafeAreaInsets();
  const seen = useLearnState().tables.card;
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [current, setCurrent] = useState<string>();
  // Built once, so a card marked as read stays where it is.
  const [feed, setFeed] = useState(() =>
    termFeed(questions, getLearnState().tables.card, { first: startId, opened, includeRead, still }),
  );
  const list = useRef<FlatList<FeedItem>>(null);
  const reading = useRef(startId);
  useEffect(() => {
    setFeed((before) => withNewTerms(before, questions, reading.current));
  }, [questions]);

  const latest = useRef(onCurrent);
  useEffect(() => {
    latest.current = onCurrent;
  });
  const onViewable = useCallback(({ viewableItems }: { viewableItems: ViewToken<FeedItem>[] }) => {
    const card = viewableItems[0]?.item;
    // Between two cards none is in view enough: the last one stays the current one.
    if (!card) return;
    setCurrent(card.key);
    reading.current = card.key;
    if (card.kind === "term") latest.current(card.question.id);
  }, []);

  const at = Math.max(0, feed.findIndex((item) => item.key === current));
  const item = feed[at];
  const go = (index: number) => list.current?.scrollToOffset({ offset: index * size.width, animated: !still });
  const isRead = (question: LearnQuestion) => seen.get(question.id)?.readAt !== undefined;
  const mark = (question: LearnQuestion) => {
    void Haptics.selectionAsync();
    keep({
      kind: "card",
      value: markCard(getLearnState().tables.card.get(question.id), question.id, Date.now(), !isRead(question)),
    });
  };

  const width = size.width - 2 * (SIDE + PADDING);
  const active = focused && !paused;
  const cards = questions.filter((question) => inFeed(question));
  const allRead = cards.length > 0 && cards.every(isRead);
  return (
    <View style={[styles.fill, { paddingTop: headerHeight, paddingBottom: bottom }]}>
      <View style={styles.controls}>{controls}</View>
      <SideSwipeArea style={styles.fill}>
        <View
          style={styles.fill}
          onLayout={({ nativeEvent: { layout } }) => setSize({ width: layout.width, height: layout.height })}
        >
          {size.width > 0 ? (
            <FlatList
              ref={list}
              data={feed}
              horizontal
              pagingEnabled
              keyExtractor={(entry) => entry.key}
              extraData={[current, seen, active, allRead]}
              keyboardShouldPersistTaps="handled"
              showsHorizontalScrollIndicator={false}
              getItemLayout={(_, index) => ({ length: size.width, offset: size.width * index, index })}
              initialNumToRender={1}
              maxToRenderPerBatch={1}
              windowSize={5}
              viewabilityConfig={VIEWABILITY}
              onViewableItemsChanged={onViewable}
              renderItem={({ item: entry }) => {
                const on = active && entry.key === (current ?? feed[0].key);
                const read = entry.kind === "term" && isRead(entry.question);
                return (
                  <View style={size}>
                    <KeyboardAwareScrollView
                      bottomOffset={24}
                      keyboardShouldPersistTaps="handled"
                      showsVerticalScrollIndicator={false}
                      contentContainerStyle={styles.page}
                    >
                      <View style={[styles.card, read && styles.cardRead]}>
                        {entry.kind === "term" ? (
                          <TermCardView
                            question={entry.question}
                            current={on}
                            read={read}
                            moving={on && !still}
                            width={width}
                          />
                        ) : entry.kind === "which" ? (
                          <WhichCard
                            question={entry.question}
                            rightFirst={entry.rightFirst}
                            moving={on && !still}
                            width={width}
                          />
                        ) : allRead && !includeRead ? (
                          <EmptyBox title={`You’ve read all ${cards.length} cards`} text="Make more from the menu at the top, or go through these again.">
                            <TextButton label="Include read" onPress={onIncludeRead} />
                          </EmptyBox>
                        ) : feed.length > 1 ? (
                          <EmptyBox title="That was the last card" text="Make more from the menu at the top, or start again.">
                            <TextButton
                              label="Start again"
                              onPress={() => {
                                setFeed(termFeed(questions, getLearnState().tables.card, { includeRead, still }));
                                setCurrent(undefined);
                                list.current?.scrollToOffset({ offset: 0, animated: false });
                              }}
                            />
                          </EmptyBox>
                        ) : (
                          <EmptyBox title="No cards here yet" text="Make some from the menu at the top: Make more questions." />
                        )}
                      </View>
                    </KeyboardAwareScrollView>
                  </View>
                );
              }}
            />
          ) : null}
        </View>
      </SideSwipeArea>
      {feed.length > 1 ? (
        <View style={styles.bar}>
          <Step label="Previous card" icon="arrowLeft" disabled={at === 0} onPress={() => go(at - 1)} />
          {item?.kind === "term" ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Mark as read"
              accessibilityState={{ selected: isRead(item.question) }}
              onPress={() => mark(item.question)}
              style={({ pressed }) => [styles.mark, isRead(item.question) && styles.marked, pressed && styles.pressed]}
            >
              <Icon name="check" size={18} color={isRead(item.question) ? colors.muted : colors.content} />
              <Text style={[styles.markLabel, isRead(item.question) && styles.hint]}>
                {isRead(item.question) ? "Read" : "Mark as read"}
              </Text>
            </Pressable>
          ) : (
            <View style={styles.fill} />
          )}
          <Step label="Next card" icon="chevronRight" disabled={at >= feed.length - 1} onPress={() => go(at + 1)} />
        </View>
      ) : null}
    </View>
  );
}

function Step({
  label,
  icon,
  disabled,
  onPress,
}: {
  label: string;
  icon: "arrowLeft" | "chevronRight";
  disabled: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.step, disabled && styles.disabled, pressed && styles.pressed]}
    >
      <Icon name={icon} size={20} color={colors.content} />
    </Pressable>
  );
}

const useStyles = themedStyles((colors) => ({
  fill: { flex: 1 },
  controls: { paddingHorizontal: SIDE, paddingTop: 12 },
  page: { flexGrow: 1, paddingHorizontal: SIDE },
  card: {
    flexGrow: 1,
    gap: 16,
    padding: PADDING,
    borderRadius: radii.row,
    borderWidth: 1,
    borderColor: "transparent",
    backgroundColor: withAlpha(colors.content, 0.05),
  },
  // Read: an outline instead of a fill, a quieter title and a tick.
  cardRead: { borderColor: withAlpha(colors.content, 0.1), backgroundColor: "transparent" },
  head: { gap: 4 },
  meta: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  readTag: { flexDirection: "row", alignItems: "center", gap: 4 },
  title: { color: colors.content, fontSize: 20, lineHeight: 26, fontWeight: "600" },
  titleRead: { color: colors.muted },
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
  bar: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: SIDE, paddingVertical: GAP },
  step: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.row,
    backgroundColor: withAlpha(colors.content, 0.06),
  },
  mark: {
    flex: 1,
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: radii.row,
    backgroundColor: withAlpha(colors.content, 0.12),
  },
  marked: { backgroundColor: withAlpha(colors.content, 0.04) },
  markLabel: { color: colors.content, fontSize: 15, fontWeight: "600" },
  disabled: { opacity: 0.35 },
}));
