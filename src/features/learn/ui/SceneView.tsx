import { memo, useEffect, useRef, type ReactNode } from "react";
import type { Mover, Pose, Scene, Shape, Tone } from "../model/cards/scene";

/** Solid mixes, so one shape on top of another hides it. */
const solid = (percent: number): string =>
  `color-mix(in srgb, var(--color-content) ${percent}%, var(--color-background-base))`;

const PAINT: Record<string, string> = {
  content: "var(--color-content)",
  muted: solid(62),
  faint: solid(38),
  stroke: solid(20),
  soft: solid(5),
  raised: solid(15),
  accent: "var(--color-accent)",
  onAccent: "#ffffff",
  good: "var(--color-diff-add)",
  bad: "var(--color-diff-del)",
};
const paint = (tone: Tone | undefined): string => (tone ? (PAINT[tone] ?? tone) : "none");

function drawShape(shape: Shape, key: number): ReactNode {
  switch (shape.kind) {
    case "rect":
      return (
        <rect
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
        <circle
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
        <path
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
        <text
          key={key}
          x={shape.x}
          y={shape.y}
          fontSize={shape.size}
          fontWeight={shape.bold ? 600 : 400}
          textAnchor={shape.anchor}
          fill={paint(shape.tone)}
          className="tabular-nums"
        >
          {shape.text}
        </text>
      );
  }
}

const styleOf = ([x, y, scale, opacity]: Pose): { transform: string; opacity: number } => ({
  transform: `translate(${x}px, ${y}px) scale(${scale})`,
  opacity,
});

function MoverView({ mover, moving }: { mover: Mover; moving: boolean }): ReactNode {
  const ref = useRef<SVGGElement>(null);
  useEffect(() => {
    if (!moving) return;
    const animation = ref.current?.animate?.(mover.frames.map(styleOf), {
      duration: mover.ms,
      iterations: Number.POSITIVE_INFINITY,
    });
    return () => animation?.cancel();
  }, [mover, moving]);
  return (
    <g ref={ref} style={{ ...styleOf(mover.still), transformOrigin: `${mover.origin[0]}px ${mover.origin[1]}px` }}>
      {mover.shapes.map(drawShape)}
    </g>
  );
}

/** Draws a scene (fork, L-570). Decorative: whoever shows it also says it in words. */
export const SceneView = memo(function SceneView({
  scene,
  moving,
  maxWidth,
}: {
  scene: Scene;
  moving: boolean;
  /** How wide it may grow, in pixels. */
  maxWidth: number;
}): ReactNode {
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${scene.width} ${scene.height}`}
      className="mx-auto block h-auto w-full select-none"
      style={{ maxWidth }}
    >
      {scene.shapes.map(drawShape)}
      {scene.movers.map((mover, index) => (
        <MoverView key={index} mover={mover} moving={moving} />
      ))}
    </svg>
  );
});
