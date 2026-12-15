import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut, LinearTransition } from "react-native-reanimated";

import { useOffline } from "@/features/connection/ConnectionNotice";
import { useConnection } from "@/features/connection/ConnectionProvider";
import { Icon } from "@/ui/Icon";
import { LiquidView } from "@/ui/LiquidView";
import { radii, themedStyles, useColors, withAlpha } from "@/ui/theme";

import { removeQueuedMessage, retryQueuedMessage, useOutbox } from "./outbox";

/**
 * Fork (Hari, L-505): the chat's messages waiting on the phone for the
 * computer, above the composer in the glass of the desktop's queue strip.
 * Each can be removed; one that failed says why and can be retried.
 */
export function OutboxStrip({ conversationId }: { conversationId: string }) {
  const styles = useStyles();
  const colors = useColors();
  const desktop = useConnection().pairing?.desktop.fingerprint;
  const offline = useOffline();
  const waiting = useOutbox(desktop, conversationId);
  if (waiting.length === 0) return null;
  const failed = waiting.find((item) => item.error);
  const notice = failed
    ? "A message couldn’t be sent"
    : offline
      ? `Sends when your computer reconnects · ${waiting.length}`
      : "Sending…";

  return (
    <Animated.View
      entering={FadeIn.duration(180)}
      exiting={FadeOut.duration(140)}
      layout={LinearTransition.duration(180)}
      style={styles.card}
      accessibilityLabel="Messages waiting to send"
    >
      <LiquidView fill row={false} borderRadius={radii.row + 6} style={StyleSheet.absoluteFill}>
        <View />
      </LiquidView>
      <View style={styles.notice} accessibilityLiveRegion="polite">
        <Icon name="clock" size={14} color={failed ? colors.deletions : colors.muted} />
        <Text style={styles.noticeText} numberOfLines={2}>
          {notice}
        </Text>
        {failed ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retry sending"
            disabled={offline}
            onPress={() => retryQueuedMessage(failed.id)}
            hitSlop={8}
            style={[styles.retry, offline && styles.dimmed]}
          >
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        ) : null}
      </View>
      {waiting.map((item, index) => {
        const files = item.attachments.length;
        const label = item.text || `${files} ${files === 1 ? "file" : "files"}`;
        return (
          <View key={item.id} style={[styles.row, index > 0 && styles.divider]}>
            <View style={styles.rowText}>
              <Text style={styles.label} numberOfLines={2}>
                {label}
              </Text>
              {item.error ? (
                <Text style={styles.rowError} numberOfLines={2}>
                  {item.error}
                </Text>
              ) : item.text && files > 0 ? (
                <Text style={styles.rowHint}>
                  {`With ${files} ${files === 1 ? "file" : "files"}`}
                </Text>
              ) : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Remove waiting message: ${label}`}
              onPress={() => removeQueuedMessage(item.id)}
              hitSlop={4}
              style={({ pressed }) => [styles.button, pressed && styles.pressed]}
            >
              <Icon name="trash" size={17} color={colors.muted} />
            </Pressable>
          </View>
        );
      })}
    </Animated.View>
  );
}

const useStyles = themedStyles((colors) => ({
  card: {
    marginHorizontal: 12,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: radii.row + 6,
    borderCurve: "continuous",
    overflow: "hidden",
  },
  notice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 36,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.stroke,
  },
  noticeText: { flex: 1, color: colors.muted, fontSize: 13 },
  retry: { paddingHorizontal: 4, paddingVertical: 6 },
  retryText: { color: colors.accent, fontSize: 14, fontWeight: "600" },
  row: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.stroke },
  rowText: { flex: 1, minWidth: 0, paddingVertical: 6, gap: 2 },
  label: { color: colors.content, fontSize: 14, lineHeight: 19 },
  rowHint: { color: colors.muted, fontSize: 12 },
  rowError: { color: colors.deletions, fontSize: 12 },
  button: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.pill,
  },
  pressed: { backgroundColor: withAlpha(colors.content, 0.08) },
  dimmed: { opacity: 0.4 },
}));
