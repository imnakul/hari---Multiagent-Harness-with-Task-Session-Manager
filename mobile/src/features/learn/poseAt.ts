import type { Pose } from "./shared/cards/scene";

/**
 * Fork (Hari, L-571): where a moving part is at `at` on its loop. Runs on the
 * UI thread, where one error closes the whole app, so a time outside the loop
 * or a missing frame shows the resting pose instead.
 */
export function poseAt(frames: readonly Pose[], still: Pose, at: number): Pose {
  "worklet";
  const last = frames.length - 1;
  if (last < 1 || !Number.isFinite(at)) return still;
  const place = Math.max(0, Math.min(last, at));
  const index = Math.floor(place);
  const from = frames[index];
  const to = frames[Math.min(last, index + 1)];
  if (!from || !to) return still;
  const part = place - index;
  return [
    from[0] + (to[0] - from[0]) * part,
    from[1] + (to[1] - from[1]) * part,
    from[2] + (to[2] - from[2]) * part,
    from[3] + (to[3] - from[3]) * part,
  ];
}
