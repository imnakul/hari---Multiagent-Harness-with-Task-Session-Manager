import type { ReactNode } from "react";
import { Loader, Sparkles } from "../../../shared/ui/icons";
import { HARNESS_TITLE } from "../../sessions/model/session";
import { isHarnessId } from "../../sessions/model/models";
import {
  dropFromAnalysis,
  enqueueAnalysis,
  stopAnalysis,
  useAnalysisQueue,
} from "../model/resourceAnalysis";
import type { Resource, ResourceAnalysis } from "../model/resourceModel";
import { useResources } from "../model/resourceStore";
import { useAnalysisMark } from "./ResourceAnalysisMark";

/** The button in the corner of an item's section. */
export const SECTION_BUTTON =
  "flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-content/15 px-2.5 text-[12px] text-content/80 outline-none transition-[background-color,transform] duration-150 hover:bg-content/10 hover:text-content focus-visible:ring-1 focus-visible:ring-accent active:scale-96 disabled:opacity-40";

const DATE = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

function byLine(analysis: ResourceAnalysis): string {
  const provider = analysis.provider
    ? isHarnessId(analysis.provider)
      ? HARNESS_TITLE[analysis.provider]
      : analysis.provider
    : "";
  return [provider, analysis.model, DATE.format(analysis.at)]
    .filter(Boolean)
    .join(" · ");
}

function Line({ label, text }: { label: string; text?: string }): ReactNode {
  if (!text) return null;
  return (
    <p className="text-[12px] leading-relaxed text-content/70">
      <span className="text-content/45">{label} </span>
      {text}
    </p>
  );
}

/**
 * The item's AI analysis (L-534): what it is, why it was saved, when it is
 * useful, plus price or components where they apply. Reads the live item, so
 * a run that finishes while the detail is open shows up at once.
 */
export function ResourceAnalysisSection({
  resource,
}: {
  resource: Resource;
}): ReactNode {
  const store = useResources(false);
  const live = store.own.find((item) => item.id === resource.id) ?? resource;
  const state = useAnalysisMark(live);
  const queue = useAnalysisQueue();
  const analysis = live.analysis;
  const done = analysis?.status === "done" ? analysis : null;

  const action =
    state === "running" ? (
      <button type="button" onClick={stopAnalysis} className={SECTION_BUTTON}>
        Stop
      </button>
    ) : state === "queued" ? (
      <button
        type="button"
        onClick={() => dropFromAnalysis(live.id)}
        className={SECTION_BUTTON}
      >
        Remove from queue
      </button>
    ) : (
      <button
        type="button"
        onClick={() => enqueueAnalysis([live.id])}
        className={SECTION_BUTTON}
      >
        <Sparkles aria-hidden className="size-3.5" strokeWidth={1.7} />
        {state === "done" ? "Analyse again" : state === "failed" ? "Try again" : "Analyse"}
      </button>
    );

  return (
    <section
      aria-label="AI analysis"
      className="flex flex-col gap-2 rounded-lg border border-content/10 bg-content/5 px-3 py-2.5"
    >
      <div className="flex items-center gap-2">
        <span className="flex min-w-0 flex-1 items-center gap-1.5 text-[12px] text-content/55">
          {state === "running" ? (
            <Loader aria-hidden className="size-3.5 text-accent motion-safe:animate-spin" />
          ) : (
            <Sparkles aria-hidden className="size-3.5" strokeWidth={1.7} />
          )}
          <span className="truncate" role="status" aria-live="polite">
            {state === "running"
              ? queue.total > 1
                ? `Analysing now (${queue.finished + 1} of ${queue.total})`
                : "Analysing now…"
              : state === "queued"
                ? "Waiting in the queue"
                : done
                  ? `AI analysis · ${byLine(done)}`
                  : state === "failed"
                    ? "Analysis failed"
                    : "Not analysed yet"}
          </span>
        </span>
        {action}
      </div>
      {done ? (
        <div className="flex flex-col gap-1.5">
          {done.summary ? (
            <p className="text-[13px] leading-relaxed text-content/85 [text-wrap:pretty]">
              {done.summary}
            </p>
          ) : null}
          {done.highlights?.length ? (
            <ul role="list" className="flex list-disc flex-col gap-0.5 pl-4 text-[12px] leading-relaxed text-content/70">
              {done.highlights.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : null}
          <Line label="Why it was saved:" text={done.whySaved} />
          <Line label="When it helps:" text={done.whenUseful} />
          <Line label="Price:" text={done.product?.price} />
          <Line label="Free tier:" text={done.product?.freeTier} />
          {done.product?.features?.length ? (
            <Line label="Features:" text={done.product.features.join(", ")} />
          ) : null}
          {done.components?.length ? (
            <div className="flex flex-wrap gap-1">
              {done.components.map((name) => (
                <span
                  key={name}
                  className="rounded-md bg-content/5 px-1.5 py-0.5 text-[11px] text-content/60"
                >
                  {name}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      ) : analysis?.status === "failed" && analysis.error ? (
        <p className="text-[12px] text-amber-400/80">{analysis.error}</p>
      ) : null}
    </section>
  );
}
