import { oneAtATime, tradeRecords, type SyncSource, type TradeReply } from "./trade";

/*
 * Fork (Hari, L-565, L-579): keeps a feature the same on the phone and the
 * paired computer over the phone link, for a phone without the online copy.
 */

export type LinkCommand = <T>(method: string, params?: object) => Promise<T>;
export type LinkComputer = { fingerprint: string; command: LinkCommand };

export type LinkSync<Reply> = {
  setComputer: (next: LinkComputer | null) => void;
  computer: () => LinkComputer | null;
  /** Hears the computer's last answer of each sync, once its records are in. */
  onDone: (listener: (reply: Reply) => void) => void;
  sync: () => Promise<void>;
};

export function linkSync<Reply extends TradeReply>(space: SyncSource, method: string): LinkSync<Reply> {
  let computer: LinkComputer | null = null;
  let done: ((reply: Reply) => void) | null = null;
  return {
    setComputer(next) {
      computer = next;
    },
    computer: () => computer,
    onDone(listener) {
      done = listener;
    },
    sync: oneAtATime(async () => {
      const target = computer;
      if (!target) return;
      let last: Reply | null = null;
      await tradeRecords(space, target.fingerprint, async (since, records) => {
        // Moved to another computer meanwhile: that one has a sync of its own.
        if (computer?.fingerprint !== target.fingerprint) return null;
        last = await target.command<Reply>(method, { since, records });
        return last;
      });
      if (last && computer?.fingerprint === target.fingerprint) done?.(last);
    }),
  };
}
