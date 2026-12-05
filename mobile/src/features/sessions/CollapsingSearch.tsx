import { useEffect, useRef, useState, type ReactNode } from "react";
import { Keyboard, Pressable, Text, TextInput, View, type LayoutChangeEvent } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";

import { SEARCH_BAR } from "@/features/files/FileSearchBar";
import { Icon } from "@/ui/Icon";
import { LiquidView } from "@/ui/LiquidView";
import { themedStyles, useColors, useScheme } from "@/ui/theme";

const OPEN = { duration: 240, easing: Easing.out(Easing.cubic) };
const CLOSE = { duration: 200, easing: Easing.inOut(Easing.cubic) };

/**
 * Fork (Hari, L-476): the Sessions tab's one-line header. The project's name
 * on the left; a round search button and the filter on the right. A tap on
 * search slides the field open leftward over the name; a tap anywhere else
 * (the keyboard going away) shrinks it back to the button, unless it has text,
 * so a search never hides itself. Moves only by transform and opacity: the
 * field is full width, slid right inside a rounded clip so only its search
 * icon shows as a circle.
 */
export function CollapsingSearch({
  title,
  value,
  onChange,
  placeholder,
  accessory,
}: {
  title?: string;
  value: string;
  onChange: (text: string) => void;
  placeholder: string;
  accessory?: ReactNode;
}) {
  const styles = useStyles();
  const colors = useColors();
  const scheme = useScheme();
  const reduceMotion = useReducedMotion();
  const input = useRef<TextInput>(null);
  const [width, setWidth] = useState(0);
  const [focused, setFocused] = useState(false);
  const open = focused || value.length > 0;
  const progress = useSharedValue(open ? 1 : 0);

  useEffect(() => {
    progress.set(withTiming(open ? 1 : 0, reduceMotion ? { duration: 0 } : open ? OPEN : CLOSE));
  }, [open, progress, reduceMotion]);

  // Android keeps a field focused when its keyboard is put away (Back).
  useEffect(() => {
    const sub = Keyboard.addListener("keyboardDidHide", () => input.current?.blur());
    return () => sub.remove();
  }, []);

  const fieldStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: (1 - progress.get()) * Math.max(0, width - SEARCH_BAR) }],
  }));
  const titleStyle = useAnimatedStyle(() => ({
    opacity: 1 - progress.get(),
    transform: [{ translateX: -12 * progress.get() }],
  }));

  return (
    <View style={styles.row}>
      <View style={styles.track} onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}>
        <Animated.View style={[styles.titleWrap, titleStyle]} pointerEvents={open ? "none" : "auto"}>
          {title ? (
            <Text accessibilityRole="header" style={styles.title} numberOfLines={1}>
              {title}
            </Text>
          ) : null}
        </Animated.View>
        <View style={styles.clip} pointerEvents="box-none">
          <Animated.View style={[styles.slider, fieldStyle]} pointerEvents={open ? "auto" : "none"}>
            <LiquidView fill style={styles.field} innerStyle={styles.fieldInner}>
              <Icon name="search" size={20} color={colors.muted} />
              <TextInput
                ref={input}
                value={value}
                onChangeText={onChange}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                placeholder={placeholder}
                placeholderTextColor={colors.muted}
                returnKeyType="search"
                autoCorrect={false}
                autoCapitalize="none"
                keyboardAppearance={scheme}
                cursorColor={colors.accent}
                selectionColor={colors.accent}
                style={styles.input}
              />
              {value ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  onPress={() => onChange("")}
                  hitSlop={10}
                  style={styles.clear}
                >
                  <Icon name="close" size={12} color={colors.inverse} />
                </Pressable>
              ) : null}
            </LiquidView>
          </Animated.View>
        </View>
        {open ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={placeholder}
            onPress={() => {
              setFocused(true);
              input.current?.focus();
            }}
            style={styles.opener}
          />
        )}
      </View>
      {accessory}
    </View>
  );
}

const useStyles = themedStyles((colors) => ({
  row: { flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: 16, marginBottom: 8 },
  track: { flex: 1, height: SEARCH_BAR, justifyContent: "center" },
  titleWrap: { position: "absolute", left: 0, right: SEARCH_BAR + 10, top: 0, bottom: 0, justifyContent: "center" },
  title: { color: colors.content, fontSize: 20, fontWeight: "700" },
  // Rounded like the pill, so the slid-away field shows as a circle at the right end.
  clip: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: SEARCH_BAR / 2,
    overflow: "hidden",
  },
  slider: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0 },
  field: { flex: 1 },
  fieldInner: { height: SEARCH_BAR, gap: 10, paddingHorizontal: 15, justifyContent: "flex-start" },
  input: { flex: 1, height: SEARCH_BAR, color: colors.content, fontSize: 17 },
  clear: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.muted,
  },
  opener: { position: "absolute", top: 0, right: 0, bottom: 0, width: SEARCH_BAR },
}));
