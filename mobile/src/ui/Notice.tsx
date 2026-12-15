import { useEffect, useSyncExternalStore } from "react";
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInUp, FadeOutUp } from "react-native-reanimated";
import { FullWindowOverlay } from "react-native-screens";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "./Icon";
import { LiquidView } from "./LiquidView";
import { themedStyles, useColors } from "./theme";
import { currentNotice, hideNotice as hide, subscribeNotice, type Notice } from "./notices";

// Fork (Hari, L-506): the notice posted with `showNotice` (./notices), at the
// top in the glass of the composer; tap to close; it goes by itself after
// long enough to read. Questions that need an answer (delete?) stay native.

/** Long enough to read: about 4 words a second, 4 to 10 seconds. */
function readingTime(notice: Notice): number {
  const words = `${notice.title} ${notice.message ?? ""}`.trim().split(/\s+/).length;
  return Math.min(10_000, Math.max(4_000, 1_500 + words * 250));
}

/** Mounted once, at the root, above the app's screens. */
export function NoticeHost() {
  const notice = useSyncExternalStore(subscribeNotice, currentNotice);
  const styles = useStyles();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (!notice) return;
    if (Platform.OS === "ios")
      AccessibilityInfo.announceForAccessibility(
        [notice.title, notice.message].filter(Boolean).join(". "),
      );
    const timer = setTimeout(() => hide(notice.id), readingTime(notice));
    return () => clearTimeout(timer);
  }, [notice]);
  // The layer stays, so a closing notice can fade out of it.
  const card = (
    <View pointerEvents="box-none" style={[styles.layer, { top: insets.top + 8 }]}>
      {notice ? (
        <Animated.View
          key={notice.id}
          entering={FadeInUp.duration(220)}
          exiting={FadeOutUp.duration(160)}
          style={styles.card}
        >
          <LiquidView fill row={false} borderRadius={22} style={StyleSheet.absoluteFill}>
            <View />
          </LiquidView>
          <Pressable
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            accessibilityHint="Closes this notice"
            onPress={() => hide(notice.id)}
            style={styles.body}
          >
            <Icon
              name={notice.tone === "error" ? "info" : "check"}
              size={18}
              color={notice.tone === "error" ? colors.deletions : colors.accent}
            />
            <View style={styles.text}>
              <Text style={styles.title} numberOfLines={2}>
                {notice.title}
              </Text>
              {notice.message ? (
                <Text style={styles.message} numberOfLines={4}>
                  {notice.message}
                </Text>
              ) : null}
            </View>
          </Pressable>
        </Animated.View>
      ) : null}
    </View>
  );
  // iOS presents native modals above the app's own views; Android keeps
  // them in the same window, so the root layer is on top already.
  return Platform.OS === "ios" ? <FullWindowOverlay>{card}</FullWindowOverlay> : card;
}

const useStyles = themedStyles((colors) => ({
  layer: { position: "absolute", left: 12, right: 12, alignItems: "center" },
  card: {
    width: "100%",
    maxWidth: 520,
    borderRadius: 22,
    borderCurve: "continuous",
    overflow: "hidden",
  },
  body: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  text: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: colors.content, fontSize: 15, fontWeight: "600" },
  message: { color: colors.muted, fontSize: 14, lineHeight: 19 },
}));
