import { use, useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

import * as Haptics from "@/ui/haptics";
import { Icon } from "@/ui/Icon";
import { themedStyles, useColors, withAlpha, type Palette } from "@/ui/theme";

import type { MarkdownBlock } from "./markdownParser";
import { ReplyAnswers, ReplyId, useIsLatestReply, useReplyPicks } from "./replyPicks";
import { pickToken, type LabelTone } from "./shared/replyChoices";
import { TranscriptConversation } from "./transcriptConversation";
import { readChecks, writeChecks } from "./visualChecks";

type OptionsBlock = Extract<MarkdownBlock, { type: "options" }>;

/** A label's colour, the same meaning as on the desktop. */
export function labelColor(tone: LabelTone, colors: Palette): string {
  switch (tone) {
    case "decision":
      return colors.accent;
    case "recommended":
      return colors.additions;
    case "research":
      return colors.fileRef;
    case "practice":
      return colors.content;
    case "take":
      return colors.caution;
  }
}

/** A short coloured tag inside a line of text. */
export function ReplyLabel({ tone, text }: { tone: LabelTone; text: string }) {
  const styles = useStyles();
  const color = labelColor(tone, useColors());
  // Inline text takes no padding; the hard spaces give the tag its edges.
  return (
    <Text style={[styles.label, { color, backgroundColor: withAlpha(color, 0.14) }]}>
      {`\u00a0${text}\u00a0`}
    </Text>
  );
}

/**
 * Fork (Hari, L-577): a question's lettered options. In the latest reply a tap
 * writes "1A" into the message box, swaps it, or takes it back. In a reply you
 * answered the box you chose stays ticked, greyed out; that one, and any while
 * the agent works, can't be tapped.
 */
export function ReplyOptions({
  block,
  render,
}: {
  block: OptionsBlock;
  render: (blocks: MarkdownBlock[], tappable: boolean) => ReactNode;
}) {
  const styles = useStyles();
  const colors = useColors();
  const latest = useIsLatestReply();
  const picks = useReplyPicks(use(TranscriptConversation));
  const live = latest ? picks : undefined;
  const id = use(ReplyId);
  const answered = use(ReplyAnswers);
  const chosen = live ? live.picks : id && !latest ? answered(id) : [];
  return (
    <View style={styles.rows}>
      {block.options.map((option) => {
        const picked = chosen.includes(pickToken(block.number, option.letter));
        const content = (
          <>
            <View style={[styles.box, !live && styles.boxPast, picked && (live ? styles.boxTicked : styles.boxChosen)]}>
              {picked ? (
                <Icon
                  name="check"
                  size={13}
                  strokeWidth={2.4}
                  color={live ? colors.onAccent : withAlpha(colors.content, 0.8)}
                />
              ) : null}
            </View>
            <View style={styles.body}>{render(option.blocks, !!live)}</View>
          </>
        );
        return live ? (
          <Pressable
            key={option.letter}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: picked }}
            accessibilityLabel={`${pickToken(block.number, option.letter)}: ${option.label}`}
            onPress={() => {
              void Haptics.selectionAsync();
              live.toggle(block.number, option.letter);
            }}
            style={({ pressed }) => [
              styles.option,
              styles.optionLive,
              picked && styles.optionPicked,
              pressed && styles.pressed,
            ]}
          >
            {content}
          </Pressable>
        ) : (
          <View
            key={option.letter}
            accessible
            accessibilityRole="checkbox"
            accessibilityState={{ checked: picked, disabled: true }}
            accessibilityLabel={`${pickToken(block.number, option.letter)}: ${option.label}`}
            style={styles.option}
          >
            {content}
          </View>
        );
      })}
    </View>
  );
}

/** Rows that can be ticked; a tick stays on this phone and is never sent. */
export function CheckRows({
  id,
  items,
}: {
  /** The list's key (checklistKey). */
  id: string;
  items: { done: boolean; label: string; content: ReactNode; under?: ReactNode }[];
}) {
  const styles = useStyles();
  const colors = useColors();
  const [state, setState] = useState(() => ({ id, changed: readChecks(id) }));
  // The same list drawn again with other items reads its own ticks.
  const changed = state.id === id ? state.changed : readChecks(id);
  return (
    <View>
      {items.map((item, index) => {
        const checked = item.done !== changed.includes(index);
        return (
          <View key={index}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked }}
              accessibilityLabel={item.label}
              onPress={() => {
                void Haptics.selectionAsync();
                const next = changed.includes(index)
                  ? changed.filter((other) => other !== index)
                  : [...changed, index];
                writeChecks(id, next);
                setState({ id, changed: next });
              }}
              style={({ pressed }) => [styles.check, pressed && styles.pressed]}
            >
              <View style={[styles.box, checked && styles.boxTicked]}>
                {checked ? (
                  <Icon name="check" size={13} strokeWidth={2.4} color={colors.onAccent} />
                ) : null}
              </View>
              <Text style={[styles.checkText, checked && styles.checkTextDone]}>{item.content}</Text>
            </Pressable>
            {item.under ? <View style={styles.under}>{item.under}</View> : null}
          </View>
        );
      })}
    </View>
  );
}

const useStyles = themedStyles((colors) => ({
  label: { fontSize: 14, fontWeight: "600", fontStyle: "normal" },
  rows: { gap: 6 },
  option: { flexDirection: "row", gap: 10 },
  optionLive: {
    minHeight: 44,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderCurve: "continuous",
    backgroundColor: withAlpha(colors.content, 0.05),
  },
  optionPicked: { backgroundColor: withAlpha(colors.accent, 0.14) },
  pressed: { opacity: 0.7, transform: [{ scale: 0.98 }] },
  body: { flex: 1, minWidth: 0 },
  check: { flexDirection: "row", gap: 10, minHeight: 44, paddingVertical: 10 },
  box: {
    width: 20,
    height: 20,
    marginTop: 2,
    borderRadius: 6,
    borderCurve: "continuous",
    borderWidth: 1.5,
    borderColor: withAlpha(colors.content, 0.35),
    alignItems: "center",
    justifyContent: "center",
  },
  boxPast: { borderColor: withAlpha(colors.content, 0.2) },
  boxChosen: { backgroundColor: withAlpha(colors.content, 0.2), borderColor: "transparent" },
  boxTicked: { backgroundColor: colors.accent, borderColor: colors.accent },
  checkText: { flex: 1, color: colors.content, fontSize: 16, lineHeight: 24 },
  checkTextDone: { color: withAlpha(colors.content, 0.5), textDecorationLine: "line-through" },
  under: { paddingLeft: 30 },
}));
