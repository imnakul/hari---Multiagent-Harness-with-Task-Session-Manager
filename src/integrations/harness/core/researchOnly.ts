import type { HarnessId } from "../../../features/sessions/model/session";
import { HELPER_ISOLATION } from "./helperIsolation";

/**
 * Fork (L-583): a research-only session may search the web, open pages and
 * read the files in its own folder, nothing else: no commands, no file
 * changes, no MCP servers, no questions to the user. It is for text that came
 * from strangers (a saved page, a transcript), where a prompt alone can't stop
 * hidden instructions. Each provider enforces it in its own way; see
 * `researchOnly` in the Claude, Codex and OpenCode adapters.
 */

/** Claude's tools in a research-only session. */
export const RESEARCH_TOOLS = ["Read", "WebSearch", "WebFetch"] as const;

/** Whether this provider can hold the limit: the ones whose tools can be switched off. */
export function canResearchOnly(harness: HarnessId): boolean {
  return (
    Object.hasOwn(HELPER_ISOLATION, harness) &&
    HELPER_ISOLATION[harness as keyof typeof HELPER_ISOLATION].verified
  );
}

/** Absolute, with forward slashes and no `.` or `..`; null when it is not absolute. */
function resolved(path: string): string | null {
  const text = path.replace(/\\/g, "/");
  const root = /^(?:[a-z]:\/|\/)/i.exec(text)?.[0];
  if (!root) return null;
  const parts: string[] = [];
  for (const part of text.slice(root.length).split("/")) {
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  }
  const full = root + parts.join("/");
  // Windows paths ignore case.
  return /^[a-z]:/i.test(full) ? full.toLowerCase() : full;
}

/** Whether `path` (absolute, or relative to `folder`) lies inside `folder`. */
export function isInsideFolder(path: string, folder: string): boolean {
  const base = resolved(folder);
  const target = resolved(path) ?? resolved(`${folder}/${path}`);
  return base !== null && target !== null && target.startsWith(`${base.replace(/\/$/, "")}/`);
}

/** What a research-only Claude session may do when Claude asks. */
export function researchToolAllowed(
  toolName: string,
  input: Record<string, unknown>,
  folder: string,
): boolean {
  if (toolName === "WebSearch" || toolName === "WebFetch") return true;
  return (
    toolName === "Read" &&
    typeof input.file_path === "string" &&
    isInsideFolder(input.file_path, folder)
  );
}

/**
 * Claude Code pastes the file after any "@path" in a prompt, from anywhere on
 * the computer and without asking. A look-alike sign keeps the text readable.
 */
export function plainAtSigns(text: string): string {
  return text.replaceAll("@", "\uff20");
}
