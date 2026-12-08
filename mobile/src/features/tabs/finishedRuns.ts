// Fork (Hari, L-486): which Recent rows finished a run the user hasn't opened
// yet. The phone sees a session or Sakha stop working while Hari is open and
// marks it done; opening it (or being on it as it stops) clears the mark.
// Held for this run of the app only, as the desktop's Done is.
import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "expo-router";

import { isRunning } from "@/features/liveUpdates/liveCards";
import { nextFinished, viewedRowKey } from "@/features/tabs/runningRows";
import { useWorkspace } from "@/features/workspace/WorkspaceProvider";

let done: ReadonlySet<string> = new Set();
let live: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const current = () => done;

/** The rows that finished and haven't been opened since. */
export function useFinishedRuns(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, current);
}

/** Mounted once inside the workspace: follows working rows as they stop. */
export function FinishedRunsSync(): null {
  const { sessions, sakhas } = useWorkspace();
  const viewing = viewedRowKey(usePathname());
  // A new computer (the workspace remounts) starts with nothing finished.
  useEffect(() => {
    done = new Set();
    live = new Set();
    return () => {
      done = new Set();
      live = new Set();
    };
  }, []);
  useEffect(() => {
    const nowLive = new Set<string>();
    for (const session of sessions)
      if (isRunning(session)) nowLive.add(`session:${session.id}`);
    for (const sakha of sakhas)
      if (sakha.status !== "idle") nowLive.add(`sakha:${sakha.id}`);
    const next = nextFinished(live, nowLive, done, viewing);
    live = nowLive;
    if (next.size === done.size && [...next].every((key) => done.has(key)))
      return;
    done = next;
    listeners.forEach((notify) => notify());
  }, [sessions, sakhas, viewing]);
  return null;
}
