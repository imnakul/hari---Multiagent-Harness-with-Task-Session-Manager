import { useEffect, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { Collapsible } from "@/ui/Collapsible";
import { Icon } from "@/ui/Icon";
import { themedStyles, useColors, withAlpha } from "@/ui/theme";

/**
 * Fork (Hari, L-510): the chosen provider's other models, under the effort
 * slider: a card whose header row says how many there are and opens the
 * list in place (folded by default), where a tap changes the model without
 * leaving the provider. Switch, above, is for another provider.
 */
export function ProviderModels({
  provider,
  count,
  open,
  onToggle,
  children,
}: {
  provider: string;
  count: number;
  open: boolean;
  onToggle: () => void;
  /** The model rows. */
  children: ReactNode;
}) {
  const styles = useStyles();
  const colors = useColors();
  const reduceMotion = useReducedMotion();
  const turn = useSharedValue(open ? 1 : 0);
  useEffect(() => {
    turn.set(
      withTiming(open ? 1 : 0, { duration: reduceMotion ? 0 : 240, easing: Easing.out(Easing.cubic) }),
    );
  }, [open, turn, reduceMotion]);
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get() * 180}deg` }] }));
  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${provider} models, ${count}`}
        accessibilityHint={open ? "Hides the list" : "Shows the list to change the model"}
        onPress={onToggle}
        style={({ pressed }) => [styles.head, pressed && styles.pressed]}
      >
        <Icon name="sparkle" size={18} color={colors.content} />
        <View style={styles.text}>
          <Text style={styles.label} numberOfLines={1}>
            Change model
          </Text>
          <Text style={styles.hint} numberOfLines={1}>
            {count === 1 ? `1 model from ${provider}` : `${count} models from ${provider}`}
          </Text>
        </View>
        <Animated.View style={chevron}>
          <Icon name="chevronDown" size={16} color={colors.muted} />
        </Animated.View>
      </Pressable>
      <Collapsible open={open}>
        <View style={styles.divider} />
        {count === 0 ? <Text style={styles.empty}>No other models from {provider} yet.</Text> : children}
      </Collapsible>
    </View>
  );
}

// As ModelPicker's cards and rows.
const useStyles = themedStyles((colors) => ({
  card: {
    paddingHorizontal: 12,
    borderRadius: 18,
    borderCurve: "continuous",
    backgroundColor: withAlpha(colors.content, 0.07),
    overflow: "hidden",
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 4,
    paddingVertical: 10,
  },
  pressed: { opacity: 0.5 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  label: { color: colors.content, fontSize: 16 },
  hint: { color: colors.muted, fontSize: 13 },
  divider: { height: StyleSheet.hairlineWidth, marginHorizontal: 4, backgroundColor: colors.stroke },
  empty: { color: colors.muted, fontSize: 15, paddingHorizontal: 4, paddingVertical: 14 },
}));
