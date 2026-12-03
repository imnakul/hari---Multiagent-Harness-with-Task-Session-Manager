import { describe, expect, it } from "vitest";
import type { AgentModel } from "../../sessions/model/models";
import { quickEffortLabel } from "./quickEffort";

const model: AgentModel = {
  id: "sonnet",
  name: "Sonnet",
  harness: "claude",
  settings: [
    {
      id: "effort",
      label: "Effort",
      kind: "select",
      value: "medium",
      options: [
        { value: "low", label: "Low" },
        { value: "medium", label: "Medium" },
        { value: "high", label: "High" },
      ],
    },
  ],
} as AgentModel; // Only the fields the helper reads; the rest of AgentModel is irrelevant here.

describe("quickEffortLabel (L-465)", () => {
  it("names the chosen effort, falling back to the model default", () => {
    expect(quickEffortLabel(model, { effort: "high" })).toBe("High");
    expect(quickEffortLabel(model, {})).toBe("Medium");
  });

  it("is empty for models without an effort setting", () => {
    expect(quickEffortLabel({ ...model, settings: [] }, {})).toBeUndefined();
  });
});
