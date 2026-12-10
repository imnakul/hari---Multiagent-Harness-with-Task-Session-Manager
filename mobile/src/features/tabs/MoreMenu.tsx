import { useEffect, useRef, useState } from "react";
import { BlurView } from "expo-blur";
import { Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { MONOS_ENABLED } from "@/features/connection/selection";
import { BackdropWindow, useBackdrop } from "@/features/wallpaper/Backdrop";
import { MenuRow, type MenuAction } from "@/ui/ChoiceMenu";
import type { IconName } from "@/ui/Icon";
import { themedStyles, useColors, useLook, useScheme, withAlpha } from "@/ui/theme";

export type MoreDestination =
  | "monos"
  | "/tasks"
  | "/notes"
  | "/notifications"
  | "/schedules"
  | "/settings";

export const MORE_ITEMS: { label: string; icon: IconName; to: MoreDestination }[] = [
  ...(MONOS_ENABLED ? [{ label: "Monos", icon: "sparkle" as const, to: "monos" as const }] : []),
  { label: "Tasks", icon: "tasks", to: "/tasks" },
  { label: "Notes", icon: "note", to: "/notes" },
  { label: "Notifications", icon: "notifications", to: "/notifications" },
  // Fork (Hari, L-494).
  { label: "Scheduled", icon: "clock", to: "/schedules" },
  { label: "Settings", icon: "settings", to: "/settings" },
];

// As DropUpMenu's (L-299).
const OPEN = { duration: 220, easing: Easing.out(Easing.cubic) };
const CLOSE = { duration: 160, easing: Easing.in(Easing.cubic) };

/**
 * Fork (Hari, L-476): the More tab's menu, grown up out of the tab at the
 * bar's right end, where the right thumb is, in place of a More page. In a
 * see-through window (Modal) so a tap anywhere outside closes it; a chosen
 * place opens once the menu has closed.
 *
 * Glass like the composer's, not a solid sheet: on Android (no live blur,
 * L-235) the softened wallpaper behind it under the glass card colour, so the
 * list below doesn't show through; on iOS a real blur. Solid without a
 * wallpaper, as the composer is.
 */
export function MoreMenu({
  open,
  bottom,
  right,
  onClose,
  onPick,
}: {
  open: boolean;
  /** The menu's distance from the screen's bottom: just above the bar. */
  bottom: number;
  right: number;
  onClose: () => void;
  onPick: (to: MoreDestination) => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  const reduceMotion = useReducedMotion();
  const scheme = useScheme();
  const backdrop = useBackdrop(false);
  const glassLook = useLook().glass !== null;
  const wallpaperGlass = Platform.OS === "android" && glassLook && backdrop !== null;
  const iosBlur = Platform.OS === "ios";
  const [mounted, setMounted] = useState(open);
  const progress = useSharedValue(0);
  const chosen = useRef<MoreDestination | null>(null);

  const gone = () => {
    setMounted(false);
    const to = chosen.current;
    chosen.current = null;
    if (to) onPick(to);
  };

  // Mounted as soon as it opens, in render, so the window is there for the rise.
  if (open && !mounted) setMounted(true);
  useEffect(() => {
    if (open) {
      progress.set(withTiming(1, reduceMotion ? { duration: 0 } : OPEN));
    } else {
      progress.set(
        withTiming(0, reduceMotion ? { duration: 0 } : CLOSE, (finished) => {
          if (finished) scheduleOnRN(gone);
        }),
      );
    }
    // `gone` reads only refs and setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, progress, reduceMotion]);

  const menuStyle = useAnimatedStyle(() => {
    const p = progress.get();
    return { opacity: p, transform: [{ translateY: (1 - p) * 10 }, { scale: 0.86 + 0.14 * p }] };
  });

  const actions: MenuAction[] = MORE_ITEMS.map((item) => ({
    label: item.label,
    icon: item.icon,
    onPress: () => {
      chosen.current = item.to;
      onClose();
    },
  }));

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <Pressable accessibilityLabel="Close menu" onPress={onClose} style={StyleSheet.absoluteFill} />
      <Animated.View
        accessibilityViewIsModal
        style={[
          styles.menu,
          { bottom, right, borderColor: colors.stroke },
          (wallpaperGlass || iosBlur) && styles.clear,
          menuStyle,
        ]}
      >
        {wallpaperGlass && backdrop ? (
          <>
            <BackdropWindow layer={backdrop} right={right} bottom={bottom} />
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.listCard }]} />
          </>
        ) : null}
        {iosBlur ? (
          <>
            <BlurView intensity={40} tint={scheme} style={StyleSheet.absoluteFill} />
            <View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(colors.surface, 0.5) }]}
            />
          </>
        ) : null}
        {actions.map((action, row) => (
          <View key={action.label}>
            {row > 0 ? <View style={styles.divider} /> : null}
            <MenuRow action={action} onPress={action.onPress} />
          </View>
        ))}
      </Animated.View>
    </Modal>
  );
}

const useStyles = themedStyles((colors) => ({
  menu: {
    position: "absolute",
    width: 220,
    transformOrigin: "bottom right",
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    backgroundColor: colors.sheet,
    overflow: "hidden",
    elevation: 12,
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
  },
  clear: { backgroundColor: "transparent" },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 52, backgroundColor: colors.stroke },
}));
