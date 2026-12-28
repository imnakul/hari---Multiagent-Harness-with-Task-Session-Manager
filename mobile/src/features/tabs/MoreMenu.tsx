import { useEffect, useRef, useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { MONOS_ENABLED } from "@/features/connection/selection";
import { MenuRow, type MenuAction } from "@/ui/ChoiceMenu";
import { SHEET_DIM } from "@/ui/GlassSheet";
import type { IconName } from "@/ui/Icon";
import { SheetGlass } from "@/ui/SheetGlass";
import { themedStyles, useColors } from "@/ui/theme";

export type MoreDestination =
  | "monos"
  | "/tasks"
  | "/notes"
  | "/notifications"
  | "/schedules"
  | "/resources"
  | "/learn"
  | "/settings";

export const MORE_ITEMS: { label: string; icon: IconName; to: MoreDestination }[] = [
  ...(MONOS_ENABLED ? [{ label: "Monos", icon: "sparkle" as const, to: "monos" as const }] : []),
  { label: "Tasks", icon: "tasks", to: "/tasks" },
  { label: "Notes", icon: "note", to: "/notes" },
  // Fork (Hari, L-579).
  { label: "Resources", icon: "resources", to: "/resources" },
  { label: "Notifications", icon: "notifications", to: "/notifications" },
  // Fork (Hari, L-494).
  { label: "Scheduled", icon: "clock", to: "/schedules" },
  // Fork (Hari, L-565).
  { label: "Learn", icon: "learn", to: "/learn" },
  { label: "Settings", icon: "settings", to: "/settings" },
];

// As DropUpMenu's (L-299).
const OPEN = { duration: 220, easing: Easing.out(Easing.cubic) };
const CLOSE = { duration: 160, easing: Easing.in(Easing.cubic) };
/**
 * Fork (Hari, L-509): the wallpaper under the menu is softened at least this
 * much: at the app's own setting, a small menu read as a hole in the page
 * rather than glass.
 */
const MENU_BLUR = 24;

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
 *
 * Fork (Hari, L-509): as the bottom sheets are, through `SheetGlass`, the
 * wallpaper softened more, and the screen behind dimmed while it is open.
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
  const dimStyle = useAnimatedStyle(() => ({ opacity: progress.get() }));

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
      <Animated.View style={[StyleSheet.absoluteFill, styles.dim, dimStyle]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close menu"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal
        style={[styles.menu, { bottom, right, borderColor: colors.stroke }, menuStyle]}
      >
        <SheetGlass right={right} bottom={bottom} blur={MENU_BLUR} />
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
    overflow: "hidden",
    elevation: 12,
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
  },
  dim: { backgroundColor: SHEET_DIM },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 52, backgroundColor: colors.stroke },
}));
