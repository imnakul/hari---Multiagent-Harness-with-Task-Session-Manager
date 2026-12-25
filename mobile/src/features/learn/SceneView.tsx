import { memo, useEffect, useMemo, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Path, Rect, Text as SvgText } from "react-native-svg";

import { useColors, type Palette } from "@/ui/theme";

import type { Mover, Scene, Shape, Tone } from "./shared/cards/scene";

type Paint = (tone: Tone | undefined) => string;

/** `share` of the ink over the page as a solid colour, so one shape on top of another hides it. */
function solid(ink: string, page: string, share: number): string {
  const at = (hex: string, start: number) => Number.parseInt(hex.slice(start, start + 2), 16);
  const channel = (start: number) =>
    Math.round(at(ink, start) * share + at(page, start) * (1 - share))
      .toString(16)
      .padStart(2, "0");
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

function painter(colors: Palette): Paint {
  const mix = (share: number) => solid(colors.content, colors.background, share);
  const paints: Record<string, string> = {
    content: colors.content,
    muted: mix(0.62),
    faint: mix(0.38),
    stroke: mix(0.2),
    soft: mix(0.05),
    raised: mix(0.15),
    accent: colors.accent,
    onAccent: colors.onAccent,
    good: colors.additions,
    bad: colors.deletions,
  };
  return (tone) => (tone ? (paints[tone] ?? tone) : "none");
}

function drawShape(shape: Shape, key: number, paint: Paint): ReactNode {
  switch (shape.kind) {
    case "rect":
      return (
        <Rect
          key={key}
          x={shape.x}
          y={shape.y}
          width={Math.max(0, shape.w)}
          height={Math.max(0, shape.h)}
          rx={shape.r}
          fill={paint(shape.fill)}
          stroke={paint(shape.line)}
          strokeDasharray={shape.dash ? "4 4" : undefined}
          opacity={shape.opacity}
        />
      );
    case "circle":
      return (
        <Circle
          key={key}
          cx={shape.x}
          cy={shape.y}
          r={shape.r}
          fill={paint(shape.fill)}
          stroke={paint(shape.line)}
          strokeDasharray={shape.dash ? "4 4" : undefined}
          opacity={shape.opacity}
        />
      );
    case "path":
      return (
        <Path
          key={key}
          d={shape.d}
          fill="none"
          stroke={paint(shape.line)}
          strokeWidth={shape.width ?? 1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={shape.dash ? "4 4" : undefined}
        />
      );
    case "text":
      return (
        <SvgText
          key={key}
          x={shape.x}
          y={shape.y}
          fontSize={shape.size}
          fontWeight={shape.bold ? "600" : "400"}
          textAnchor={shape.anchor}
          fill={paint(shape.tone)}
        >
          {shape.text}
        </SvgText>
      );
  }
}

/** Shapes that move together: their own layer, moved on the UI thread. */
function MoverLayer({
  mover,
  moving,
  scale,
  viewBox,
  paint,
}: {
  mover: Mover;
  moving: boolean;
  /** Screen points per drawing unit. */
  scale: number;
  viewBox: string;
  paint: Paint;
}) {
  const at = useSharedValue(0);
  const { frames, still, ms } = mover;
  useEffect(() => {
    if (!moving) return;
    at.set(0);
    at.set(withRepeat(withTiming(frames.length - 1, { duration: ms, easing: Easing.linear }), -1));
    return () => cancelAnimation(at);
  }, [at, frames, moving, ms]);
  const style = useAnimatedStyle(() => {
    const index = Math.min(frames.length - 1, Math.floor(at.get()));
    const from = moving ? frames[index] : still;
    const to = moving ? frames[Math.min(frames.length - 1, index + 1)] : still;
    const part = at.get() - index;
    const between = (key: 0 | 1 | 2 | 3) => (moving ? from[key] + (to[key] - from[key]) * part : from[key]);
    return {
      opacity: between(3),
      transform: [{ translateX: between(0) * scale }, { translateY: between(1) * scale }, { scale: between(2) }],
    };
  }, [frames, moving, scale, still]);
  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        { transformOrigin: [mover.origin[0] * scale, mover.origin[1] * scale, 0] },
        style,
      ]}
    >
      <Svg width="100%" height="100%" viewBox={viewBox}>
        {mover.shapes.map((shape, index) => drawShape(shape, index, paint))}
      </Svg>
    </Animated.View>
  );
}

/** Fork (Hari, L-570): draws a scene. Decorative: whoever shows it also says it in words. */
export const SceneView = memo(function SceneView({
  scene,
  moving,
  width,
}: {
  scene: Scene;
  moving: boolean;
  /** How wide to draw it. */
  width: number;
}) {
  const colors = useColors();
  const paint = useMemo(() => painter(colors), [colors]);
  const viewBox = `0 0 ${scene.width} ${scene.height}`;
  const scale = width / scene.width;
  if (width <= 0) return null;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={{ width, height: scene.height * scale, overflow: "hidden", alignSelf: "center" }}
    >
      <Svg width="100%" height="100%" viewBox={viewBox}>
        {scene.shapes.map((shape, index) => drawShape(shape, index, paint))}
      </Svg>
      {scene.movers.map((mover, index) => (
        <MoverLayer key={index} mover={mover} moving={moving} scale={scale} viewBox={viewBox} paint={paint} />
      ))}
    </View>
  );
});
