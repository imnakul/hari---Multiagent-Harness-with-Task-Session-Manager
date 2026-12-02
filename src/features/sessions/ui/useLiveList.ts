import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";

export type LiveList<T> = {
  items: T[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  /** Replaces one item in place, before the reload that confirms it arrives. */
  patch: (item: T, same: (other: T) => boolean) => void;
};

/**
 * Fork (L-438): a list that loads once, then reloads when the app says it
 * changed (same window event, or another window through Tauri). Late replies
 * of superseded loads are dropped.
 */
export function useLiveList<T>(
  load: () => Promise<T[]>,
  peek: () => T[] | null,
  windowEvent: string,
  tauriEvent: string,
): LiveList<T> {
  const [items, setItems] = useState<T[]>(() => peek() ?? []);
  const [loading, setLoading] = useState(() => peek() === null);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  const requestId = useRef(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  const refresh = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const rows = await loadRef.current();
      if (!alive.current || id !== requestId.current) return;
      setItems(rows);
      setError(null);
    } catch (failure) {
      if (!alive.current || id !== requestId.current) return;
      setError(failure instanceof Error ? failure.message : "Could not load.");
    } finally {
      if (alive.current && id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    void refresh();
    const onChange = (): void => void refresh();
    window.addEventListener(windowEvent, onChange);
    let unlisten: (() => void) | undefined;
    let disposed = false;
    void listen(tauriEvent, onChange)
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch(() => {});
    return () => {
      alive.current = false;
      disposed = true;
      unlisten?.();
      window.removeEventListener(windowEvent, onChange);
    };
  }, [refresh, windowEvent, tauriEvent]);

  const patch = useCallback((item: T, same: (other: T) => boolean) => {
    setItems((current) => current.map((other) => (same(other) ? item : other)));
  }, []);

  return { items, loading, error, refresh, patch };
}
