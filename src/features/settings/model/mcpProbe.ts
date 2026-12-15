export type McpProbeResult = {
  tools: { name: string; description: string }[];
  toolsChars: number;
  millis: number;
};

/** Narrows what `mcp_probe` and `mcp_probe_cached` return. */
export function parseProbe(value: unknown): McpProbeResult | null {
  if (!value || typeof value !== "object") return null;
  const { tools, toolsChars, millis } = value as Record<string, unknown>;
  if (!Array.isArray(tools) || typeof toolsChars !== "number") return null;
  return {
    tools: tools.flatMap((tool: unknown) => {
      if (!tool || typeof tool !== "object") return [];
      const { name, description } = tool as Record<string, unknown>;
      return typeof name === "string"
        ? [{ name, description: typeof description === "string" ? description : "" }]
        : [];
    }),
    toolsChars,
    millis: typeof millis === "number" ? millis : 0,
  };
}
