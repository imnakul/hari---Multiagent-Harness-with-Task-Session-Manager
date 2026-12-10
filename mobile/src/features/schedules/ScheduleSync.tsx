import { useEffect } from "react";
import { AppState } from "react-native";

import { useConnection } from "@/features/connection/ConnectionProvider";

import { refreshSchedules, syncAlarms } from "./scheduleStore";

/**
 * Fork (Hari, L-494): keeps the phone's copy of the computer's scheduled
 * prompts current (on each connect and each return to Hari), sends what
 * waited in the outbox, and keeps one alarm per waiting prompt, so the phone
 * can wake the computer at the set time.
 */
export function ScheduleSync(): null {
  const { pairing, connected, command, catalog } = useConnection();
  const fingerprint = pairing?.desktop.fingerprint ?? null;
  const supported = !!catalog.schedules;
  useEffect(() => {
    if (!fingerprint) return;
    // Alarms Android dropped (a force stop) come back on each start.
    syncAlarms(fingerprint);
    if (!connected || !supported) return;
    const refresh = () =>
      refreshSchedules(fingerprint, command).catch((reason: unknown) =>
        console.warn("Scheduled prompts: could not refresh", reason),
      );
    void refresh();
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => appState.remove();
  }, [fingerprint, connected, supported, command]);
  return null;
}
