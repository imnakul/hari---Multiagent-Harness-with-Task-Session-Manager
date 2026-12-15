import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect } from "react";
import { captureClipboard } from "../model/resourceSave";
import { showResourceNotice } from "../model/resourceNotice";
import { loadResourceSettings } from "../model/resourceSettings";
import { startResourceSync } from "../model/resourceSync";

export const CAPTURE_EVENT = "resources://capture";

/**
 * Registers (or releases) the clipboard shortcut (L-501). Returns an error
 * to show, or null. Linux has no global shortcut here: it says so.
 */
export async function applyCaptureShortcut(
  enabled: boolean,
  shortcut: string,
): Promise<string | null> {
  try {
    await invoke("resources_capture_set_enabled", { enabled, shortcut });
    return null;
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    return /not found|unknown command/i.test(text)
      ? "The clipboard shortcut works on Windows and macOS."
      : text;
  }
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

const CAPTURE_LOCK = "monocode.resources.captureLock";

/** Every workspace window hears the shortcut; only the first one saves. */
function firstWindow(now = Date.now()): boolean {
  try {
    const held = Number(localStorage.getItem(CAPTURE_LOCK) ?? 0);
    if (held && now - held < 3_000) return false;
    localStorage.setItem(CAPTURE_LOCK, String(now));
    return true;
  } catch {
    return true;
  }
}

/** Saves what the clipboard holds and says so in the corner. */
export async function captureNow(): Promise<void> {
  if (!firstWindow()) return;
  try {
    const saved = await captureClipboard("hotkey");
    const first = saved[0];
    showResourceNotice({
      ok: true,
      message:
        saved.length === 1 && first
          ? `Saved to Resources: ${first.title}`
          : `Saved ${plural(saved.length, "item")} to Resources`,
      ...(first ? { resourceId: first.id } : {}),
    });
  } catch (error) {
    showResourceNotice({
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * Resources work that runs while a workspace window is open (L-501, L-502):
 * the clipboard shortcut and git sync (auto commit, daily pushes).
 */
export function useResourcesBackground(enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    const settings = loadResourceSettings();
    void applyCaptureShortcut(
      settings.captureEnabled,
      settings.captureShortcut,
    );
    const stopSync = startResourceSync();
    let disposed = false;
    let unlisten: (() => void) | undefined;
    Promise.resolve()
      .then(() => listen(CAPTURE_EVENT, () => void captureNow()))
      .then((stop) => {
        if (typeof stop !== "function") return;
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch(() => undefined);
    return () => {
      disposed = true;
      unlisten?.();
      stopSync();
    };
  }, [enabled]);
}
