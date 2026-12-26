import { Fragment, type ReactNode } from "react";
import { MessageSquare, Sparkles } from "../../../shared/ui/icons";
import { ShortcutChip } from "./PromptModeMenu";
import {
  SUGGESTION_ICON,
  SUGGESTION_ROW,
  SuggestionsCard,
} from "./SuggestionsCard";
import type { ReplySuggestions } from "./useReplySuggestions";

const SOURCE_LABEL = {
  reply: "From the reply",
  ai: "Suggested by AI",
} as const;

/**
 * A group's label (L-551): "From the reply" for what the agent's reply offers,
 * "Suggested by AI" (accent sparkles) for what the helper wrote.
 */
function GroupLabel({
  source,
  divided,
}: {
  source: keyof typeof SOURCE_LABEL;
  divided: boolean;
}): ReactNode {
  return (
    <div
      role="presentation"
      className={`flex items-center gap-1.5 px-2 pb-0.5 pt-1.5 text-[11px] text-content/45 ${
        divided ? "mt-1 border-t border-content/8" : ""
      }`}
    >
      {source === "ai" ? (
        <Sparkles aria-hidden className="size-3 shrink-0 text-accent" strokeWidth={1.7} />
      ) : (
        <MessageSquare aria-hidden className="size-3 shrink-0" strokeWidth={1.7} />
      )}
      {SOURCE_LABEL[source]}
    </div>
  );
}

/** The AI row icon: the shared size, in the accent colour. */
const AI_ICON = "size-3.5 shrink-0 text-accent/75";

/** A picked row fades, blurs and shrinks a little as it leaves (transform and opacity only). */
const DISSOLVE =
  "transition-[opacity,filter,transform] duration-200 ease-out motion-reduce:transition-none";

/**
 * Suggested replies (fork, L-544) in the same card as typing suggestions
 * (L-528). Clicking a message adds it to the composer and the row dissolves.
 * Lettered options are clicked in the reply itself (L-573), not here.
 * Nothing is sent until Enter. L-551: at most 3 messages, best first, in two
 * labelled groups so reply lines and AI lines are easy to tell apart.
 */
export function ReplySuggestionList({
  state,
}: {
  state: ReplySuggestions;
}): ReactNode {
  if (!state.visible) return null;
  return (
    <SuggestionsCard
      title="Suggested replies"
      hint="Click to add · Tab adds · Alt+↑↓ to pick · Ctrl+Z takes back · Esc hides"
      collapsedHint={`${state.items.length || "…"} ready · click or Alt+↑ to show`}
      role="group"
      label="Suggested replies"
      collapsed={state.collapsed}
      onToggle={state.toggleCollapsed}
    >
      {state.items.map((item, index) => {
        const highlighted = index === state.active;
        const group = item.source;
        const before = index > 0 ? state.items[index - 1]!.source : null;
        const label =
          group !== before ? (
            <GroupLabel source={group} divided={before !== null} />
          ) : null;
        const leaving = state.leaving.has(item.text);
        const ai = item.source === "ai";
        const Icon = ai ? Sparkles : MessageSquare;
        const source = SOURCE_LABEL[item.source];
        return (
          <Fragment key={`m-${item.text}`}>
          {label}
          <button
            type="button"
            tabIndex={-1}
            data-shared-hover-item
            disabled={leaving}
            title={`${item.text} (${source.toLowerCase()})`}
            aria-label={`Add to message: ${item.text}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => state.pickMessage(item.text)}
            className={`${SUGGESTION_ROW} ${DISSOLVE} ${
              highlighted && !leaving ? "bg-content/10" : ""
            } ${leaving ? "pointer-events-none scale-[0.97] opacity-0 blur-[2px]" : ""}`}
          >
            <Icon
              aria-label={source}
              className={ai ? AI_ICON : SUGGESTION_ICON}
              strokeWidth={1.7}
            />
            <span className="min-w-0 flex-1 truncate text-content">
              {item.text}
            </span>
            <span
              aria-hidden={!highlighted}
              className={highlighted ? "" : "invisible"}
            >
              <ShortcutChip label="Tab" />
            </span>
          </button>
          </Fragment>
        );
      })}
      {state.loading && !state.items.some((item) => item.source === "ai") ? (
        <GroupLabel source="ai" divided={state.items.length > 0} />
      ) : null}
      {state.loading ? (
        <div role="status" className={`${SUGGESTION_ROW} text-content/45`}>
          <Sparkles
            aria-hidden
            className={`${SUGGESTION_ICON} animate-pulse motion-reduce:animate-none`}
            strokeWidth={1.7}
          />
          <span className="min-w-0 flex-1 truncate">
            Writing suggestions…
          </span>
        </div>
      ) : null}
    </SuggestionsCard>
  );
}
