import { useEffect, useState, useSyncExternalStore } from "react";

import { onLinkSignal } from "@/features/link/linkStream";

/**
 * Fork (Hari, L-292, L-468): the computer's auto-hibernate. The computer owns
 * the switch, both times and the clock (`idle_hibernate.rs`); it sends every
 * change as the `idle.hibernate` signal, and `pc.idleHibernate` reads or
 * changes it. One store, so the Control tile, Settings and the Live Update
 * all show the same countdown.
 */

export const IDLE_HIBERNATE_SIGNAL = "idle.hibernate";

/** Choices offered in Settings (the computer keeps 1–240 min and 10–600 s). */
export const IDLE_MINUTE_CHOICES = [5, 10, 15, 30, 60] as const;
export const COUNTDOWN_SECOND_CHOICES = [30, 60, 120, 300] as const;

export type IdleHibernatePhase =
  | { kind: "off" }
  | { kind: "waiting" }
  /** `endsAt`: epoch ms (the computer's clock) when it hibernates. */
  | { kind: "countdown"; endsAt: number };

export type IdleHibernateState = {
  on: boolean;
  idleMinutes: number;
  countdownSeconds: number;
  phase: IdleHibernatePhase;
};

const record = (raw: unknown): Record<string, unknown> =>
  typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
const whole = (raw: unknown, min: number, max: number, fallback: number): number =>
  typeof raw === "number" && Number.isFinite(raw) ? Math.min(max, Math.max(min, Math.round(raw))) : fallback;

/** Reads the computer's state. A computer before L-468 sends only `armed`. */
export function parseIdleHibernate(raw: unknown): IdleHibernateState {
  const value = record(raw);
  const on = value.on === true || (value.on === undefined && value.armed === true);
  const endsAt = value.endsAt;
  const phase: IdleHibernatePhase = !on
    ? { kind: "off" }
    : value.phase === "countdown" && typeof endsAt === "number" && Number.isFinite(endsAt)
      ? { kind: "countdown", endsAt }
      : { kind: "waiting" };
  return {
    on,
    idleMinutes: whole(value.idleMinutes, 1, 240, 10),
    countdownSeconds: whole(value.countdownSeconds, 10, 600, 60),
    phase,
  };
}

/** Whole seconds left, never below zero. */
export const secondsLeft = (endsAt: number, now: number): number => Math.max(0, Math.ceil((endsAt - now) / 1000));

/** `0:45`, `2:00`. */
export function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}

/** "10 min", "1 min", "30 s". */
export const formatShort = (seconds: number): string =>
  seconds >= 60 && seconds % 60 === 0 ? `${seconds / 60} min` : `${seconds} s`;

// ── Store ────────────────────────────────────────────────────────────────

let current: IdleHibernateState | null = null;
const listeners = new Set<() => void>();
let following = false;

/** Takes the computer's answer or signal as the state. */
export function takeIdleHibernate(raw: unknown): IdleHibernateState {
  const next = parseIdleHibernate(raw);
  current = next;
  for (const listener of listeners) listener();
  return next;
}

function subscribe(listener: () => void): () => void {
  if (!following) {
    following = true;
    // For the app's life: the signal keeps every reader current.
    onLinkSignal(IDLE_HIBERNATE_SIGNAL, (payload) => void takeIdleHibernate(payload));
  }
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The computer's auto-hibernate, or null until it has been heard. */
export function useIdleHibernate(): IdleHibernateState | null {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => current,
  );
}

/** Seconds left in a running countdown (null when none), ticking each second. */
export function useCountdownSeconds(state: IdleHibernateState | null): number | null {
  const endsAt = state?.phase.kind === "countdown" ? state.phase.endsAt : null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (endsAt == null) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 500);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [endsAt]);
  return endsAt == null ? null : secondsLeft(endsAt, now);
}

type Command = <T>(method: string, params?: object, id?: string) => Promise<T>;

export type IdleHibernateChange =
  | { on: boolean }
  | { idleMinutes: number }
  | { countdownSeconds: number }
  /** Stop: the countdown ends, the wait starts over, it stays on. */
  | { snooze: true };

/** Reads the state (no params) or sends one change; the answer is the new state. */
export async function sendIdleHibernate(command: Command, change?: IdleHibernateChange): Promise<IdleHibernateState> {
  // Changes carry the time sent, as the computer refuses stale ones.
  const params = change ? { ...change, sentAt: Date.now() } : {};
  return takeIdleHibernate(await command<unknown>("pc.idleHibernate", params));
}
