import { useHeaderHeight } from "expo-router/react-navigation";
import { router } from "expo-router";
import type { ReactNode } from "react";
import { Alert, Platform, Pressable, Text, TextInput, View, type TextInputProps } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import * as Haptics from "@/ui/haptics";
import { Icon, type IconName } from "@/ui/Icon";
import { showNotice } from "@/ui/notices";
import { radii, themedStyles, useColors, withAlpha } from "@/ui/theme";

import { getLearnState, reloadLearn, removeLearn, saveLearn, useLearnState } from "./learnStore";
import { openQuestion } from "./learnView";
import { questionBank } from "./shared/bank";
import type { LearnKind, LearnQuestion, LearnSaved, LearnScore, LearnWrite } from "./shared/types";

/*
 * Fork (Hari, L-565): the small pieces Learn's screens share.
 */

const why = (reason: unknown): string => (reason instanceof Error ? reason.message : String(reason));

/** Saves, or says it couldn't. False means nothing was kept. */
export function keep(...writes: LearnWrite[]): boolean {
  try {
    saveLearn(...writes);
    return true;
  } catch (reason) {
    showNotice("Couldn’t save", why(reason), "error");
    return false;
  }
}

export function forget(kind: LearnKind, id: string): void {
  try {
    removeLearn(kind, id);
  } catch (reason) {
    showNotice("Couldn’t delete", why(reason), "error");
  }
}

export function confirmDelete(title: string, detail: string, kind: LearnKind, id: string): void {
  Alert.alert(title, detail, [
    { text: "Cancel", style: "cancel" },
    { text: "Delete", style: "destructive", onPress: () => forget(kind, id) },
  ]);
}

export function useBank(): LearnQuestion[] {
  const { question } = useLearnState().tables;
  return questionBank([...question.values()]);
}

/** A page of Learn: under the header, and with the focused field above the keyboard. */
export function LearnPage({ children }: { children: ReactNode }) {
  const styles = useStyles();
  const { bottom } = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const { error } = useLearnState();
  const android = Platform.OS === "android";
  return (
    <KeyboardAwareScrollView
      bottomOffset={24}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      // As SettingsPage: Android has no automatic insets under a see-through header.
      contentInsetAdjustmentBehavior={android ? "never" : "automatic"}
      contentContainerStyle={[
        styles.page,
        { paddingTop: android ? headerHeight + 12 : 12, paddingBottom: bottom + 40 },
      ]}
    >
      {error ? (
        <EmptyBox title="Couldn’t open your learning data" text={error}>
          <TextButton label="Try again" onPress={reloadLearn} />
        </EmptyBox>
      ) : (
        children
      )}
    </KeyboardAwareScrollView>
  );
}

export function EmptyBox({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.emptyBox}>
      <Text style={styles.emptyTitle}>{title}</Text>
      {text ? <Text style={styles.empty}>{text}</Text> : null}
      {children ? <View style={styles.emptyActions}>{children}</View> : null}
    </View>
  );
}

/** A small heading over a part of a card or page. */
export function Label({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <Text style={styles.label}>{children}</Text>;
}

export function PrimaryButton({
  label,
  disabled = false,
  onPress,
}: {
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.primary, disabled && styles.disabled, pressed && styles.pressedScale]}
    >
      <Text style={styles.primaryLabel}>{label}</Text>
    </Pressable>
  );
}

/** A quiet button without a fill, as the one at a button row's left end. */
export function TextButton({
  label,
  expanded,
  onPress,
}: {
  label: string;
  /** For one that shows and hides something. */
  expanded?: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.textButton, pressed && styles.pressedScale]}
    >
      <Text style={styles.textButtonLabel}>{label}</Text>
    </Pressable>
  );
}

/** One row of buttons: `left` at the start, the rest at the end. */
export function ActionRow({ left, children }: { left?: ReactNode; children?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.actions}>
      {left}
      <View style={styles.actionsEnd}>{children}</View>
    </View>
  );
}

export function IconAction({
  icon,
  label,
  selected,
  disabled = false,
  onPress,
}: {
  icon: IconName;
  label: string;
  selected?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.iconAction, disabled && styles.disabled, pressed && styles.pressedScale]}
    >
      <Icon name={icon} size={19} color={selected ? colors.accent : colors.muted} />
    </Pressable>
  );
}

/** The bookmark that keeps something in Saved, or takes it out again. */
export function SaveButton({ item }: { item: Omit<LearnSaved, "createdAt"> }) {
  const saved = useLearnState().tables.saved.has(item.id);
  return (
    <IconAction
      icon="bookmark"
      label={saved ? "Remove from Saved" : "Save"}
      selected={saved}
      onPress={() => {
        void Haptics.selectionAsync();
        if (getLearnState().tables.saved.has(item.id)) forget("saved", item.id);
        else keep({ kind: "saved", value: { ...item, createdAt: Date.now() } });
      }}
    />
  );
}

export function questionBookmark(question: LearnQuestion): Omit<LearnSaved, "createdAt"> {
  return {
    id: `question-${question.id}`,
    kind: "question",
    title: question.prompt,
    body: "",
    questionId: question.id,
  };
}

const BARS = [1, 2, 3];

export function ScoreMark({ score }: { score: LearnScore }) {
  const styles = useStyles();
  return (
    <View style={styles.score} accessible accessibilityLabel={`Score ${score} of 3`}>
      {BARS.map((bar) => (
        <View key={bar} style={[styles.bar, bar <= score && styles.barOn]} />
      ))}
      <Text style={styles.scoreText}>{score}/3</Text>
    </View>
  );
}

/** What the learner wrote, set apart by a line at its side. */
export function OwnAnswer({ children, lines }: { children: string; lines?: number }) {
  const styles = useStyles();
  return (
    <View style={styles.own}>
      <Text style={styles.ownText} numberOfLines={lines} selectable>
        {children}
      </Text>
    </View>
  );
}

export function Field(props: TextInputProps & { minHeight?: number }) {
  const { minHeight, style, ...input } = props;
  const styles = useStyles();
  const colors = useColors();
  return (
    <TextInput
      placeholderTextColor={colors.faint}
      textAlignVertical={input.multiline ? "top" : "center"}
      scrollEnabled={input.multiline ? false : undefined}
      {...input}
      style={[styles.field, minHeight ? { minHeight } : null, style]}
    />
  );
}

/** A question's words, which open it while it still exists. */
export function QuestionLink({ id, prompt }: { id: string; prompt: string }) {
  const styles = useStyles();
  const exists = useBank().some((question) => question.id === id);
  return (
    <Text
      style={styles.question}
      accessibilityRole={exists ? "link" : undefined}
      onPress={exists ? () => showQuestion(id) : undefined}
    >
      {prompt}
    </Text>
  );
}

/** Opens a question from one of the screens over Learn's page. */
export function showQuestion(id: string): void {
  if (openQuestion(id)) router.back();
}

export function dayLabel(at: number): string {
  const day = new Date(at);
  const today = new Date();
  if (day.toDateString() === today.toDateString()) return "Today";
  return day.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    ...(day.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }),
  });
}

const useStyles = themedStyles((colors) => ({
  page: { paddingHorizontal: 20 },
  emptyBox: { alignItems: "center", gap: 6, marginTop: 40, paddingHorizontal: 24 },
  emptyTitle: { color: colors.content, fontSize: 17, fontWeight: "600", textAlign: "center" },
  empty: { color: colors.muted, fontSize: 15, lineHeight: 21, textAlign: "center" },
  emptyActions: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 10 },
  label: { color: colors.muted, fontSize: 13 },
  primary: {
    minHeight: 36,
    justifyContent: "center",
    paddingHorizontal: 14,
    borderRadius: radii.pill,
    backgroundColor: colors.accent,
  },
  primaryLabel: { color: colors.onAccent, fontSize: 14, fontWeight: "600" },
  textButton: { minHeight: 36, justifyContent: "center" },
  textButtonLabel: { color: colors.muted, fontSize: 14, fontWeight: "600" },
  disabled: { opacity: 0.4 },
  pressedScale: { transform: [{ scale: 0.97 }], opacity: 0.85 },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  actionsEnd: { flexDirection: "row", alignItems: "center", gap: 8, marginLeft: "auto" },
  iconAction: { width: 38, height: 38, alignItems: "center", justifyContent: "center" },
  score: { flexDirection: "row", alignItems: "center", gap: 3 },
  bar: { width: 12, height: 4, borderRadius: 2, backgroundColor: withAlpha(colors.content, 0.15) },
  barOn: { backgroundColor: colors.accent },
  scoreText: { color: colors.content, fontSize: 13, fontWeight: "600", marginLeft: 4, fontVariant: ["tabular-nums"] },
  own: { borderLeftWidth: 2, borderLeftColor: withAlpha(colors.content, 0.15), paddingLeft: 12 },
  ownText: { color: colors.muted, fontSize: 15, lineHeight: 22 },
  field: {
    color: colors.content,
    fontSize: 16,
    lineHeight: 22,
    padding: 14,
    borderRadius: radii.row,
    borderWidth: 1,
    borderColor: colors.stroke,
    backgroundColor: withAlpha(colors.content, 0.05),
  },
  question: { color: colors.content, fontSize: 16, lineHeight: 22, fontWeight: "500" },
}));
