import { router } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";

import { Icon } from "@/ui/Icon";
import { radii, themedStyles, useColors, withAlpha } from "@/ui/theme";

import { useOverviewOnFocus, usePinnedBookmarks } from "./sessionOverview";

/**
 * Fork (Hari, L-453): the bookmarks pinned on the desktop, above the
 * composer: the newest one's opening line, with a tick per pin (up to four).
 * Read-only; a tap opens the overview's Bookmarks. Pins are set on the desktop.
 */
export function PinnedStrip({ conversationId }: { conversationId: string }): ReactNode {
  useOverviewOnFocus(conversationId);
  const pinned = usePinnedBookmarks(conversationId);
  const styles = useStyles();
  const colors = useColors();
  const head = pinned[0];
  if (!head) return null;
  const line = head.text.replace(/[#*`>|_-]+/g, " ").replace(/\s+/g, " ").trim() || "Pinned";
  return (
    <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${pinned.length} pinned: ${line}`}
        accessibilityHint="Opens the chat's bookmarks"
        onPress={() =>
          router.push({ pathname: "/session-overview", params: { conversationId, tab: "bookmarks" } })
        }
        style={({ pressed }) => [styles.strip, pressed && styles.pressed]}
      >
        {pinned.length > 1 ? (
          <View style={styles.ticks}>
            {Array.from({ length: Math.min(pinned.length, 4) }, (_, at) => (
              <View
                key={at}
                style={[styles.tick, { backgroundColor: at === 0 ? colors.accent : withAlpha(colors.accent, 0.3) }]}
              />
            ))}
          </View>
        ) : null}
        <Icon name="pin" size={16} color={colors.accent} />
        <Text style={styles.text} numberOfLines={1}>
          {line}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

const useStyles = themedStyles((colors) => ({
  strip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 12,
    marginBottom: 8,
    borderRadius: radii.card,
    borderCurve: "continuous",
    backgroundColor: withAlpha(colors.surface, 0.72),
  },
  pressed: { opacity: 0.7, transform: [{ scale: 0.98 }] },
  ticks: { gap: 2, justifyContent: "center" },
  tick: { width: 3, height: 6, borderRadius: 1.5 },
  text: { flex: 1, color: colors.content, fontSize: 14 },
}));
