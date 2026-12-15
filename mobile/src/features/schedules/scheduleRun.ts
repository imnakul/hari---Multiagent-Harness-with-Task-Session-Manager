import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import Storage from "expo-sqlite/kv-store";

import { restoreComputers } from "@/features/connection/computers";
import { request, type Pairing } from "@/features/connection/nativeLink";
import { sendWake } from "@/features/liveUpdates/nativeLive";
import { panelId } from "@/features/notifications/notificationFeed";
import { readWakeCards } from "@/features/pc/wakeStore";

import { PHONE_GRACE_MS, promptPreview, toInput, type Schedule } from "./scheduleModel";
import { failLocally, forgetSchedule, schedulesFor, settleRun } from "./scheduleStore";

// Fork (Hari, L-494): what the alarm runs, with no window (Headless JS, in a
// foreground service). Sends the prompt when the computer answers; otherwise
// wakes it, waits for MonoCode, then sends. Runs once: a failure is noted
// on the phone (and on the computer, when it was reached).

export const SCHEDULE_TASK = "HariScheduleRun";

// As ConnectionProvider keeps them.
const COMPUTERS = "monocode.mobile.computers";
const PAIRING = "monocode.mobile.pairing";
const IDENTITY = "monocode.mobile.identity";
const SESSION_CHANNEL = "sessions";

/** How long to wait for a woken computer and MonoCode on it. */
const WAKE_WAIT_MS = 4 * 60 * 1000;
const POLL_MS = 10 * 1000;
/** Magic packets again now and then; the first can be lost. */
const REWAKE_MS = 60 * 1000;

const why = (reason: unknown) => (reason instanceof Error ? reason.message : String(reason));
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function pairingFor(fingerprint: string): Promise<Pairing | null> {
  const [stored, active, identity] = await Promise.all([
    Storage.getItem(COMPUTERS),
    Storage.getItem(PAIRING),
    SecureStore.getItemAsync(IDENTITY),
  ]);
  if (!identity) return null;
  const desktop = restoreComputers(stored, active).computers.find(
    (item) => item.fingerprint === fingerprint,
  );
  return desktop ? { desktop, identity: JSON.parse(identity) } : null;
}

async function reachable(pairing: Pairing): Promise<boolean> {
  try {
    await request(pairing, "schedules.list");
    return true;
  } catch {
    return false;
  }
}

/** Wakes the computer and waits for MonoCode to answer. False when it never did. */
async function wake(pairing: Pairing): Promise<"woke" | "no-cards" | "timeout"> {
  const cards = readWakeCards(pairing.desktop.fingerprint);
  if (cards.length === 0) return "no-cards";
  const macs = cards.map((card) => card.mac);
  const broadcasts = cards.map((card) => card.broadcast);
  const until = Date.now() + WAKE_WAIT_MS;
  let sentAt = 0;
  while (Date.now() < until) {
    if (Date.now() - sentAt >= REWAKE_MS) {
      sentAt = Date.now();
      await sendWake(macs, broadcasts).catch((error: unknown) =>
        console.warn("Scheduled prompt: wake packets failed", error),
      );
    }
    await pause(POLL_MS);
    if (await reachable(pairing)) return "woke";
  }
  return "timeout";
}

/** Minutes after its time a run started, or 0 when on time (under 2 minutes). */
function lateMinutes(runAt: number, startedAt: number): number {
  const minutes = Math.round((startedAt - runAt) / 60_000);
  return minutes >= 2 ? minutes : 0;
}

async function notify(schedule: Schedule, late = 0): Promise<void> {
  const failed = schedule.status === "failed";
  // Fork (Hari, L-500): an alarm held back by the phone, so the person knows why.
  const preview = late
    ? `${promptPreview(schedule.text)}\nSent ${late} min late: the phone held Hari back. Schedules shows how to allow it.`
    : promptPreview(schedule.text);
  try {
    await Notifications.scheduleNotificationAsync({
      // The computer's bell entry for this run has the same id, so the
      // panel shows one, whichever arrives first.
      identifier: panelId(`schedule:${schedule.id}`),
      content: {
        title: failed ? "Scheduled prompt failed" : "Scheduled prompt sent",
        body: failed ? `${schedule.error ?? "It couldn't be sent."}\n${preview}` : preview,
        data: {
          feedId: `schedule:${schedule.id}`,
          kind: failed ? "scheduleFailed" : "scheduleSent",
          text: preview,
          ...(schedule.resultSessionId
            ? { sessionId: schedule.resultSessionId, projectId: schedule.projectId }
            : {}),
        },
      },
      trigger: { channelId: SESSION_CHANNEL },
    });
  } catch (error) {
    console.warn("Scheduled prompt: could not post the result", error);
  }
}

async function run(id: string, fingerprint: string, firedAt: number): Promise<void> {
  const schedule = schedulesFor(fingerprint).find((item) => item.id === id);
  // Deleted, or already run on the computer.
  if (!schedule || schedule.status !== "waiting") return;
  if (Date.now() - schedule.runAt > PHONE_GRACE_MS) {
    const error = "The phone was off at the set time";
    failLocally(fingerprint, schedule, error);
    return notify({ ...schedule, status: "failed", error });
  }
  const pairing = await pairingFor(fingerprint);
  if (!pairing) {
    failLocally(fingerprint, schedule, "This phone isn't paired with the computer anymore");
    return notify({ ...schedule, status: "failed", error: "This phone isn't paired with the computer anymore" });
  }
  let woke = false;
  if (!(await reachable(pairing))) {
    const outcome = await wake(pairing);
    if (outcome !== "woke") {
      const error =
        outcome === "no-cards"
          ? "The computer was off, and Hari hasn't learned how to wake it"
          : "The computer didn't wake up or MonoCode didn't start";
      failLocally(fingerprint, schedule, error);
      return notify({ ...schedule, status: "failed", error });
    }
    woke = true;
  }
  try {
    const answer = await request<{ schedule?: unknown }>(pairing, "schedules.run", {
      id,
      woke,
      // Only one the computer hasn't had yet; one it had and lost was deleted there.
      ...(schedule.pending === "save" ? { schedule: toInput(schedule) } : {}),
    });
    const result = settleRun(fingerprint, answer.schedule);
    // Still sending on the computer: it puts the result in its bell.
    if (result && (result.status === "sent" || result.status === "failed"))
      await notify(result, result.status === "sent" ? lateMinutes(schedule.runAt, firedAt) : 0);
  } catch (reason) {
    if (why(reason).includes("This schedule was deleted")) return forgetSchedule(fingerprint, id);
    const error = /Unsupported mobile operation/i.test(why(reason))
      ? "Update MonoCode on the computer to run scheduled prompts"
      : why(reason);
    failLocally(fingerprint, schedule, error);
    await notify({ ...schedule, status: "failed", error });
  }
}

let queue: Promise<void> = Promise.resolve();

/** The Headless JS task. Runs one at a time, so two alarms at once wake once. */
export function runScheduleTask(data: unknown): Promise<void> {
  const id = typeof data === "object" && data ? Reflect.get(data, "id") : undefined;
  const fingerprint = typeof data === "object" && data ? Reflect.get(data, "fingerprint") : undefined;
  if (typeof id !== "string" || typeof fingerprint !== "string" || !id || !fingerprint)
    return Promise.resolve();
  const fired = typeof data === "object" && data ? Reflect.get(data, "firedAt") : undefined;
  const firedAt = typeof fired === "number" && fired > 0 ? fired : Date.now();
  queue = queue
    .then(() => run(id, fingerprint, firedAt))
    .catch((error: unknown) => console.warn("Scheduled prompt: the run failed", error));
  return queue;
}
