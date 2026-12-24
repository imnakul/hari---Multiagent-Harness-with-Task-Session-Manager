import { isEditTool } from "../../../integrations/harness/core/preview";
import type { HarnessEvent } from "../../../integrations/harness/core/types";
import {
  captureSessionCheckpoint,
  notifyReviewChanged,
  prepareSessionCheckpoint,
} from "./checkpoint";

/** Edits under way per session: the paths each tool call named when it began. */
const openEdits = new Map<string, Map<string, string[]>>();

function rememberPaths(
  sessionId: string,
  callId: string,
  paths: string[],
): void {
  const edits = openEdits.get(sessionId) ?? new Map<string, string[]>();
  edits.set(callId, paths);
  openEdits.set(sessionId, edits);
}

function forgetPaths(sessionId: string, callId: string): string[] {
  const edits = openEdits.get(sessionId);
  const paths = edits?.get(callId) ?? [];
  edits?.delete(callId);
  if (edits?.size === 0) openEdits.delete(sessionId);
  return paths;
}

/**
 * Records the files a structured edit touches, before it runs and once it is
 * done. Fork (L-562): Interactive Claude names the file only when the tool
 * starts, so its completion falls back to the paths remembered for the call.
 */
export function trackSessionEdits(
  sessionId: string,
  cwd: string,
  event: HarnessEvent,
): void {
  if (event.type === "session.ended") openEdits.delete(sessionId);
  if (event.type !== "tool.started" && event.type !== "tool.updated") return;
  if (cwd === "~") return;
  const status = event.type === "tool.updated" ? event.status : undefined;
  const named = isEditTool(event.kind, event.title, event.preview)
    ? [
        ...new Set([
          ...(event.paths ?? []),
          ...(event.preview?.path ? [event.preview.path] : []),
        ]),
      ]
    : [];
  if (status === "failed" || status === "error") {
    forgetPaths(sessionId, event.callId);
    return;
  }
  if (status !== "completed" && status !== "success") {
    if (named.length === 0) return;
    rememberPaths(sessionId, event.callId, named);
    void prepareSessionCheckpoint(sessionId, cwd, named).catch(
      () => undefined,
    );
    return;
  }
  const started = forgetPaths(sessionId, event.callId);
  const paths = named.length > 0 ? named : started;
  if (paths.length === 0) return;
  void captureSessionCheckpoint(sessionId, cwd, paths)
    .catch(() => undefined)
    .then(() => notifyReviewChanged(sessionId));
}
