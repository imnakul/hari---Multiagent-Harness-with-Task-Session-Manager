import type { ReactNode } from "react";
import { ListBullet, MessageSquare, Sparkles } from "../../../shared/ui/icons";
import { optionPick, type ReplyQuestion } from "../model/replySuggestions";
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

/** A picked row fades, blurs and shrinks a little as it leaves (transform and opacity only). */
const DISSOLVE =
  "transition-[opacity,filter,transform] duration-200 ease-out motion-reduce:transition-none";

function QuestionRow({
  question,
  highlighted,
  state,
}: {
  question: ReplyQuestion;
  highlighted: boolean;
  state: ReplySuggestions;
}): ReactNode {
  return (
    <div
      role="group"
      aria-label={`Question ${question.number}: ${question.text}`}
      className={`flex min-w-0 flex-col gap-1 rounded-md px-2 py-1.5 transition-[background-color] duration-150 ${
        highlighted ? "bg-content/10" : ""
      }`}
    >
      <div className="flex min-w-0 items-center gap-2 text-[12px]">
        <ListBullet aria-hidden className={SUGGESTION_ICON} strokeWidth={1.7} />
        <span className="min-w-0 flex-1 truncate text-content/60">
          <span className="font-medium tabular-nums text-content/80">
            {question.number}.
          </span>{" "}
          {question.text}
        </span>
      </div>
      <div className="flex flex-wrap gap-1 pl-5.5">
        {question.options.map((option) => {
          const pick = optionPick(question, option);
          const picked = state.isPicked(pick);
          const label = `${pick}: ${option.text}${option.recommended ? " (recommended)" : ""}`;
          return (
            <button
              key={option.letter}
              type="button"
              tabIndex={-1}
              data-shared-hover-item
              aria-pressed={picked}
              aria-label={label}
              title={label}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => state.pickOption(question, option.letter)}
              className={`flex h-6 max-w-56 min-w-0 items-center gap-1.5 rounded-md border px-1.5 text-[12px] transition-[background-color,border-color,color,transform] duration-150 active:scale-96 ${
                picked
                  ? "border-content/25 bg-content/15 text-content"
                  : "border-content/10 text-content/65"
              }`}
            >
              <span className="font-semibold tabular-nums">
                {option.letter}
              </span>
              <span className="min-w-0 truncate">{option.text}</span>
              {option.recommended ? (
                <span
                  aria-hidden
                  className="size-1.5 shrink-0 rounded-full bg-content/40"
                />
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Suggested replies (fork, L-544) in the same card as typing suggestions
 * (L-528). Clicking a message adds it to the composer and the row dissolves;
 * clicking an option pill adds "1A" (another pill on that question replaces it).
 * Nothing is sent until Enter.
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
        if (item.kind === "question")
          return (
            <QuestionRow
              key={`q-${item.number}`}
              question={item}
              highlighted={highlighted}
              state={state}
            />
          );
        const leaving = state.leaving.has(item.text);
        const Icon = item.source === "ai" ? Sparkles : MessageSquare;
        const label = SOURCE_LABEL[item.source];
        return (
          <button
            key={`m-${item.text}`}
            type="button"
            tabIndex={-1}
            data-shared-hover-item
            disabled={leaving}
            title={`${item.text} (${label.toLowerCase()})`}
            aria-label={`Add to message: ${item.text}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => state.pickMessage(item.text)}
            className={`${SUGGESTION_ROW} ${DISSOLVE} ${
              highlighted && !leaving ? "bg-content/10" : ""
            } ${leaving ? "pointer-events-none scale-[0.97] opacity-0 blur-[2px]" : ""}`}
          >
            <Icon
              aria-label={label}
              className={SUGGESTION_ICON}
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
        );
      })}
      {state.loading ? (
        <div role="status" className={`${SUGGESTION_ROW} text-content/45`}>
          <Sparkles
            aria-hidden
            className={`${SUGGESTION_ICON} animate-pulse motion-reduce:animate-none`}
            strokeWidth={1.7}
          />
          <span className="min-w-0 flex-1 truncate">
            Writing more suggestions…
          </span>
        </div>
      ) : null}
    </SuggestionsCard>
  );
}
