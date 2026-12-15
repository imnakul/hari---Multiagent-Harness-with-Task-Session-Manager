import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Resource } from "../model/resourceModel";
import type { ResourceLayout } from "../model/resourceSettings";
import { ResourceCard } from "./ResourceCard";

/** Cards drawn at first, and more each time the end comes near. */
export const PAGE_SIZE = 60;

const LAYOUT_CLASS: Record<ResourceLayout, string> = {
  // Masonry from CSS columns: no library, each card keeps its own height.
  masonry:
    "columns-1 gap-3 min-[520px]:columns-2 md:columns-3 xl:columns-4 2xl:columns-5",
  grid: "grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-3",
  list: "flex flex-col gap-0.5",
};

const COMPACT_CLASS: Record<ResourceLayout, string> = {
  masonry: "columns-2 gap-2 sm:columns-3 lg:columns-4",
  grid: "grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2",
  list: "flex flex-col gap-0.5",
};

/**
 * The cards in one of three layouts (fork, L-500). Long libraries draw
 * `PAGE_SIZE` at a time; a sentinel near the end asks for more.
 */
export function ResourceGrid({
  resources,
  layout,
  pick = false,
  compact = false,
  selected,
  onActivate,
}: {
  resources: readonly Resource[];
  layout: ResourceLayout;
  pick?: boolean;
  compact?: boolean;
  selected?: ReadonlySet<string>;
  onActivate: (resource: Resource) => void;
}): ReactNode {
  const [shown, setShown] = useState(PAGE_SIZE);
  const sentinel = useRef<HTMLDivElement>(null);

  // A new search or tab starts from the top again.
  useEffect(() => setShown(PAGE_SIZE), [resources]);

  useEffect(() => {
    const node = sentinel.current;
    if (
      !node ||
      shown >= resources.length ||
      typeof IntersectionObserver === "undefined"
    )
      return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting))
          setShown((count) => Math.min(resources.length, count + PAGE_SIZE));
      },
      { rootMargin: "600px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [resources.length, shown]);

  const visible = resources.slice(0, shown);
  return (
    <>
      <div
        role="list"
        aria-label="Resources"
        className={(compact ? COMPACT_CLASS : LAYOUT_CLASS)[layout]}
      >
        {visible.map((resource) => (
          <div
            key={resource.id}
            role="listitem"
            className={layout === "masonry" ? "break-inside-avoid" : "min-w-0"}
          >
            <ResourceCard
              resource={resource}
              layout={layout}
              pick={pick}
              compact={compact}
              selected={selected?.has(resource.id) ?? false}
              onActivate={onActivate}
            />
          </div>
        ))}
      </div>
      {shown < resources.length ? (
        <div ref={sentinel} aria-hidden className="h-px" />
      ) : null}
    </>
  );
}

/** Skeleton cards while the library loads, in the same layout. */
export function ResourceGridSkeleton({
  layout,
}: {
  layout: ResourceLayout;
}): ReactNode {
  const heights = [
    "h-48",
    "h-28",
    "h-40",
    "h-32",
    "h-52",
    "h-24",
    "h-36",
    "h-44",
  ];
  return (
    <div
      aria-busy="true"
      aria-label="Loading resources"
      className={LAYOUT_CLASS[layout]}
    >
      {heights.map((height, index) => (
        <div
          key={index}
          className={`${layout === "list" ? "h-12" : layout === "grid" ? "h-48" : height} mb-3 break-inside-avoid rounded-xl border border-content/10 bg-content/5 motion-safe:animate-pulse`}
        />
      ))}
    </div>
  );
}
