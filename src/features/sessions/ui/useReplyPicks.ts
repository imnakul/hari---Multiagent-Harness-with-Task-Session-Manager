import { useEffect, useMemo, useRef } from "react";
import type { Block } from "../model/session";
import { splitPicks, togglePick } from "../model/replyChoices";
import { answerReader, lastMessageId, latestReplyIds, publishReplyPicks } from "../model/replyPicks";

/**
 * Fork (L-573): lets the latest reply's options write into this message box,
 * and tells older replies what they were answered with.
 */
export function useReplyPicks(options: {
  sessionId?: string;
  blocks?: readonly Block[];
  /** The agent works, or its own question card is open. */
  blocked: boolean;
  text: string;
  apply: (next: string) => void;
}): void {
  const { sessionId, blocks, blocked, text } = options;
  const latest = useRef(options);
  latest.current = options;
  const ids = useMemo(
    () => (blocked || !blocks ? "" : latestReplyIds(blocks).join("\n")),
    [blocked, blocks],
  );
  const message = useMemo(() => lastMessageId(blocks ?? []), [blocks]);
  // Kept while you type or a reply is written; a new message reads again.
  const answered = useMemo(
    () => answerReader(() => latest.current.blocks ?? []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sessionId, message],
  );
  const picks = splitPicks(text).picks.join("\n");
  useEffect(() => {
    if (!sessionId) return;
    return publishReplyPicks(sessionId, {
      blockIds: new Set(ids ? ids.split("\n") : []),
      picks: picks ? picks.split("\n") : [],
      toggle: (number, letter) =>
        latest.current.apply(togglePick(latest.current.text, number, letter)),
      answered,
    });
  }, [sessionId, ids, picks, answered]);
}
