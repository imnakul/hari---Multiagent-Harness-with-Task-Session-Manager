import { isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { getLearnJobs, subscribeLearnJobs } from "./learnJobs";
import { getLearnState, reloadLearn } from "./learnStore";
import { publishLearnJobs } from "./records";

const CHANGED_EVENT = "monocode://learn-changed";
/** A phone sends a long history in several parts; read them once. */
const SETTLE_MS = 150;

let started = false;
let timer = 0;

export function sendLearnJobs(): void {
  publishLearnJobs(getLearnJobs()).catch(() => undefined);
}

/**
 * Keeps this window in step with the phone and other windows, from the first
 * time Learn is used here until the window closes.
 */
export function startLearnSync(): void {
  if (started || !isTauri()) return;
  started = true;
  const own = getCurrentWindow().label;
  listen<string | null>(CHANGED_EVENT, ({ payload }) => {
    if (payload === own || getLearnState().status === "idle") return;
    window.clearTimeout(timer);
    // What is on screen stays if this fails; the next change reads again.
    timer = window.setTimeout(() => void reloadLearn().catch(() => undefined), SETTLE_MS);
  }).catch(() => undefined);
  subscribeLearnJobs(sendLearnJobs);
  sendLearnJobs();
}
