import {
  createContext,
  useCallback,
  useContext,
  useState,
  useSyncExternalStore,
  type MouseEvent,
  type ReactNode,
} from "react";
import { Check } from "../../../shared/ui/icons";
import { readChecks, writeChecks } from "../../visual/model/visualChecks";
import { pickToken } from "../model/replyChoices";
import { readReplyPicks, subscribeReplyPicks } from "../model/replyPicks";
import { ToolDetailSession } from "./useToolDetail";

/** The reply block being drawn; unset outside a chat's replies. */
export const ReplyBlockId = createContext<string | undefined>(undefined);

type MarkProps = {
  children?: ReactNode;
  "data-number"?: string;
  "data-letter"?: string;
  "data-label"?: string;
};

/**
 * Fork (L-573): one option of a question in a reply. In the latest reply it is
 * a row to click: it writes "1A" into the message box and nothing is sent.
 * In older replies it is normal text.
 */
export function ReplyOptionRow(props: MarkProps): ReactNode {
  const { children } = props;
  const number = props["data-number"] ?? "";
  const letter = props["data-letter"] ?? "";
  const sessionId = useContext(ToolDetailSession);
  const blockId = useContext(ReplyBlockId);
  const read = useCallback(() => {
    const found = readReplyPicks(sessionId);
    return found && blockId && found.blockIds.has(blockId) ? found : undefined;
  }, [sessionId, blockId]);
  const state = useSyncExternalStore(subscribeReplyPicks, read, read);
  if (!state) return <>{children}</>;
  const token = pickToken(number, letter);
  const picked = state.picks.includes(token);
  const toggle = (): void => state.toggle(number, letter);
  const onRowClick = (event: MouseEvent<HTMLDivElement>): void => {
    // Links and buttons inside keep their own click; selecting text is not a pick.
    if ((event.target as Element).closest("a,button,input,summary")) return;
    if (!window.getSelection()?.isCollapsed) return;
    toggle();
  };
  return (
    <div
      data-reply-option={token}
      onClick={onRowClick}
      className={`reply-option group/option flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1 transition-[background-color] duration-150 ${
        picked ? "bg-accent/12" : "hover:bg-content/6"
      }`}
    >
      <button
        type="button"
        aria-pressed={picked}
        aria-label={`${token}: ${props["data-label"] ?? ""}`}
        title={picked ? `Take back ${token}` : `Add ${token} to your message`}
        onMouseDown={(event) => event.preventDefault()}
        onClick={toggle}
        className={`mt-0.5 inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-md border px-1 font-sans text-[11px] font-semibold transition-[background-color,border-color,color,transform] duration-150 active:scale-96 ${
          picked
            ? "border-accent bg-accent text-white"
            : "border-content/25 text-content/75 group-hover/option:border-content/45 group-hover/option:text-content"
        }`}
      >
        {picked ? <Check size={12} strokeWidth={2.5} aria-hidden="true" /> : letter}
      </button>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

type CheckProps = {
  "data-key"?: string;
  "data-index"?: string;
  "data-done"?: string;
  "data-label"?: string;
};

/**
 * Fork (L-574): a task list's box that can be ticked. Ticks stay on this
 * computer (as in visual checklists, L-478); the agent is not told.
 */
export function ReplyCheck(props: CheckProps): ReactNode {
  const key = props["data-key"] ?? "";
  const index = Number(props["data-index"] ?? 0);
  // What is saved is a change from the agent's own mark, so "[x]" can be cleared.
  const [changed, setChanged] = useState(() => readChecks(key).includes(index));
  const checked = (props["data-done"] === "true") !== changed;
  const toggle = (): void => {
    const saved = readChecks(key).filter((item) => item !== index);
    writeChecks(key, changed ? saved : [...saved, index]);
    setChanged(!changed);
  };
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={props["data-label"]}
      onClick={toggle}
      className={`reply-check mr-2 inline-flex size-4 items-center justify-center rounded border align-[-3px] transition-[background-color,border-color,transform] duration-150 active:scale-96 ${
        checked ? "border-accent bg-accent text-white" : "border-content/35 hover:border-content/60"
      }`}
    >
      {checked ? <Check size={12} strokeWidth={2.5} aria-hidden="true" /> : null}
    </button>
  );
}
