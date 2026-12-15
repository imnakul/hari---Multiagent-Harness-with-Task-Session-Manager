import { useNavigation } from "expo-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardEvents } from "react-native-keyboard-controller";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaFrame, useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import { SheetGlass } from "./SheetGlass";
import { themedStyles } from "./theme";

// A sheet's own curve (as iOS's and Vaul's): it starts quickly but still
// visibly glides the rest of the way, so the rise reads as a slide (the
// old fade-in barely moved, L-508). Closing is shorter and speeds up as it
// leaves.
const CURVE = Easing.bezier(0.32, 0.72, 0, 1);
const OPEN = { duration: 300, easing: CURVE };
const CLOSE = { duration: 220, easing: Easing.bezier(0.4, 0, 1, 1) };
const SNAP = { duration: 260, easing: CURVE };
const INSTANT = { duration: 0 };
/** What every sheet and menu dims the screen behind it with. */
export const SHEET_DIM = "rgba(0,0,0,0.4)";
/** How far past a drag's end its speed carries it, in seconds of travel. */
const FLING = 0.18;
/** A fitted sheet's tallest, as a share of the screen. */
const FIT_MAX = 0.8;
/** An expandable sheet opens to this share of the screen, then up to the top. */
const PEEK = 0.66;
/** Room kept above an expanded sheet, under the status bar. */
const TOP_GAP = 8;

type SheetProps = {
  title: string;
  closeLabel?: string;
  /** Beside the title, at the right: a few small round buttons. */
  accessory?: ReactNode;
  /** Asked to close (a tap outside, a drag down, Back): the owner then sets `open` false. */
  onClose: () => void;
  /**
   * Opens part way and, dragged up (or when the keyboard opens), to near the
   * top: for a form. Otherwise the sheet fits its content.
   */
  expandable?: boolean;
  children: ReactNode;
};

/**
 * Fork (Hari, L-498, L-499, L-508): the app's bottom sheet, for any content:
 * glass over the wallpaper (as the More menu), a handle, a centred title and,
 * at its right, the owner's buttons (a schedule's Edit and Delete, say). It
 * slides up over a dimming screen and back down as it closes; its top (handle
 * and title) drags it down to close and, when `expandable`, up to expand.
 * The content brings its own scroll and bottom inset.
 *
 * Drawn in a see-through window (Modal), so it sits over everything. A screen
 * of its own that other screens push over (the schedule form, which opens the
 * model picker) uses `RouteGlassSheet` instead.
 */
export function GlassSheet({
  open,
  onDismiss,
  ...sheet
}: SheetProps & {
  open: boolean;
  /** Once the sheet has slid away and its window is gone. */
  onDismiss?: () => void;
}) {
  const [mounted, setMounted] = useState(open);
  // Mounted as soon as it opens, in render, so the window is there for the rise.
  if (open && !mounted) setMounted(true);
  const closed = () => {
    setMounted(false);
    // A frame on, once the window has gone: a picker started while it was
    // still closing took 10–20 s to open on Android (L-235).
    requestAnimationFrame(() => onDismiss?.());
  };
  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={sheet.onClose}
    >
      {/* A window of its own: gestures need their own root in it on Android. */}
      <GestureHandlerRootView style={styles.fill}>
        <SheetSurface {...sheet} open={open} onClosed={closed} />
      </GestureHandlerRootView>
    </Modal>
  );
}

/**
 * Fork (Hari, L-508): the same sheet as a whole screen of a stack, presented
 * as a `transparentModal` with no animation of its own, so a screen pushed
 * from it (the model picker) shows above it. Leaving it, by Back or
 * `router.back()`, slides the sheet down first.
 */
export function RouteGlassSheet(sheet: Omit<SheetProps, "onClose">) {
  const navigation = useNavigation();
  const [open, setOpen] = useState(true);
  // The leave held back while the sheet slides away, then let through.
  const leaving = useRef<{ action: Parameters<typeof navigation.dispatch>[0] } | null>(null);
  const left = useRef(false);
  useEffect(
    () =>
      navigation.addListener("beforeRemove", (event) => {
        if (left.current) return;
        event.preventDefault();
        leaving.current = { action: event.data.action };
        setOpen(false);
      }),
    [navigation],
  );
  return (
    <SheetSurface
      {...sheet}
      open={open}
      onClose={() => navigation.goBack()}
      onClosed={() => {
        left.current = true;
        const pending = leaving.current;
        leaving.current = null;
        if (pending) navigation.dispatch(pending.action);
        else navigation.goBack();
      }}
    />
  );
}

/** The sheet and its dimmed backdrop, filling whatever holds it. */
function SheetSurface({
  open,
  title,
  closeLabel = "Close",
  accessory,
  onClose,
  onClosed,
  expandable = false,
  children,
}: SheetProps & { open: boolean; onClosed: () => void }) {
  const themed = useStyles();
  const frame = useSafeAreaFrame();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const full = frame.height - insets.top - TOP_GAP;
  // How far down an expandable sheet sits when part way open.
  const rest = expandable ? Math.max(0, full - Math.min(full, Math.round(frame.height * PEEK))) : 0;

  // How far the sheet is moved down from where it lies when fully open; it
  // starts below the screen.
  const offset = useSharedValue(frame.height);
  const height = useSharedValue(expandable ? full : 0);
  const dragStart = useSharedValue(0);
  const [measured, setMeasured] = useState(expandable);
  const [expanded, setExpanded] = useState(false);
  // For the open and keyboard effects, which run on their own triggers only.
  const expandedRef = useRef(false);
  useEffect(() => {
    expandedRef.current = expanded;
  }, [expanded]);

  const timing = (config: typeof OPEN) => (reduceMotion ? INSTANT : config);
  const closeDone = () => onClosed();

  useEffect(() => {
    if (!measured) {
      // Closed before it was ever laid out: nothing to slide away.
      if (!open) onClosed();
      return;
    }
    if (open) {
      offset.set(withTiming(expandedRef.current ? 0 : rest, timing(OPEN)));
    } else {
      offset.set(
        withTiming(height.get(), timing(CLOSE), (finished) => {
          if (finished) scheduleOnRN(closeDone);
        }),
      );
    }
    // Runs as it opens or closes; the rest is read as it is then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, measured]);

  // A form's field takes the keyboard: the sheet opens all the way, so the
  // field and what is under it stay above the keys.
  useEffect(() => {
    if (!expandable) return;
    const shown = KeyboardEvents.addListener("keyboardWillShow", () => {
      if (expandedRef.current) return;
      setExpanded(true);
      offset.set(withTiming(0, timing(SNAP)));
    });
    return () => shown.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expandable, offset, reduceMotion]);

  const settledPart = () => setExpanded(false);
  const pan = Gesture.Pan()
    .onStart(() => {
      cancelAnimation(offset);
      dragStart.set(offset.get());
    })
    .onUpdate((event) => {
      const next = dragStart.get() + event.translationY;
      // Past fully open it gives a little, then holds.
      offset.set(next < 0 ? next * 0.2 : next);
    })
    .onEnd((event) => {
      const sheetHeight = height.get();
      const projected = offset.get() + event.velocityY * FLING;
      const stops = expandable ? [0, rest, sheetHeight] : [0, sheetHeight];
      let target = stops[0];
      for (const stop of stops)
        if (Math.abs(projected - stop) < Math.abs(projected - target)) target = stop;
      if (target === sheetHeight) {
        scheduleOnRN(onClose);
        return;
      }
      if (target === 0 && expandable) scheduleOnRN(setExpanded, true);
      offset.set(
        withTiming(target, reduceMotion ? INSTANT : SNAP, (finished) => {
          if (finished && target === rest && expandable) scheduleOnRN(settledPart);
        }),
      );
    });

  const dimStyle = useAnimatedStyle(() => {
    const span = Math.max(1, height.get() - rest);
    return { opacity: Math.min(1, Math.max(0, 1 - (offset.get() - rest) / span)) };
  });
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: offset.get() }] }));

  return (
    <View style={styles.fill}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.dim, dimStyle]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal
        onLayout={(event) => {
          if (expandable) return;
          const laidOut = event.nativeEvent.layout.height;
          height.set(laidOut);
          if (measured) return;
          offset.set(laidOut);
          setMeasured(true);
        }}
        style={[
          themed.sheet,
          expandable ? { height: full } : { maxHeight: Math.round(frame.height * FIT_MAX) },
          sheetStyle,
        ]}
      >
        <SheetGlass offset={offset} />
        <GestureDetector gesture={pan}>
          <View style={themed.top}>
            <View style={themed.handle} />
            <View style={themed.header}>
              <Text
                accessibilityRole="header"
                numberOfLines={1}
                style={[themed.title, accessory ? themed.titleBeside : null]}
              >
                {title}
              </Text>
              {accessory ? <View style={themed.accessory}>{accessory}</View> : null}
            </View>
          </View>
        </GestureDetector>
        {/* Part way open, the bottom of an expandable sheet is below the
            screen: its content ends at the screen's edge instead. */}
        <View style={expandable ? [styles.fill, { paddingBottom: expanded ? 0 : rest }] : styles.fit}>
          {children}
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  fit: { flexShrink: 1 },
  dim: { backgroundColor: SHEET_DIM },
});

// As WorkspaceMenu.android's sheet.
const useStyles = themedStyles((colors) => ({
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    overflow: "hidden",
  },
  top: { paddingTop: 8 },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.faint,
    alignSelf: "center",
  },
  header: {
    height: 56,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  title: { color: colors.content, fontSize: 20, fontWeight: "600" },
  // Room for two round buttons at the right, the title still centred.
  titleBeside: { paddingHorizontal: 72 },
  accessory: {
    position: "absolute",
    right: 12,
    top: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
}));
