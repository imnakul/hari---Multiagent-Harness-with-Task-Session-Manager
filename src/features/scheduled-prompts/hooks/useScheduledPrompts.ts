import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useState } from "react";
import { recordCenterNotification } from "../../notifications/model/notificationCenter";
import {
  SCHEDULES_CHANGED,
  SCHEDULE_FINISHED,
  listScheduledPrompts,
  parseFinishedSchedule,
  promptPreview,
  scheduleProjectPath,
  type ScheduledPrompt,
} from "../model/scheduledPrompts";

export type SchedulesState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; schedules: ScheduledPrompt[] };

/**
 * Fork (L-494): the computer's scheduled prompts, refreshed whenever either
 * side changes them. Each finished run is also put in the bell; every window
 * records it under one key, so it shows once.
 */
export function useScheduledPrompts(): {
  state: SchedulesState;
  reload: () => void;
} {
  const [state, setState] = useState<SchedulesState>({ kind: "loading" });
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((value) => value + 1), []);

  useEffect(() => {
    let current = true;
    listScheduledPrompts()
      .then((schedules) => {
        if (current) setState({ kind: "ready", schedules });
      })
      .catch((error: unknown) => {
        if (current)
          setState({
            kind: "error",
            message: error instanceof Error ? error.message : String(error),
          });
      });
    return () => {
      current = false;
    };
  }, [version]);

  useEffect(() => {
    const listenFailed = (reason: unknown): undefined => {
      console.warn("Scheduled prompts: could not listen for changes", reason);
      return undefined;
    };
    const changed = listen(SCHEDULES_CHANGED, reload).catch(listenFailed);
    const finished = listen<unknown>(SCHEDULE_FINISHED, (event) => {
      const schedule = parseFinishedSchedule(event.payload);
      if (!schedule) return;
      const failed = schedule.status === "failed";
      const cwd = scheduleProjectPath(schedule.projectId);
      recordCenterNotification({
        kind: failed ? "scheduleFailed" : "scheduleSent",
        key: `schedule:${schedule.id}`,
        title: schedule.sessionTitle ?? schedule.projectName,
        body: failed
          ? `${schedule.error ?? "It couldn't be sent."}\n\n${promptPreview(schedule.text)}`
          : promptPreview(schedule.text),
        ...(cwd ? { cwd } : {}),
        ...(schedule.resultSessionId ? { sessionId: schedule.resultSessionId } : {}),
      });
    }).catch(listenFailed);
    return () => {
      void changed.then((stop) => stop?.());
      void finished.then((stop) => stop?.());
    };
  }, [reload]);

  return { state, reload };
}
