import { useEffect, useRef, useState, type JSX } from "react";
import { Moon } from "../../../shared/ui/icons";
import { snoozeIdleHibernate, useCountdownSeconds, useIdleHibernate } from "../IdleHibernate";
import { formatCountdown } from "../idleHibernateModel";

/**
 * Fork (L-468): the auto-hibernate countdown, in a small glass window on top
 * of every app (right edge, vertically centred, of the screen under the pointer; L-553). Rust shows it
 * only while counting down and keeps it out of screen sharing. Touching the
 * keyboard or mouse already stops it; Stop does the same, explicitly.
 */
export function HibernateCountdown({ onCountdown }: { onCountdown: () => void }): JSX.Element {
  const state = useIdleHibernate();
  const seconds = useCountdownSeconds(state);
  const [error, setError] = useState(false);
  const onCountdownRef = useRef(onCountdown);
  onCountdownRef.current = onCountdown;
  const endsAt = state.phase.kind === "countdown" ? state.phase.endsAt : null;

  useEffect(() => {
    if (endsAt == null) return;
    setError(false);
    onCountdownRef.current();
  }, [endsAt]);

  const stop = (): void => {
    snoozeIdleHibernate().catch(() => setError(true));
  };

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="quick-composer-surface flex h-full select-none items-center gap-2.5 overflow-clip rounded-[16px] border border-content/10 pl-4 pr-2 text-content"
    >
      <Moon className="size-4 shrink-0 text-accent" aria-hidden />
      <p className="min-w-0 flex-1 truncate text-[13px]">
        {error ? (
          <span className="text-red-400">Couldn't stop. Move the mouse.</span>
        ) : (
          <>
            Hibernating in <span className="font-medium tabular-nums">{formatCountdown(seconds ?? 0)}</span>
          </>
        )}
      </p>
      <button
        type="button"
        onClick={stop}
        className="h-8 shrink-0 rounded-[10px] px-3 text-[12.5px] font-medium text-accent transition-[background-color,transform] duration-100 hover:bg-accent/10 active:scale-[0.96]"
      >
        Stop
      </button>
    </div>
  );
}
