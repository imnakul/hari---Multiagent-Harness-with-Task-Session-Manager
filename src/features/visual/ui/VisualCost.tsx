import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { SegmentedSwitch, type SegmentedOption } from "../../../shared/ui/SegmentedSwitch";
import { formatCurrency } from "../../sessions/model/tokenCosting";
import {
  readVisualCost,
  VISUAL_COST_EVENT,
  VISUAL_COST_KEY,
  visualCostSummary,
} from "../model/visualCost";

type Period = "7" | "30" | "90" | "all";

const PERIODS: readonly SegmentedOption<Period>[] = [
  { id: "7", label: "7 days" },
  { id: "30", label: "30 days" },
  { id: "90", label: "90 days" },
  { id: "all", label: "All" },
];

function subscribe(onChange: () => void): () => void {
  const onStorage = (event: StorageEvent): void => {
    if (event.key === VISUAL_COST_KEY || event.key === null) onChange();
  };
  window.addEventListener(VISUAL_COST_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(VISUAL_COST_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

function snapshot(): string {
  try {
    return localStorage.getItem(VISUAL_COST_KEY) ?? "";
  } catch {
    return "";
  }
}

function percent(share: number | null): string {
  if (share === null) return "–";
  if (share > 0 && share < 0.001) return "<0.1%";
  return `${(share * 100).toFixed(share < 0.1 ? 1 : 0)}%`;
}

function Figure({ value, label }: { value: string; label: string }): ReactNode {
  return (
    <div className="flex min-w-0 flex-col-reverse justify-end">
      <dt className="mt-0.5 text-[11px] leading-4 text-content/45">{label}</dt>
      <dd className="text-[15px] font-medium tabular-nums text-content">{value}</dd>
    </div>
  );
}

/** Fork (L-576): what visuals added over time, estimated (Settings > Chat). */
export function VisualCost(): ReactNode {
  const [period, setPeriod] = useState<Period>("30");
  const stored = useSyncExternalStore(subscribe, snapshot, snapshot);
  const total = useMemo(
    () => visualCostSummary(stored ? readVisualCost() : {}, period === "all" ? null : Number(period)),
    [stored, period],
  );
  return (
    <div className="flex w-full flex-col gap-3">
      <div className="flex justify-end">
        <SegmentedSwitch
          ariaLabel="Visuals cost period"
          options={PERIODS}
          value={period}
          onChange={setPeriod}
        />
      </div>
      {total.replies === 0 ? (
        <p className="text-right text-[12px] text-content/45">
          Nothing yet. Figures appear after the first reply with visuals on or automatic.
        </p>
      ) : (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3">
          <Figure value={`≈ ${formatCurrency(total.usd)}`} label="Added cost at API prices" />
          <Figure
            value={percent(total.costShare)}
            label={total.costShare === null ? "Share of cost (not reported)" : "Share of these chats' cost"}
          />
          <Figure
            value={total.visuals.toLocaleString()}
            label={`Visuals in ${total.replies.toLocaleString()} ${total.replies === 1 ? "reply" : "replies"}`}
          />
          <Figure
            value={percent(total.writtenShare)}
            label={`Of the reply text (${total.visualTokens.toLocaleString()} tokens)`}
          />
        </dl>
      )}
    </div>
  );
}
