import { useMemo, useSyncExternalStore, type ReactNode } from "react";
import {
  listSakhas,
  sakhaLook,
  sakhasSnapshot,
  subscribeSakhas,
  type Sakha,
  type SakhaLook,
} from "../../sakhas/model/sakha";

export type ZenSakhaEntry = { sakha: Sakha; look: SakhaLook };

/** Every Sakha with its look, live (L-230). */
export function useZenSakhas(): readonly ZenSakhaEntry[] {
  const snapshot = useSyncExternalStore(subscribeSakhas, sakhasSnapshot, sakhasSnapshot);
  return useMemo(() => {
    void snapshot;
    return listSakhas().map((sakha) => ({ sakha, look: sakhaLook(sakha) }));
  }, [snapshot]);
}

/**
 * A Sakha's chat across the whole Zen panel (L-230), picked from the Sakha
 * buttons in Zen's top bar.
 */
export function ZenSakhaChat({
  name,
  chat,
}: {
  name: string;
  /** The Sakha's chat, or null while it loads. */
  chat: ReactNode | null;
}): ReactNode {
  return (
    <div
      aria-label={`${name} chat`}
      className="relative flex min-h-0 min-w-0 flex-1 flex-col text-content"
    >
      {chat ?? (
        <div
          aria-busy="true"
          aria-label="Loading chat"
          className="flex flex-1 flex-col gap-3 p-4"
        >
          <div className="h-3 w-2/3 animate-pulse rounded bg-content/8" />
          <div className="h-3 w-1/2 animate-pulse rounded bg-content/8" />
        </div>
      )}
    </div>
  );
}
