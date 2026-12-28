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

const BOX =
  "inline-flex size-4 shrink-0 items-center justify-center rounded border transition-[background-color,border-color,transform] duration-150";
const BOX_TICKED = "border-accent bg-accent text-white";

type MarkProps = {
  children?: ReactNode;
  "data-number"?: string;
  "data-letter"?: string;
  "data-label"?: string;
};

/**
 * Fork (L-573): one option of a question in a reply, with a box to tick. In the
 * latest reply a click writes "1A" into the message box and nothing is sent.
 * Once you answered, the box stays, ticked for what you chose, and is not
 * clickable; so it is while the agent works.
 */
export function ReplyOptionRow(props: MarkProps): ReactNode {
  const { children } = props;
  const number = props["data-number"] ?? "";
  const letter = props["data-letter"] ?? "";
  const token = pickToken(number, letter);
  const sessionId = useContext(ToolDetailSession);
  const blockId = useContext(ReplyBlockId);
  const read = useCallback((): string => {
    const found = blockId ? readReplyPicks(sessionId) : undefined;
    if (!found || !blockId) return "";
    const live = found.blockIds.has(blockId);
    const picked = (live ? found.picks : found.answered(blockId)).includes(token);
    return `${live ? "live" : ""} ${picked ? "picked" : ""}`;
  }, [sessionId, blockId, token]);
  const [live, picked] = useSyncExternalStore(subscribeReplyPicks, read, read)
    .split(" ")
    .map(Boolean);
  const toggle = (): void => readReplyPicks(sessionId)?.toggle(number, letter);
  const onRowClick = (event: MouseEvent<HTMLDivElement>): void => {
    // Links and buttons inside keep their own click; selecting text is not a pick.
    if ((event.target as Element).closest("a,button,input,summary")) return;
    if (!window.getSelection()?.isCollapsed) return;
    toggle();
  };
  const action = picked ? `Take back ${token}` : `Add ${token} to your message`;
  return (
    <div
      data-reply-option={token}
      onClick={live ? onRowClick : undefined}
      className={`reply-option group/option flex items-start gap-2.5 rounded-lg px-2 py-1 transition-[background-color] duration-150 ${
        live
          ? `cursor-pointer ${picked ? "bg-accent/12" : "hover:bg-content/6"}`
          : picked
            ? "bg-content/6"
            : ""
      }`}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={!!picked}
        aria-label={`${token}: ${props["data-label"] ?? ""}`}
        title={live ? action : undefined}
        disabled={!live}
        onMouseDown={(event) => event.preventDefault()}
        onClick={toggle}
        className={`mt-1 ${BOX} ${
          live
            ? `active:scale-96 ${picked ? BOX_TICKED : "border-content/35 group-hover/option:border-content/60"}`
            : picked
              ? "border-transparent bg-content/20 text-content/80"
              : "border-content/20"
        }`}
      >
        {picked ? <Check size={12} strokeWidth={2.5} aria-hidden="true" /> : null}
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
      className={`reply-check mr-2 align-[-3px] active:scale-96 ${BOX} ${
        checked ? BOX_TICKED : "border-content/35 hover:border-content/60"
      }`}
    >
      {checked ? <Check size={12} strokeWidth={2.5} aria-hidden="true" /> : null}
    </button>
  );
}
