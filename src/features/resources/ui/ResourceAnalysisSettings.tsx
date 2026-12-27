import type { ReactNode } from "react";
import {
  hasProbedHarnessAvailability,
  isHarnessAvailable,
} from "../../../integrations/harness/core/availabilityState";
import { canResearchOnly } from "../../../integrations/harness/core/researchOnly";
import { SearchableSelect } from "../../../shared/ui/SearchableSelect";
import { Toggle } from "../../../shared/ui/Toggle";
import { Plus, X } from "../../../shared/ui/icons";
import {
  isHarnessId,
  modelsFor,
  showProviderInModelPicker,
} from "../../sessions/model/models";
import { HARNESSES, HARNESS_TITLE } from "../../sessions/model/session";
import { Group, Row, Segmented } from "../../settings/ui/SettingsView";
import { RESOURCE_TYPES, TYPE_META } from "../model/resourceModel";
import {
  cleanPushTimes,
  MAX_PUSH_TIMES,
  updateAnalysisSettings,
  useResourceSettings,
  type AnalysisWhen,
} from "../model/resourceSettings";

const INPUT =
  "h-7 rounded-md border border-content/10 bg-content/5 px-2 text-[12px] text-content outline-none placeholder:text-content/35 focus:border-content/25";
const ICON_BUTTON =
  "grid size-6 place-items-center rounded-md text-content/45 outline-none transition-[background-color,transform] duration-150 hover:bg-content/10 hover:text-content focus-visible:ring-1 focus-visible:ring-accent active:scale-96";

const WHEN_OPTIONS: { value: AnalysisWhen; label: string }[] = [
  { value: "manual", label: "Only when I ask" },
  { value: "schedule", label: "At set times" },
  { value: "idle", label: "When chats are quiet" },
];

/**
 * Settings → Resources → AI analysis (L-534): which provider and model write
 * the analysis, when automatic runs happen and which item types they take.
 */
export function ResourceAnalysisSettings(): ReactNode {
  const { analysis } = useResourceSettings();
  const harness = isHarnessId(analysis.harness) ? analysis.harness : "claude";
  const probed = hasProbedHarnessAvailability();
  const providers = HARNESSES.filter(
    (id) =>
      id === harness ||
      (canResearchOnly(id) &&
        showProviderInModelPicker(id, isHarnessAvailable(id), probed)),
  ).map((id) => ({ value: id, label: HARNESS_TITLE[id] }));
  const models = [
    { value: "", label: "Provider default" },
    ...modelsFor(harness).map((model) => ({
      value: model.id,
      label: model.name,
    })),
  ];
  const types = RESOURCE_TYPES.map((type) => ({
    value: type,
    label: TYPE_META[type].label,
  }));

  const setTime = (index: number, value: string): void => {
    const next = [...analysis.times];
    next[index] = value;
    updateAnalysisSettings({ times: cleanPushTimes(next) });
  };

  return (
    <Group
      id="resources-analysis"
      title="AI analysis"
      description="A background chat reads one item at a time and saves what it is, why you saved it, when it helps, and price or components where they apply. The write-up is stored in the item and is searchable."
    >
      <Row
        id="resources-analysis-provider"
        label="Provider"
        description={
          canResearchOnly(harness)
            ? "Runs as a hidden chat that can only search the web, open pages and read the item's own files. It can't run commands or change anything."
            : `${HARNESS_TITLE[harness]} can't be limited to reading and searching, so analysis is off. Choose Claude, Codex or OpenCode.`
        }
      >
        <SearchableSelect
          label="Analysis provider"
          value={harness}
          options={providers}
          searchable={false}
          variant="pill"
          align="end"
          onChange={(value) => updateAnalysisSettings({ harness: value, model: "" })}
        />
        <SearchableSelect
          label="Analysis model"
          value={analysis.model}
          options={models}
          searchable={models.length > 8}
          variant="pill"
          align="end"
          onChange={(model) => updateAnalysisSettings({ model })}
        />
      </Row>
      <Row
        id="resources-analysis-when"
        label="Run by itself"
        description="You can always analyse items from the Resources page. Automatic runs take items that have no analysis yet."
      >
        <Segmented
          label="When the analysis runs"
          value={analysis.when}
          options={WHEN_OPTIONS}
          onChange={(when) => updateAnalysisSettings({ when })}
        />
      </Row>
      {analysis.when === "schedule" ? (
        <Row
          id="resources-analysis-times"
          label="Times"
          description={`Up to ${MAX_PUSH_TIMES} a day, while Hari is open.`}
        >
          {analysis.times.map((time, index) => (
            <span key={`${time}-${index}`} className="flex items-center gap-0.5">
              <input
                type="time"
                aria-label={`Analysis time ${index + 1}`}
                value={time}
                onChange={(event) => setTime(index, event.target.value)}
                className={`${INPUT} w-[92px] tabular-nums`}
              />
              <button
                type="button"
                aria-label={`Remove ${time}`}
                className={ICON_BUTTON}
                onClick={() =>
                  updateAnalysisSettings({
                    times: analysis.times.filter((_, i) => i !== index),
                  })
                }
              >
                <X aria-hidden className="size-3" />
              </button>
            </span>
          ))}
          {analysis.times.length < MAX_PUSH_TIMES ? (
            <button
              type="button"
              aria-label="Add a time"
              className={ICON_BUTTON}
              onClick={() =>
                updateAnalysisSettings({
                  times: cleanPushTimes([...analysis.times, "13:00"]),
                })
              }
            >
              <Plus aria-hidden className="size-3.5" />
            </button>
          ) : null}
        </Row>
      ) : null}
      {analysis.when === "idle" ? (
        <Row
          id="resources-analysis-idle"
          label="Quiet for"
          description="Starts after no chat has worked for this many minutes, and pauses the queue's start while you chat."
        >
          <input
            type="number"
            min={1}
            max={240}
            aria-label="Minutes with no chat working"
            value={analysis.idleMinutes}
            onChange={(event) => {
              const value = Number(event.target.value);
              if (Number.isFinite(value) && value >= 1)
                updateAnalysisSettings({
                  idleMinutes: Math.min(240, Math.round(value)),
                });
            }}
            className={`${INPUT} w-16 tabular-nums`}
          />
          <span className="text-[12px] text-content/55">min</span>
        </Row>
      ) : null}
      <Row
        id="resources-analysis-types"
        label="Item types"
        description="Which types automatic runs take."
      >
        <SearchableSelect
          label="Item types to analyse"
          value=""
          options={[{ value: "", label: "Every type" }, ...types]}
          searchable={false}
          variant="pill"
          align="end"
          onChange={(value) => {
            if (value === "") updateAnalysisSettings({ types: [] });
          }}
          multiple={{
            values: analysis.types,
            onToggle: (type) =>
              updateAnalysisSettings({
                types: analysis.types.includes(type)
                  ? analysis.types.filter((t) => t !== type)
                  : [...analysis.types, type],
              }),
            summary: (count) => `${count} types`,
          }}
        />
      </Row>
      <Row
        id="resources-analysis-new"
        label="Analyse new items"
        description="Queues each item soon after you save it."
      >
        <Toggle
          label="Analyse new items"
          on={analysis.autoNew}
          onChange={(autoNew) => updateAnalysisSettings({ autoNew })}
        />
      </Row>
    </Group>
  );
}
