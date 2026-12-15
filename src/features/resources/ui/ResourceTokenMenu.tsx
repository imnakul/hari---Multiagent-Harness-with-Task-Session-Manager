import { useLayoutEffect, useRef, type ReactNode } from "react";
import { SharedHoverHighlight } from "../../sessions/ui/SharedHoverHighlight";
import { Library } from "../../../shared/ui/icons";
import { hostOf, TYPE_META } from "../model/resourceModel";
import { coverOf, TYPE_ICON } from "./ResourceCard";
import type { ResourceTokenMenuState } from "./useResourceTokenMenu";

/**
 * The `~` list above the composer (fork, L-530), styled like the `!` and `#`
 * lists: a thumbnail or icon, the title, the type and site. Enter attaches.
 */
export function ResourceTokenMenu({
  state,
  onBrowse,
}: {
  state: ResourceTokenMenuState;
  onBrowse?: () => void;
}): ReactNode {
  const activeRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    activeRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [state.active, state.query]);

  if (!state.open) return null;
  return (
    <div
      data-resource-token-menu
      className="relative overflow-hidden rounded-lg border border-content/10 bg-content/5 backdrop-blur-xl"
    >
      <SharedHoverHighlight />
      <p className="px-3 pb-0.5 pt-2 text-[10px] font-medium uppercase tracking-wide text-content/40">
        Resources · Enter attaches
      </p>
      <div
        role="listbox"
        aria-label="Resources"
        className="max-h-[min(280px,40vh)] overflow-y-auto overscroll-none px-1 pb-1"
      >
        {state.matches.map((resource, index) => {
          const highlighted = index === state.active;
          const cover = coverOf(resource);
          const Icon = TYPE_ICON[resource.type];
          return (
            <button
              key={resource.id}
              ref={highlighted ? activeRef : undefined}
              type="button"
              role="option"
              aria-selected={highlighted}
              tabIndex={-1}
              data-shared-hover-item
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => state.setActive(index)}
              onClick={() => state.pick(resource)}
              className={`relative z-10 flex w-full min-w-0 items-center gap-2.5 rounded-md px-2 py-1.5 text-left ${
                highlighted ? "bg-content/10" : ""
              }`}
            >
              <span className="grid size-7 shrink-0 place-items-center overflow-hidden rounded-md border border-content/10 bg-content/5 text-content/55">
                {cover?.kind === "image" ? (
                  <img
                    src={cover.src}
                    alt=""
                    loading="lazy"
                    className="size-full object-cover"
                  />
                ) : resource.favicon ? (
                  <img
                    src={resource.favicon}
                    alt=""
                    className="size-3.5 rounded-sm"
                  />
                ) : (
                  <Icon aria-hidden className="size-3.5" strokeWidth={1.7} />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] text-content">
                  {resource.title}
                </span>
                <span className="block truncate text-[11px] text-content/45">
                  {[TYPE_META[resource.type].label, hostOf(resource.url)]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {onBrowse ? (
        <button
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={onBrowse}
          className="flex w-full items-center gap-2 border-t border-content/10 px-3 py-2 text-left text-[12px] text-content/60 hover:bg-content/5 hover:text-content"
        >
          <Library aria-hidden className="size-3.5" strokeWidth={1.7} />
          Browse all resources…
        </button>
      ) : null}
    </div>
  );
}
