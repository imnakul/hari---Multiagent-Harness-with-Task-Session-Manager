import {
  modelEffortSetting,
  type AgentModel,
  type ModelSetting,
} from "../../sessions/model/models";

/** The model's reasoning-effort select, if it has one (named or by label). */
export function quickEffortSetting(model: AgentModel): ModelSetting | undefined {
  return (
    modelEffortSetting(model) ??
    model.settings?.find(
      (setting) =>
        setting.kind === "select" &&
        /^(effort|reasoning effort|reasoning)$/i.test(setting.label),
    )
  );
}

/** The chosen effort's label for the toolbar pill (e.g. "High"), or none. */
export function quickEffortLabel(
  model: AgentModel,
  values: Record<string, string>,
): string | undefined {
  const effort = quickEffortSetting(model);
  if (!effort) return undefined;
  const value = values[effort.id] ?? effort.value;
  return effort.options.find((option) => option.value === value)?.label;
}
