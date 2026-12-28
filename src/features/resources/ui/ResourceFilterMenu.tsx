import { useRef, useState, type ReactNode } from "react";
import { Popover } from "../../../shared/ui/Popover";
import { Toggle } from "../../../shared/ui/Toggle";
import { ListFilter } from "../../../shared/ui/icons";
import {
  activeFilterCount,
  NO_FILTERS,
  RESOURCE_TYPES,
  SOURCE_LABELS,
  TYPE_META,
  type ResourceFilters,
  type ResourceGroup,
  type ResourceSource,
  type ResourceType,
} from "../model/resourceModel";

function toggle<T>(list: readonly T[], value: T): T[] {
  return list.includes(value)
    ? list.filter((item) => item !== value)
    : [...list, value];
}

function Chip({
  on,
  label,
  count,
  onClick,
}: {
  on: boolean;
  label: string;
  count?: number;
  onClick: () => void;
}): ReactNode {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`rounded-md border px-2 py-1 text-[12px] outline-none transition-[background-color,border-color,color,transform] duration-150 focus-visible:ring-1 focus-visible:ring-accent active:scale-96 ${
        on
          ? "border-accent/50 bg-accent/15 text-content"
          : "border-content/10 bg-content/5 text-content/65 hover:border-content/20 hover:text-content"
      }`}
    >
      {label}
      {count !== undefined ? (
        <span className="ml-1 tabular-nums text-content/40">{count}</span>
      ) : null}
    </button>
  );
}

const SOURCES: readonly ResourceSource[] = [
  "page",
  "browser",
  "chat",
  "hotkey",
  "phone",
  "agent",
  "extension",
];

/** Filter beside search: exact types, tags, where it was saved from. */
export function ResourceFilterMenu({
  filters,
  onChange,
  group,
  tags,
}: {
  filters: ResourceFilters;
  onChange: (next: ResourceFilters) => void;
  group: ResourceGroup;
  tags: readonly { tag: string; count: number }[];
}): ReactNode {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const count = activeFilterCount(filters);
  const types = RESOURCE_TYPES.filter(
    (type: ResourceType) => group === "all" || TYPE_META[type].group === group,
  );
  return (
    <>
      <button
        ref={anchor}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className={`flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] outline-none transition-[background-color,border-color,color,transform] duration-150 focus-visible:ring-1 focus-visible:ring-accent active:scale-96 ${
          count || open
            ? "border-accent/40 bg-accent/10 text-content"
            : "border-content/10 bg-content/5 text-content/70 hover:text-content"
        }`}
      >
        <ListFilter aria-hidden className="size-3.5" strokeWidth={1.75} />
        Filter
        {count ? (
          <span className="grid min-w-4 place-items-center rounded-full bg-accent px-1 text-[10px] tabular-nums text-white">
            {count}
          </span>
        ) : null}
      </button>
      {open ? (
        <Popover
          anchor={anchor}
          side="bottom"
          align="start"
          width={340}
          firm
          onDismiss={() => setOpen(false)}
          className="flex flex-col gap-3 p-3"
        >
          <section aria-label="Types">
            <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wide text-content/40">
              Type
            </p>
            <div className="flex flex-wrap gap-1.5">
              {types.map((type) => (
                <Chip
                  key={type}
                  on={filters.types.includes(type)}
                  label={TYPE_META[type].plural}
                  onClick={() =>
                    onChange({ ...filters, types: toggle(filters.types, type) })
                  }
                />
              ))}
            </div>
          </section>
          {tags.length ? (
            <section aria-label="Tags">
              <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wide text-content/40">
                Tags
              </p>
              <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                {tags.slice(0, 30).map(({ tag, count: uses }) => (
                  <Chip
                    key={tag}
                    on={filters.tags.includes(tag)}
                    label={`#${tag}`}
                    count={uses}
                    onClick={() =>
                      onChange({ ...filters, tags: toggle(filters.tags, tag) })
                    }
                  />
                ))}
              </div>
            </section>
          ) : null}
          <section aria-label="Saved from">
            <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wide text-content/40">
              Saved from
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SOURCES.map((source) => (
                <Chip
                  key={source}
                  on={filters.sources.includes(source)}
                  label={SOURCE_LABELS[source]}
                  onClick={() =>
                    onChange({
                      ...filters,
                      sources: toggle(filters.sources, source),
                    })
                  }
                />
              ))}
            </div>
          </section>
          <div className="flex items-center justify-between gap-3 border-t border-content/10 pt-3">
            <span className="text-[12px] text-content/70">
              Not analysed yet
            </span>
            <Toggle
              label="Only items not analysed yet"
              on={filters.notAnalysed === true}
              onChange={(notAnalysed) => onChange({ ...filters, notAnalysed })}
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[12px] text-content/70">
              Not fetched yet
            </span>
            <Toggle
              label="Only links whose page or video isn’t saved yet"
              on={filters.notFetched === true}
              onChange={(notFetched) => onChange({ ...filters, notFetched })}
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[12px] text-content/70">
              Hide glossary terms and bookmarks
            </span>
            <Toggle
              label="Hide linked items"
              on={filters.hideLinked}
              onChange={(hideLinked) => onChange({ ...filters, hideLinked })}
            />
          </div>
          {count ? (
            <button
              type="button"
              onClick={() => onChange(NO_FILTERS)}
              className="self-start text-[12px] text-content/55 underline-offset-2 hover:text-content hover:underline"
            >
              Clear filters
            </button>
          ) : null}
        </Popover>
      ) : null}
    </>
  );
}
