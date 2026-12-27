import type { ProviderRequest } from "./types.js";

/** Ask for JSON in words. The engine checks the answer against the schema afterwards. */
export function describeSchema(schema: Record<string, unknown>): string {
  return `Reply with one JSON object and nothing else. It must match this JSON Schema:\n${JSON.stringify(schema)}`;
}

/** For tools without a separate system prompt or a schema option: both go into the prompt. */
export function composePrompt(request: ProviderRequest): string {
  return [
    ...(request.system === undefined ? [] : [`Instructions:\n${request.system}`]),
    "This is a writing task. Do not use tools, read files or run commands. Reply with only the requested text.",
    ...(request.schema === undefined ? [] : [describeSchema(request.schema)]),
    `Request:\n${request.prompt}`,
  ].join("\n\n");
}
