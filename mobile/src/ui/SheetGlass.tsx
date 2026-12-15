import { BlurView } from "expo-blur";
import { Platform, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";

import { BackdropWindow, useBackdrop } from "@/features/wallpaper/Backdrop";

import { useColors, useLook, useScheme, withAlpha } from "./theme";

/**
 * Fork (Hari, L-498): the More menu's glass (L-476) as a background layer
 * for any sheet: on Android the softened wallpaper lined up with the screen
 * under the glass card colour (no live blur there, L-235); on iOS a real
 * blur; the solid sheet colour without a wallpaper or with glass off.
 * `right` and `bottom` are the sheet's distance from the screen's edges, so
 * the wallpaper sits where it does behind the app (0 for a bottom sheet).
 * Put it first inside a sheet with `overflow: "hidden"` and no background.
 *
 * Fork (Hari, L-508): `offset` is how far the sheet is moved down from where
 * it lies (as it slides or is dragged); the wallpaper moves back by as much,
 * so it stays put and the sheet passes over it like glass. `blur` softens
 * the wallpaper more than the app's own setting, for a small menu that would
 * otherwise read as a hole in the page.
 */
export function SheetGlass({
  right = 0,
  bottom = 0,
  offset,
  blur,
}: {
  right?: number;
  bottom?: number;
  offset?: SharedValue<number>;
  blur?: number;
}) {
  const colors = useColors();
  const scheme = useScheme();
  const backdrop = useBackdrop(false);
  const glass = useLook().glass !== null;
  const still = useAnimatedStyle(() => ({ transform: [{ translateY: offset ? -offset.get() : 0 }] }));
  if (Platform.OS === "android" && glass && backdrop) {
    return (
      <>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, still]}>
          <BackdropWindow layer={backdrop} right={right} bottom={bottom} blur={blur} />
        </Animated.View>
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.listCard }]}
        />
      </>
    );
  }
  if (Platform.OS === "ios") {
    return (
      <>
        <BlurView intensity={40} tint={scheme} style={StyleSheet.absoluteFill} />
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(colors.surface, 0.5) }]}
        />
      </>
    );
  }
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.sheet }]}
    />
  );
}
