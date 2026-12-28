import type { ReactNode } from "react";
import { Sparkles } from "../../../shared/ui/icons";
import {
  analysisStatusOf,
  useAnalysisQueue,
} from "../model/resourceAnalysis";
import type { Resource } from "../model/resourceModel";
import { ItemMark, type ItemMarkState } from "./ItemMark";

/** Where an item stands with AI analysis (L-534): live queue first, then item.json. */
export function useAnalysisMark(resource: Resource): ItemMarkState {
  const queue = useAnalysisQueue();
  if (resource.linked) return null;
  const live = analysisStatusOf(resource.id, queue);
  if (live) return live;
  return resource.analysis?.status ?? null;
}

const LABELS = {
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
  return <ItemMark state={useAnalysisMark(resource)} labels={LABELS} doneIcon={Sparkles} />;
}
