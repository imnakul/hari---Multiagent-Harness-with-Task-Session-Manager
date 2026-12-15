import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  SegmentedSwitch,
  type SegmentedOption,
} from "../../../shared/ui/SegmentedSwitch";
import {
  Library,
  LoaderCircle,
  Paperclip,
  Search,
  X,
} from "../../../shared/ui/icons";
import {
  inGroup,
  RESOURCE_GROUPS,
  searchResources,
  type Resource,
  type ResourceGroup,
} from "../model/resourceModel";
import { allResources, useResources } from "../model/resourceStore";
import { openResources } from "../model/resourceNotice";
import { ResourceGrid } from "./ResourceGrid";

/**
 * The Resources panel joined to the composer (fork, L-501): tabs and search
 * in one row, the library below (thumbnails for visuals, cards for text,
 * prompts and terms). Click to tick; **Attach (N items)** adds them as chips
 * with their notes. Esc closes.
 */
export function ResourcePickerPanel({
  onAttach,
  onClose,
}: {
  onAttach: (resources: Resource[]) => Promise<void> | void;
  onClose: () => void;
}): ReactNode {
  const library = useResources(true);
  const [group, setGroup] = useState<ResourceGroup>("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const all = useMemo(() => allResources(library), [library]);
  const results = useMemo(
    () => searchResources(all, query, group),
    [all, query, group],
  );
  const groups = useMemo<SegmentedOption<ResourceGroup>[]>(
    () =>
      RESOURCE_GROUPS.map(({ id, label }) => ({
        id,
        label,
        count: all.filter((resource) => inGroup(resource, id)).length,
      })),
    [all],
  );
  const picked = useMemo(
    () =>
      selected
        .map((id) => all.find((resource) => resource.id === id))
        .filter((r): r is Resource => !!r),
    [all, selected],
  );

  useEffect(() => {
    search.current?.focus({ preventScroll: true });
  }, []);

  // Esc closes; a click outside the panel and the composer closes too.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current();
    };
    const onPointer = (event: PointerEvent): void => {
      const target = event.target as Node | null;
      if (!target || panel.current?.contains(target)) return;
      if (
        (target as Element).closest?.(
          "[data-composer], [data-dialog-popover], [role=dialog]",
        )
      )
        return;
      onCloseRef.current();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onPointer, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onPointer, true);
    };
  }, []);

  const toggle = (resource: Resource): void =>
    setSelected((current) =>
      current.includes(resource.id)
        ? current.filter((id) => id !== resource.id)
        : [...current, resource.id],
    );

  const attach = async (): Promise<void> => {
    if (!picked.length || busy) return;
    setBusy(true);
    try {
      await onAttach(picked);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const count = picked.length;
  return (
    <div
      ref={panel}
      role="dialog"
      aria-label="Attach resources"
      data-resource-picker
      className="popover-open pointer-events-auto relative flex max-h-[min(460px,60vh)] flex-col overflow-hidden rounded-xl border border-content/10 bg-content/5 shadow-xl backdrop-blur-xl [--popover-lift:6px] [transform-origin:50%_100%]"
    >
      <div className="flex shrink-0 items-center gap-2 border-b border-content/10 px-2.5 py-2">
        <div className="min-w-0 shrink overflow-x-auto">
          <SegmentedSwitch
            ariaLabel="Resource groups"
            size="sm"
            options={groups}
            value={group}
            onChange={setGroup}
          />
        </div>
        <label className="relative flex h-7 min-w-[120px] flex-1 items-center">
          <Search
            aria-hidden
            className="pointer-events-none absolute left-2 size-3.5 text-content/40"
          />
          <input
            ref={search}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && count) {
                event.preventDefault();
                void attach();
              }
            }}
            placeholder="Search resources"
            aria-label="Search resources"
            className="h-7 w-full min-w-0 rounded-md border border-content/10 bg-content/5 pl-7 pr-2 text-[12px] text-content outline-none placeholder:text-content/35 focus:border-content/25"
          />
        </label>
        <button
          type="button"
          aria-label="Close resources"
          onClick={onClose}
          className="grid size-7 shrink-0 place-items-center rounded-md text-content/50 transition-[background-color,transform] duration-150 hover:bg-content/10 hover:text-content active:scale-96"
        >
          <X aria-hidden className="size-3.5" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2.5">
        {library.status !== "ready" ? (
          <div
            className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2"
            aria-busy="true"
          >
            {Array.from({ length: 6 }, (_, index) => (
              <div
                key={index}
                className="h-32 rounded-xl border border-content/10 bg-content/5 motion-safe:animate-pulse"
              />
            ))}
          </div>
        ) : all.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center">
            <Library
              aria-hidden
              className="size-6 text-content/30"
              strokeWidth={1.5}
            />
            <p className="text-[12px] text-content/55">Nothing saved yet.</p>
            <button
              type="button"
              onClick={() => {
                openResources();
                onClose();
              }}
              className="text-[12px] text-content/70 underline-offset-2 hover:text-content hover:underline"
            >
              Open Resources
            </button>
          </div>
        ) : results.length === 0 ? (
          <p className="py-8 text-center text-[12px] text-content/50">
            Nothing matches.
          </p>
        ) : (
          <ResourceGrid
            resources={results}
            layout="grid"
            pick
            compact
            selected={new Set(selected)}
            onActivate={toggle}
          />
        )}
      </div>
      {count ? (
        <div className="popover-open flex h-11 shrink-0 items-center gap-2 border-t border-content/10 px-2.5 [--popover-lift:4px]">
          <span className="text-[12px] tabular-nums text-content/60">
            {count} selected
          </span>
          <button
            type="button"
            onClick={() => setSelected([])}
            className="text-[12px] text-content/50 underline-offset-2 hover:text-content hover:underline"
          >
            Clear
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void attach()}
            className="ml-auto flex h-7 items-center gap-1.5 rounded-md bg-accent px-3 text-[12px] font-medium text-white transition-[transform,opacity] duration-150 active:scale-96 disabled:opacity-40"
          >
            {busy ? (
              <LoaderCircle
                aria-hidden
                className="size-3.5 motion-safe:animate-spin"
              />
            ) : (
              <Paperclip aria-hidden className="size-3.5" />
            )}
            Attach ({count} {count === 1 ? "item" : "items"})
          </button>
        </div>
      ) : null}
    </div>
  );
}
