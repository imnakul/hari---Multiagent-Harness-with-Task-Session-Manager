import type { ReactNode } from "react";
import { Loader, Sparkles, X } from "../../../shared/ui/icons";
import {
  analysisProgressLabel,
  enqueueAnalysis,
  stopAnalysis,
  useAnalysisQueue,
} from "../model/resourceAnalysis";
import { isAnalysable, type Resource } from "../model/resourceModel";

const TOOL =
  "flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-content/10 bg-content/5 px-2.5 text-[12px] text-content/75 outline-none transition-[background-color,transform] duration-150 hover:bg-content/10 hover:text-content focus-visible:ring-1 focus-visible:ring-accent active:scale-96 disabled:opacity-40";

/**
 * The toolbar's AI analysis control (L-534): "Analyse" opens select mode;
 * while a batch runs it shows "Analysing 3 of 29" with Stop. The batch keeps
 * going after leaving the page.
 */
export function AnalyseButton({
  selecting,
  onSelect,
}: {
  selecting: boolean;
  onSelect: () => void;
}): ReactNode {
  const queue = useAnalysisQueue();
  if (queue.total) {
    return (
      <span className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-content/10 bg-content/5 pl-2.5 pr-1 text-[12px] text-content/75">
        <Loader aria-hidden className="size-3.5 text-accent motion-safe:animate-spin" />
        <span role="status" aria-live="polite" className="tabular-nums">
          {analysisProgressLabel(queue)}
        </span>
        <button
          type="button"
          aria-label="Stop analysing"
          title="Stop"
          onClick={stopAnalysis}
          className="grid size-6 place-items-center rounded-md text-content/50 outline-none transition-[background-color,transform] duration-150 hover:bg-content/10 hover:text-content focus-visible:ring-1 focus-visible:ring-accent active:scale-96"
        >
          <X aria-hidden className="size-3.5" />
        </button>
      </span>
    );
  }
  return (
    <button
      type="button"
      aria-pressed={selecting}
      onClick={onSelect}
      title="Pick items for AI analysis"
      className={`${TOOL} ${selecting ? "border-accent/40 bg-accent/10 text-content" : ""}`}
    >
      <Sparkles aria-hidden className="size-3.5" strokeWidth={1.7} />
      <span className="hidden md:inline">Analyse</span>
    </button>
  );
}

/** Ids in `resources` that can be analysed and have no finished analysis. */
export function analysableIds(resources: readonly Resource[]): string[] {
  return resources.filter(isAnalysable).map((resource) => resource.id);
}

/**
 * The strip under the toolbar in select mode: how many are ticked, quick
 * picks, and Analyse. Linked items (glossary, bookmarks) can't be ticked.
 */
export function AnalyseSelectionBar({
  resources,
  selected,
  onChange,
  onDone,
}: {
  resources: readonly Resource[];
  selected: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
  onDone: () => void;
}): ReactNode {
  const missing = analysableIds(resources);
  const all = resources
    .filter((resource) => !resource.linked && resource.dir !== null)
    .map((resource) => resource.id);
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-stroke bg-accent/5 px-3 py-1.5 text-[12px]">
      <span className="tabular-nums text-content/75" role="status" aria-live="polite">
        {selected.size} selected
      </span>
      <button
        type="button"
        onClick={() => onChange(new Set(missing))}
        className="text-content/55 underline-offset-2 hover:text-content hover:underline"
      >
        Not analysed in view ({missing.length})
      </button>
      <button
        type="button"
        onClick={() => onChange(new Set(all))}
        className="text-content/55 underline-offset-2 hover:text-content hover:underline"
      >
        All in view ({all.length})
      </button>
      {/* Always shown (L-541), so the bar never shifts as the count changes. */}
      <button
        type="button"
        disabled={!selected.size}
        onClick={() => onChange(new Set())}
        className="text-content/55 underline-offset-2 hover:text-content hover:underline disabled:pointer-events-none disabled:opacity-40"
      >
        Deselect all
      </button>
      <span className="ml-auto flex items-center gap-2">
        <button type="button" onClick={onDone} className={TOOL}>
          Cancel
        </button>
        <button
          type="button"
          disabled={!selected.size}
          onClick={() => {
            enqueueAnalysis([...selected]);
            onDone();
          }}
          className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 text-[12px] font-medium text-white outline-none transition-[transform,opacity] duration-150 hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent/50 active:scale-96 disabled:opacity-40"
        >
          <Sparkles aria-hidden className="size-3.5" strokeWidth={1.8} />
          <span className="tabular-nums">Analyse {selected.size || ""}</span>
        </button>
      </span>
    </div>
  );
}
