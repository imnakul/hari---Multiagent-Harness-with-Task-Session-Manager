import type { ReactNode } from "react";
import { AlertCircle, CircleDashed, Loader, type Sparkles } from "../../../shared/ui/icons";

export type ItemMarkState = "running" | "queued" | "done" | "failed" | null;

/**
 * Where an item stands with a background job (AI analysis L-534, fetching its
 * page L-580): spinner, waiting, done or failed. Nothing when it never ran.
 */
export function ItemMark({
  state,
  labels,
  doneIcon: DoneIcon,
}: {
  state: ItemMarkState;
  labels: Record<Exclude<ItemMarkState, null>, string>;
  doneIcon: typeof Sparkles;
}): ReactNode {
  if (!state) return null;
  const icon =
    state === "running" ? (
      <Loader aria-hidden className="size-3 motion-safe:animate-spin" strokeWidth={1.8} />
    ) : state === "queued" ? (
      <CircleDashed aria-hidden className="size-3" strokeWidth={1.8} />
    ) : state === "done" ? (
      <DoneIcon aria-hidden className="size-3" strokeWidth={1.7} />
    ) : (
      <AlertCircle aria-hidden className="size-3" strokeWidth={1.8} />
    );
  return (
    <span
      title={labels[state]}
      className={`flex shrink-0 items-center ${
        state === "failed"
          ? "text-amber-400/80"
          : state === "running"
            ? "text-accent"
            : "text-content/40"
      }`}
    >
      {icon}
      <span className="sr-only">{labels[state]}</span>
    </span>
  );
}
