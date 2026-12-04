/**
 * Fork (Hari, L-292, L-468): auto-hibernate's state as Rust sends it
 * (`idle_hibernate.rs`). Rust owns the clock; windows only show it.
 */

export const IDLE_HIBERNATE_EVENT = "monocode-idle-hibernate";

export const IDLE_MINUTES_MIN = 1;
export const IDLE_MINUTES_MAX = 240;
export const IDLE_MINUTES_DEFAULT = 10;
export const COUNTDOWN_SECONDS_MIN = 10;
export const COUNTDOWN_SECONDS_MAX = 600;
export const COUNTDOWN_SECONDS_DEFAULT = 60;

/** Choices offered in Settings (all inside the ranges above). */
export const IDLE_MINUTE_CHOICES = [5, 10, 15, 30, 60] as const;
export const COUNTDOWN_SECOND_CHOICES = [30, 60, 120, 300] as const;

export type IdleHibernatePhase =
  | { kind: "off" }
  | { kind: "waiting" }
  /** `endsAt`: epoch ms when the computer hibernates. */
  | { kind: "countdown"; endsAt: number };

export type IdleHibernateState = {
  on: boolean;
  idleMinutes: number;
  countdownSeconds: number;
  phase: IdleHibernatePhase;
};

export const IDLE_HIBERNATE_OFF: IdleHibernateState = {
  on: false,
  idleMinutes: IDLE_MINUTES_DEFAULT,
  countdownSeconds: COUNTDOWN_SECONDS_DEFAULT,
  phase: { kind: "off" },
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const whole = (value: unknown, min: number, max: number, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;

/** Reads Rust's state; anything unreadable counts as off. */
export function parseIdleHibernateState(raw: unknown): IdleHibernateState {
  if (!isRecord(raw)) return IDLE_HIBERNATE_OFF;
  const on = raw.on === true;
  const endsAt = raw.endsAt;
  const phase: IdleHibernatePhase =
    !on
      ? { kind: "off" }
      : raw.phase === "countdown" && typeof endsAt === "number" && Number.isFinite(endsAt)
        ? { kind: "countdown", endsAt }
        : { kind: "waiting" };
  return {
    on,
    idleMinutes: whole(raw.idleMinutes, IDLE_MINUTES_MIN, IDLE_MINUTES_MAX, IDLE_MINUTES_DEFAULT),
    countdownSeconds: whole(raw.countdownSeconds, COUNTDOWN_SECONDS_MIN, COUNTDOWN_SECONDS_MAX, COUNTDOWN_SECONDS_DEFAULT),
    phase,
  };
}

/** Whole seconds left, never below zero. */
export function secondsLeft(endsAt: number, now: number): number {
  return Math.max(0, Math.ceil((endsAt - now) / 1000));
}

/** `0:45`, `2:00`. */
export function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}

/** "10 minutes", "1 minute", "30 seconds", "2 minutes". */
export function formatDuration(seconds: number): string {
  if (seconds >= 60 && seconds % 60 === 0) {
    const minutes = seconds / 60;
    return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  }
  return `${seconds} second${seconds === 1 ? "" : "s"}`;
}
