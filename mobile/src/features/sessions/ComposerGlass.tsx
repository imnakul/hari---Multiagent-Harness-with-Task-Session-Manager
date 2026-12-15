import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { KeyboardEvents } from "react-native-keyboard-controller";
import { useSafeAreaFrame } from "react-native-safe-area-context";

import { useBackdrop } from "@/features/wallpaper/Backdrop";
import { LiquidView } from "@/ui/LiquidView";
import { SheetGlass } from "@/ui/SheetGlass";
import { themedStyles, useLook } from "@/ui/theme";

/**
 * Fork (Hari, L-519): the composer's background. On Android with a wallpaper
 * and glass on, the Schedule sheet's glass (`SheetGlass`): the softened
 * wallpaper lined up with the screen under the card colour. That needs the
 * composer's distance from the screen's right and bottom edges, measured on
 * layout and after the keyboard shows or hides; until then, and everywhere
 * else (iOS, no wallpaper, glass off), the `LiquidView` card as before.
 */
export function ComposerGlass({ radius }: { radius: number }) {
  const styles = useStyles();
  const backdrop = useBackdrop(false);
  const glass = useLook().glass !== null;
  const frame = useSafeAreaFrame();
  const box = useRef<View>(null);
  const [edge, setEdge] = useState<{ right: number; bottom: number } | null>(null);
  const wanted = Platform.OS === "android" && glass && !!backdrop;

  const measure = useCallback(() => {
    if (!wanted) return;
    box.current?.measureInWindow((x, y, width, height) => {
      if (!width || !height) return;
      const right = Math.round(frame.width - x - width);
      const bottom = Math.round(frame.height - y - height);
      setEdge((current) =>
        current && current.right === right && current.bottom === bottom ? current : { right, bottom },
      );
    });
  }, [wanted, frame.width, frame.height]);

  useEffect(() => {
    if (!wanted) return;
    const shown = KeyboardEvents.addListener("keyboardDidShow", () => measure());
    const hidden = KeyboardEvents.addListener("keyboardDidHide", () => measure());
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [wanted, measure]);

  return (
    <>
      <View
        ref={box}
        collapsable={false}
        pointerEvents="none"
        onLayout={measure}
        style={StyleSheet.absoluteFill}
      />
      {wanted && edge ? (
        <View pointerEvents="none" style={[styles.glass, { borderRadius: radius }]}>
          <SheetGlass right={edge.right} bottom={edge.bottom} />
        </View>
      ) : (
        <LiquidView fill row={false} borderRadius={radius} style={StyleSheet.absoluteFill}>
          <View />
        </LiquidView>
      )}
    </>
  );
}

const useStyles = themedStyles((colors) => ({
  glass: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: "hidden",
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.stroke,
  },
}));
