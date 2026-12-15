import type { ReactNode } from "react";
import {
  BookOpen,
  Bookmark,
  Clock,
  Folder,
  MessageSquare,
} from "../../../shared/ui/icons";
import { SharedHoverHighlight } from "../../sessions/ui/SharedHoverHighlight";
import type { SuggestionSource } from "../model/autocomplete";
import { ShortcutChip } from "./PromptModeMenu";
import type { PromptAutocomplete } from "./usePromptAutocomplete";

const SOURCE: Record<SuggestionSource, { icon: typeof Clock; label: string }> =
  {
    history: { icon: Clock, label: "From a prompt you sent" },
    saved: { icon: Bookmark, label: "From a saved prompt" },
    glossary: { icon: BookOpen, label: "From the project glossary" },
    file: { icon: Folder, label: "A file in this project" },
    chat: { icon: MessageSquare, label: "From this chat" },
  };

/** The typed end of the current line, short enough to sit before the completion. */
function typedTail(text: string): string {
  const line = text.slice(text.lastIndexOf("\n") + 1);
  return line.length > 48 ? `…${line.slice(-47)}` : line;
}

/**
 * Suggestions above the composer (fork, L-528), after a short pause. Same
 * glass card and gliding hover as the `!` saved-prompt menu.
 *
 * Hover only glides the marker; it does not pick the row (L-539). Picking
 * changes the ghost text in the box, which can re-wrap and grow the box, so
 * the list moved under a still pointer and the hover jumped from row to row.
 * Alt+↑↓ picks; a click accepts the clicked row.
 */
export function AutocompleteList({
  state,
}: {
  state: PromptAutocomplete;
}): ReactNode {
  if (!state.listOpen) return null;
  const tail = typedTail(state.text);
  return (
    <div
      data-autocomplete-list
      className="popover-open pointer-events-auto relative overflow-hidden rounded-lg border border-content/10 bg-content/5 backdrop-blur-xl [--popover-lift:4px] [transform-origin:0%_100%]"
    >
      <SharedHoverHighlight />
      <p className="px-3 pb-0.5 pt-2 text-[10px] font-medium uppercase tracking-wide text-content/40">
        Suggestions
        <span className="ml-1.5 normal-case tracking-normal text-content/30">
          Tab accepts · Alt+↑↓ to pick · Esc hides
        </span>
      </p>
      <div
        role="listbox"
        aria-label="Autocomplete suggestions"
        className="px-1 pb-1"
      >
        {state.suggestions.map((suggestion, index) => {
          const highlighted = index === state.active;
          const { icon: Icon, label } = SOURCE[suggestion.source];
          return (
            <button
              key={`${suggestion.source}-${suggestion.completion}`}
              type="button"
              role="option"
              aria-selected={highlighted}
              tabIndex={-1}
              title={label}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => state.accept(index)}
              className={`flex h-8 w-full min-w-0 items-center gap-2 rounded-md px-2 text-left text-[13px] transition-[background-color] duration-150 ${
                highlighted ? "bg-content/10" : ""
              }`}
            >
              <Icon
                aria-label={label}
                className="size-3.5 shrink-0 text-content/45"
                strokeWidth={1.7}
              />
              <span className="min-w-0 flex-1 truncate">
                <span className="text-content/55">{tail}</span>
                <span className="font-semibold text-content">
                  {suggestion.completion}
                </span>
              </span>
              {/* Always laid out, so picking a row never changes its height. */}
              <span
                aria-hidden={!highlighted}
                className={highlighted ? "" : "invisible"}
              >
                <ShortcutChip label="Tab" />
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
