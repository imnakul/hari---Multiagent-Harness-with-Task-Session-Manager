import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect } from "react";
import { captureClipboard, saveFiles, saveText } from "../model/resourceSave";
import { showResourceNotice } from "../model/resourceNotice";
import { loadResourceSettings } from "../model/resourceSettings";
import { startResourceFetch } from "../model/resourceFetch";
import { startResourceSync } from "../model/resourceSync";
import { saveFromExtension, updateFromExtension } from "../model/browserSave";

export const CAPTURE_EVENT = "resources://capture";
/** Hari's "Save to Resources" (tile or Share sheet) arrived on this computer (L-532). */
export const PHONE_EVENT = "resources://phone";

const BROWSER_SAVE_EVENT = "monocode-browser-save";
const BROWSER_UPDATE_EVENT = "monocode-browser-update";
type BrowserSaveEvent = { id: string; save: unknown; file?: string | null };
type BrowserUpdateEvent = { id: string; update: unknown };

type PhonePayload =
  { kind: "text"; text: string } | { kind: "file"; path: string };

/**
 * Registers (or releases) the clipboard shortcut (L-530). Returns an error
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
function firstWindow(key = CAPTURE_LOCK, now = Date.now()): boolean {
  try {
    const held = Number(localStorage.getItem(key) ?? 0);
    if (held && now - held < 3_000) return false;
    localStorage.setItem(key, String(now));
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

/** Saves what the phone sent with Save to Resources (L-532). */
export async function saveFromPhone(payload: PhonePayload): Promise<void> {
  const key = `monocode.resources.phoneLock.${payload.kind === "text" ? payload.text.length : payload.path}`;
  if (!firstWindow(key)) return;
  try {
    const resource =
      payload.kind === "text"
        ? (await saveText(payload.text, { source: "phone" })).resource
        : (await saveFiles([payload.path], { source: "phone" }))[0];
    if (!resource) return;
    showResourceNotice({
      ok: true,
      message: `From your phone: ${resource.title}`,
      resourceId: resource.id,
    });
  } catch (error) {
    showResourceNotice({
      ok: false,
      message: `Couldn't save from your phone: ${error instanceof Error ? error.message : String(error)}`,
    });
  }
}

/**
 * Resources work that runs while a workspace window is open (L-530, L-531):
 * the clipboard shortcut, git sync (auto commit, daily pushes) and fetching
 * saved links' pages (L-580), which `automatic` (one window) also starts by itself.
 */
export function useResourcesBackground(automatic: boolean, enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    const settings = loadResourceSettings();
    void applyCaptureShortcut(
      settings.captureEnabled,
      settings.captureShortcut,
    );
    const stopSync = startResourceSync();
    const stopFetch = startResourceFetch(automatic);
    let disposed = false;
    const stops: (() => void)[] = [];
    const keep = (stop: unknown): void => {
      if (typeof stop !== "function") return;
      if (disposed) (stop as () => void)();
      else stops.push(stop as () => void);
    };
    Promise.resolve()
      .then(() => listen(CAPTURE_EVENT, () => void captureNow()))
      .then(keep)
      .catch(() => undefined);
    Promise.resolve()
      .then(() =>
        listen<PhonePayload>(PHONE_EVENT, (event) => {
          if (event.payload) void saveFromPhone(event.payload);
        }),
      )
      .then(keep)
      .catch(() => undefined);
    // The Chrome extension's saves come to the focused window (L-547).
    const attach = (): void =>
      void invoke("browser_link_attach").catch(() => undefined);
    attach();
    window.addEventListener("focus", attach);
    const answer = (id: string, work: Promise<unknown>): void => {
      void work
        .catch((error: unknown) => ({
          error: error instanceof Error ? error.message : String(error),
        }))
        .then((body) => invoke("browser_link_reply", { id, body }))
        .catch(() => undefined);
    };
    Promise.resolve()
      .then(() =>
        listen<BrowserSaveEvent>(BROWSER_SAVE_EVENT, (event) => {
          const { id, save, file } = event.payload;
          answer(id, saveFromExtension(save, file ?? null));
        }),
      )
      .then(keep)
      .catch(() => undefined);
    Promise.resolve()
      .then(() =>
        listen<BrowserUpdateEvent>(BROWSER_UPDATE_EVENT, (event) => {
          answer(event.payload.id, updateFromExtension(event.payload.update));
        }),
      )
      .then(keep)
      .catch(() => undefined);
    return () => {
      disposed = true;
      for (const stop of stops) stop();
      stopSync();
      stopFetch();
      window.removeEventListener("focus", attach);
      void invoke("browser_link_detach").catch(() => undefined);
    };
  }, [automatic, enabled]);
}
