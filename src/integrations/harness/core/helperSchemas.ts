export const TITLE_OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "workItem"],
  properties: {
    title: { type: "string" },
    workItem: {
      anyOf: [
        { type: "null" },
        {
          type: "object",
          additionalProperties: false,
          required: ["kind", "number"],
          properties: {
            kind: { type: "string", enum: ["issue", "pr"] },
            number: { type: "integer" },
          },
        },
      ],
    },
  },
} as const satisfies Record<string, unknown>;

export const COMMIT_OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["subject", "body"],
  properties: {
    subject: { type: "string" },
    body: { type: "string" },
  },
} as const satisfies Record<string, unknown>;

export const PR_OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "body"],
  properties: {
    title: { type: "string" },
    body: { type: "string" },
  },
} as const satisfies Record<string, unknown>;

/**
 * Fork (L-521): one type and one icon per skill, for the Skills page's
 * "Sort with AI" run. The enums come from `skillTypes.ts`; they are spelled
 * out here so this file stays plain JSON Schema with no imports.
 */
export const SKILL_TYPES_OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["skills"],
  properties: {
    skills: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "type", "icon"],
        properties: {
          name: { type: "string" },
          type: { type: "string" },
          icon: { type: "string" },
        },
      },
    },
  },
} as const satisfies Record<string, unknown>;
