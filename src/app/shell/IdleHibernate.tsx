import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState, useSyncExternalStore, type JSX } from "react";
import { Moon } from "../../shared/ui/icons";
import {
  IDLE_HIBERNATE_EVENT,
  IDLE_HIBERNATE_OFF,
  formatCountdown,
  formatDuration,
  parseIdleHibernateState,
  secondsLeft,
  type IdleHibernateState,
} from "./idleHibernateModel";

/**
 * Fork (Hari, L-292, L-468): auto-hibernate. Rust (`idle_hibernate.rs`) owns
 * the switch, the times and the clock; this file mirrors its state for the
 * bottom-bar button and Settings, and tells Rust whether this window has a
 * chat working. The countdown itself shows in its own window on top of every
 * app (`hibernate-countdown/`), so it is seen even with MonoCode hidden.
 */

/** Only inside the desktop app (tests and the browser build have no Tauri). */
export const isTauri = (): boolean => typeof window !== "undefined" && Reflect.has(window, "__TAURI_INTERNALS__");

let current: IdleHibernateState = IDLE_HIBERNATE_OFF;
const listeners = new Set<() => void>();
let started = false;

function publish(next: IdleHibernateState): void {
  current = next;
  for (const listener of listeners) listener();
}

function start(): void {
  if (started || !isTauri()) return;
  started = true;
  invoke<unknown>("idle_hibernate_get")
    .then((raw) => publish(parseIdleHibernateState(raw)))
    .catch((reason: unknown) => console.warn("Auto-hibernate: couldn't read its state", reason));
  listen<unknown>(IDLE_HIBERNATE_EVENT, (event) => publish(parseIdleHibernateState(event.payload))).catch(
    (reason: unknown) => console.warn("Auto-hibernate: couldn't follow its state", reason),
  );
}

function subscribe(listener: () => void): () => void {
  start();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Auto-hibernate's state, live. */
export function useIdleHibernate(): IdleHibernateState {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => IDLE_HIBERNATE_OFF,
  );
}

/** Seconds left in a running countdown (null when none), ticking each second. */
export function useCountdownSeconds(state: IdleHibernateState): number | null {
  const endsAt = state.phase.kind === "countdown" ? state.phase.endsAt : null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (endsAt == null) return;
    const tick = (): void => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 250);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [endsAt]);
  return endsAt == null ? null : secondsLeft(endsAt, now);
}

export type IdleHibernatePatch = Partial<Pick<IdleHibernateState, "on" | "idleMinutes" | "countdownSeconds">>;

/** Saves a change; the result comes back as the event. */
export function setIdleHibernate(patch: IdleHibernatePatch): Promise<void> {
  const before = current;
  publish({ ...current, ...patch, phase: patch.on === false ? { kind: "off" } : current.phase });
  return invoke<unknown>("idle_hibernate_set", { patch })
    .then((raw) => publish(parseIdleHibernateState(raw)))
    .catch((reason: unknown) => {
      publish(before);
      throw reason;
    });
}

/** Stop: the countdown ends, the wait starts over, and it stays on. */
export function snoozeIdleHibernate(): Promise<void> {
  return invoke<unknown>("idle_hibernate_snooze").then((raw) => publish(parseIdleHibernateState(raw)));
}

const describeRule = (state: IdleHibernateState): string =>
  `once no chat has worked and the keyboard and mouse were untouched for ${formatDuration(
    state.idleMinutes * 60,
  )}, after a ${formatDuration(state.countdownSeconds)} countdown`;

/** The bottom-bar button: on/off, and Stop while counting down. */
export function IdleHibernateButton({ inset = false }: { inset?: boolean }): JSX.Element | null {
  const state = useIdleHibernate();
  const seconds = useCountdownSeconds(state);
  if (!isTauri()) return null;
  const counting = seconds != null;
  const onClick = (): void => {
    const action = counting ? snoozeIdleHibernate() : setIdleHibernate({ on: !state.on });
    action.catch((reason: unknown) => console.warn("Auto-hibernate: change failed", reason));
  };
  const title = counting
    ? "Hibernating soon. Click to stop; it stays on and waits again."
    : state.on
      ? `Auto-hibernate is on: the computer hibernates ${describeRule(state)}. Click to turn off.`
      : `Auto-hibernate: hibernate ${describeRule(state)}. Times are in Settings → General.`;
  return (
    <button
      type="button"
      aria-pressed={state.on}
      title={title}
      onClick={onClick}
      className={`inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap transition-transform duration-100 hover:bg-content/10 active:scale-[0.96] ${
        inset ? "rounded-full px-2" : "rounded-md px-1.5"
      } ${state.on ? "bg-accent/15 text-accent" : ""}`}
    >
      <Moon className="size-3.5" />
      {counting ? (
        <span className="tabular-nums">Hibernating in {formatCountdown(seconds)} · Stop</span>
      ) : state.on ? (
        <span>Auto-hibernate</span>
      ) : null}
    </button>
  );
}

/**
 * Always mounted in each workspace window: tells Rust whether one of this
 * window's chats is working. Rust closes a window's report when it closes.
 */
export function IdleHibernateWatcher({ busy }: { busy: boolean }): null {
  useEffect(() => {
    if (!isTauri()) return;
    invoke("idle_hibernate_busy", { busy }).catch((reason: unknown) =>
      console.warn("Auto-hibernate: couldn't report chat activity", reason),
    );
  }, [busy]);
  return null;
}
