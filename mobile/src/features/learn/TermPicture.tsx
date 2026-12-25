import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { TileSlider } from "@/features/pc/ComputerParts";
import { Icon } from "@/ui/Icon";
import { themedStyles, useColors, withAlpha } from "@/ui/theme";

import { SceneView } from "./SceneView";
import {
  dragScene,
  dragState,
  picturePanels,
  pictureSteps,
  pictureText,
  type Drag,
  type Picture,
} from "./shared/cards/pictures";

const STEP_MS = 2_600;
/** About one redraw per frame of a drag. */
const DRAG_MS = 32;
const MAX_WIDTH = 480;
export const PANEL_GAP = 14;

/** A label with a tick or a cross, so right and wrong never rest on colour alone. */
export function SideLabel({ label, good }: { label: string; good?: boolean }) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View
      style={styles.side}
      accessible
      accessibilityLabel={good === undefined ? label : `${good ? "Right" : "Wrong"}: ${label}`}
    >
      {good === undefined ? null : (
        <View style={styles.mark}>
          <Icon name={good ? "check" : "close"} size={14} color={good ? colors.additions : colors.deletions} />
        </View>
      )}
      <Text style={styles.sideText}>{label}</Text>
    </View>
  );
}

/** Plays through the steps once while on screen. Picking one stops the playing. */
function useSteps(count: number, playing: boolean): { step: number; pick: (step: number) => void } {
  const [step, setStep] = useState(0);
  const picked = useRef(false);
  useEffect(() => {
    if (!playing || picked.current || step >= count - 1) return;
    const timer = setTimeout(() => setStep(step + 1), STEP_MS);
    return () => clearTimeout(timer);
  }, [count, playing, step]);
  return {
    step,
    pick: (next) => {
      picked.current = true;
      setStep(next);
    },
  };
}

/** The picture on a term's card: one drawing, two side by side, or steps to go through. */
export function TermPicture({ picture, moving, width }: { picture: Picture; moving: boolean; width: number }) {
  const styles = useStyles();
  const steps = useMemo(() => pictureSteps(picture), [picture]);
  const { step, pick } = useSteps(steps.length, moving);
  const panels = useMemo(() => picturePanels(picture, step), [picture, step]);
  const each = panels.length === 1 ? Math.min(MAX_WIDTH, width) : (width - PANEL_GAP) / 2;
  return (
    <View style={styles.picture}>
      <View accessible accessibilityRole="image" accessibilityLabel={pictureText(picture)} style={styles.panels}>
        {panels.map((panel, index) => (
          <View key={index} style={styles.panel}>
            <SceneView scene={panel.scene} moving={moving} width={each} />
            {panel.label ? <SideLabel label={panel.label} good={panel.good} /> : null}
          </View>
        ))}
      </View>
      {steps.length > 1 ? (
        <View style={styles.steps}>
          <Text style={styles.stepText} accessibilityLiveRegion="polite">
            {steps[step]}
          </Text>
          <View style={styles.dots}>
            {steps.map((text, index) => (
              <Pressable
                key={index}
                accessibilityRole="button"
                accessibilityLabel={`Step ${index + 1}: ${text}`}
                accessibilityState={{ selected: index === step }}
                onPress={() => pick(index)}
                style={styles.dotArea}
              >
                <View style={[styles.dot, index === step && styles.dotOn]} />
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** One big drawing with a slider: starts wrong, and says when it's right. */
export function DragPicture({
  picture,
  drag,
  moving,
  width,
}: {
  picture: Extract<Picture, { kind: "value" }>;
  drag: Drag;
  moving: boolean;
  width: number;
}) {
  const styles = useStyles();
  const [value, setValue] = useState(picture.values[0]);
  const scene = useMemo(() => dragScene(picture, value), [picture, value]);
  const state = dragState(drag, value);
  return (
    <View style={styles.picture}>
      <SceneView scene={scene} moving={moving} width={Math.min(MAX_WIDTH, width)} />
      <TileSlider
        icon="wrench"
        label={`Drag to fix: ${drag.label.toLowerCase()}`}
        value={value}
        min={drag.min}
        max={drag.max}
        everyMs={DRAG_MS}
        format={String}
        onChange={setValue}
      />
      <View accessibilityLiveRegion="polite" style={styles.result}>
        <SideLabel label={drag[state]} good={state === "done"} />
      </View>
    </View>
  );
}

const useStyles = themedStyles((colors) => ({
  picture: { gap: 12 },
  panels: { flexDirection: "row", gap: PANEL_GAP },
  panel: { flex: 1, gap: 8 },
  side: { flexDirection: "row", justifyContent: "center", gap: 5 },
  mark: { height: 18, justifyContent: "center" },
  sideText: { flexShrink: 1, color: colors.muted, fontSize: 13, lineHeight: 18 },
  steps: { alignItems: "center" },
  stepText: { minHeight: 40, color: colors.content, fontSize: 14, lineHeight: 20, textAlign: "center" },
  dots: { flexDirection: "row" },
  dotArea: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: withAlpha(colors.content, 0.25) },
  dotOn: { backgroundColor: colors.content, transform: [{ scale: 1.25 }] },
  result: { minHeight: 36 },
}));
