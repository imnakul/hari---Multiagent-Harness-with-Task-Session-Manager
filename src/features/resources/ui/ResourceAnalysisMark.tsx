import type { ReactNode } from "react";
import {
  AlertCircle,
  CircleDashed,
  Loader,
  Sparkles,
} from "../../../shared/ui/icons";
import {
  analysisStatusOf,
  useAnalysisQueue,
} from "../model/resourceAnalysis";
import type { Resource } from "../model/resourceModel";

export type AnalysisMarkState = "running" | "queued" | "done" | "failed" | null;

/** Where an item stands with AI analysis (L-534): live queue first, then item.json. */
export function useAnalysisMark(resource: Resource): AnalysisMarkState {
  const queue = useAnalysisQueue();
  if (resource.linked) return null;
  const live = analysisStatusOf(resource.id, queue);
  if (live) return live;
  return resource.analysis?.status ?? null;
}

const LABEL: Record<Exclude<AnalysisMarkState, null>, string> = {
  running: "Analysing now",
  queued: "Waiting to be analysed",
  done: "AI analysed",
  failed: "Analysis failed",
};

/** A small mark on a card: spinner, waiting, analysed or failed. */
export function ResourceAnalysisMark({
  resource,
}: {
  resource: Resource;
}): ReactNode {
  const state = useAnalysisMark(resource);
  if (!state) return null;
  const icon =
    state === "running" ? (
      <Loader aria-hidden className="size-3 motion-safe:animate-spin" strokeWidth={1.8} />
    ) : state === "queued" ? (
      <CircleDashed aria-hidden className="size-3" strokeWidth={1.8} />
    ) : state === "done" ? (
      <Sparkles aria-hidden className="size-3" strokeWidth={1.7} />
    ) : (
      <AlertCircle aria-hidden className="size-3" strokeWidth={1.8} />
    );
  return (
    <span
      title={LABEL[state]}
      className={`flex shrink-0 items-center ${
        state === "failed"
          ? "text-amber-400/80"
          : state === "running"
            ? "text-accent"
            : "text-content/40"
      }`}
    >
      {icon}
      <span className="sr-only">{LABEL[state]}</span>
    </span>
  );
}
