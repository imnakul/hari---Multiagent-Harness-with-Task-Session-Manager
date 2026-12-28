import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from "react";
import { OverlayNav } from "../../../app/shell/TitleBar";
import { WindowControls } from "../../../app/shell/WindowControls";
import { IS_MAC } from "../../../platform/tauri/platform";
import {
  SegmentedSwitch,
  type SegmentedOption,
} from "../../../shared/ui/SegmentedSwitch";
import {
  SearchableSelect,
  type SearchableSelectOption,
} from "../../../shared/ui/SearchableSelect";
import {
  LayoutGrid,
  LayoutList,
  LayoutMasonry,
  Library,
  Plus,
  RefreshCw,
  Search,
  X,
} from "../../../shared/ui/icons";
import {
  inGroup,
  NO_FILTERS,
  RESOURCE_GROUPS,
  searchResources,
  tagCounts,
  type Resource,
  type ResourceFilters,
  type ResourceGroup,
} from "../model/resourceModel";
import {
  takePendingResource,
  OPEN_RESOURCES_EVENT,
} from "../model/resourceNotice";
import { saveBlob, saveText } from "../model/resourceSave";
import {
  updateResourceSettings,
  useResourceSettings,
  type ResourceLayout,
} from "../model/resourceSettings";
import {
  allResources,
  loadResources,
  useResources,
} from "../model/resourceStore";
import { NewResourceModal } from "./NewResourceModal";
import {
  AnalyseButton,
  AnalyseSelectionBar,
  analysableIds,
} from "./ResourceAnalyseControls";
import { quickComposerShortcutLabel } from "../../quick-composer/model/quickComposerShortcut";
import { ResourceDetail } from "./ResourceDetail";
import { FetchButton } from "./ResourceFetchButton";
import { ResourceFilterMenu } from "./ResourceFilterMenu";
import { ResourceGrid, ResourceGridSkeleton } from "./ResourceGrid";
import { ResourceSyncButton } from "./ResourceSyncButton";

const LAYOUTS: readonly SegmentedOption<ResourceLayout>[] = [
  { id: "masonry", label: "Masonry", icon: LayoutMasonry, iconOnly: true },
  { id: "grid", label: "Grid", icon: LayoutGrid, iconOnly: true },
  { id: "list", label: "List", icon: LayoutList, iconOnly: true },
];

/** Typing in a field keeps its keys; the page's shortcuts are for elsewhere. */
function typing(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
  );
}

/**
 * The Resources tab (fork, L-529): New resource, search, the kind of item and
 * Filter on the left, the layout and sync on the right, and the library below. Drop or paste anything on the page to save it.
 */
export function ResourcesView({
  active = true,
  tabbed = false,
  besideRail = false,
  compactRail = false,
  onClose,
  onToggleSidebar,
  onOpenSettings,
}: {
  active?: boolean;
  tabbed?: boolean;
  besideRail?: boolean;
  compactRail?: boolean;
  onClose: () => void;
  onToggleSidebar?: () => void;
  onOpenSettings?: () => void;
}): ReactNode {
  const state = useResources(true);
  const settings = useResourceSettings();
  const [group, setGroup] = useState<ResourceGroup>("all");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<ResourceFilters>(NO_FILTERS);
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);
  // Fork (L-534): select mode for AI analysis.
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const searchRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const all = useMemo(() => allResources(state), [state]);
  const results = useMemo(
    () => searchResources(all, query, group, filters),
    [all, query, group, filters],
  );
  const tags = useMemo(() => tagCounts(all), [all]);
  const groupOptions = useMemo<SearchableSelectOption[]>(
    () =>
      RESOURCE_GROUPS.map(({ id, label }) => ({
        value: id,
        label: id === "all" ? "All types" : label,
        count: all.filter((resource) => inGroup(resource, id)).length,
      })),
    [all],
  );
  const pickGroup = (value: string): void => {
    const next = RESOURCE_GROUPS.find(({ id }) => id === value);
    if (next) setGroup(next.id);
  };
  const opened = openId
    ? (all.find((resource) => resource.id === openId) ?? null)
    : null;

  // "Show" from a toast, or a save elsewhere: open that item.
  useEffect(() => {
    if (!active) return;
    const pending = takePendingResource();
    if (pending) setOpenId(pending);
    const onOpen = (): void => {
      const id = takePendingResource();
      if (id) setOpenId(id);
    };
    window.addEventListener(OPEN_RESOURCES_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_RESOURCES_EVENT, onOpen);
  }, [active]);

  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || creating || openId) return;
      if (typing(event.target)) {
        if (
          event.key === "Escape" &&
          event.target === searchRef.current &&
          query
        ) {
          event.preventDefault();
          setQuery("");
        }
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "/") {
        event.preventDefault();
        searchRef.current?.focus();
      } else if (event.key === "n" || event.key === "N") {
        event.preventDefault();
        setCreating(true);
      } else if (event.key === "1" || event.key === "2" || event.key === "3") {
        updateResourceSettings({ layout: LAYOUTS[Number(event.key) - 1]!.id });
      } else if (event.key === "Escape") {
        event.preventDefault();
        if (selecting) setSelecting(false);
        else onCloseRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, creating, openId, query, selecting]);

  const startSelecting = (): void => {
    if (selecting) {
      setSelecting(false);
      return;
    }
    setSelected(new Set(analysableIds(results)));
    setSelecting(true);
  };

  const toggleSelected = (resource: Resource): void => {
    if (resource.linked || resource.dir === null) return;
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(resource.id)) next.delete(resource.id);
      else next.add(resource.id);
      return next;
    });
  };

  // Paste on the page (not in a field) saves the link, text or picture.
  useEffect(() => {
    if (!active) return;
    const onPaste = (event: ClipboardEvent): void => {
      if (typing(event.target) || creating || openId) return;
      const file = event.clipboardData?.files?.[0];
      const text = event.clipboardData?.getData("text/plain") ?? "";
      if (!file && !text.trim()) return;
      event.preventDefault();
      const save = file
        ? saveBlob(file, { source: "page" })
        : saveText(text, { source: "page" }).then((r) => r.resource);
      void save
        .then((resource) => setOpenId(resource.id))
        .catch((error: unknown) =>
          setDropError(error instanceof Error ? error.message : String(error)),
        );
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [active, creating, openId]);

  const onDrop = useCallback(
    async (event: DragEvent<HTMLDivElement>): Promise<void> => {
      event.preventDefault();
      setDragging(false);
      setDropError(null);
      const files = [...event.dataTransfer.files];
      const text =
        event.dataTransfer.getData("text/uri-list") ||
        event.dataTransfer.getData("text/plain");
      try {
        if (files.length) {
          for (const file of files) await saveBlob(file, { source: "page" });
        } else if (text.trim()) {
          await saveText(text.split("\n")[0]!.trim(), { source: "page" });
        }
      } catch (error) {
        setDropError(error instanceof Error ? error.message : String(error));
      }
    },
    [],
  );

  const empty = state.status === "ready" && all.length === 0;
  const noMatch =
    state.status === "ready" && all.length > 0 && results.length === 0;

  return (
    <div
      role="region"
      aria-label="Resources"
      data-app-resources
      className="relative flex min-h-0 min-w-0 flex-1 flex-col text-content"
      onDragOver={(event) => {
        if (
          ![...event.dataTransfer.types].some(
            (type) => type === "Files" || type.startsWith("text/"),
          )
        )
          return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null))
          return;
        setDragging(false);
      }}
      onDrop={(event) => void onDrop(event)}
    >
      {tabbed ? null : (
        <div
          data-app-view-header
          className="flex h-10 shrink-0 select-none items-center border-b border-stroke"
          data-tauri-drag-region="deep"
        >
          {IS_MAC && compactRail ? <div className="w-4 shrink-0" /> : null}
          {IS_MAC && !besideRail ? <div className="w-[78px] shrink-0" /> : null}
          {besideRail ? null : (
            <OverlayNav onBack={onClose} onToggleSidebar={onToggleSidebar} />
          )}
          <div className="flex min-w-0 flex-1 items-center gap-2 px-3 text-[13px]">
            <Library
              className="size-3.5 shrink-0 text-content/45"
              strokeWidth={1.75}
            />
            <span className="min-w-0 truncate text-content">Resources</span>
            <span className="text-[12px] tabular-nums text-content/40">
              {all.length || ""}
            </span>
          </div>
          {IS_MAC ? null : <WindowControls />}
        </div>
      )}

      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-stroke px-3 py-2">
        <div className="flex min-w-0 grow basis-md items-center gap-2">
          <button
            type="button"
            onClick={() => setCreating(true)}
            title="New resource (N)"
            className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 text-[12px] font-medium text-white outline-none transition-[transform,opacity] duration-150 hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent/50 active:scale-96"
          >
            <Plus aria-hidden className="size-3.5" strokeWidth={2} />
            <span className="hidden sm:inline">New resource</span>
          </button>
          <label className="relative flex h-8 min-w-0 flex-1 items-center sm:max-w-[280px]">
            <Search
              aria-hidden
              className="pointer-events-none absolute left-2.5 size-3.5 text-content/40"
            />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search resources  /"
              aria-label="Search resources"
              className="h-8 w-full min-w-0 rounded-lg border border-content/10 bg-content/5 pl-8 pr-7 text-[13px] text-content outline-none placeholder:text-content/35 focus:border-content/25"
            />
            {query ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery("")}
                className="absolute right-1.5 grid size-5 place-items-center rounded text-content/45 hover:text-content"
              >
                <X aria-hidden className="size-3" />
              </button>
            ) : null}
          </label>
          <SearchableSelect
            label="Type"
            value={group}
            options={groupOptions}
            onChange={pickGroup}
            variant="toolbar"
            searchable={false}
          />
          <ResourceFilterMenu
            filters={filters}
            onChange={setFilters}
            group={group}
            tags={tags}
          />
        </div>
        <div className="ml-auto flex items-center justify-end gap-2">
          <FetchButton resources={state.own} />
          <AnalyseButton selecting={selecting} onSelect={startSelecting} />
          <SegmentedSwitch
            ariaLabel="Layout"
            options={LAYOUTS}
            value={settings.layout}
            onChange={(layout) => updateResourceSettings({ layout })}
          />
          <ResourceSyncButton active={active} onOpenSettings={onOpenSettings} />
        </div>
      </div>

      {selecting ? (
        <AnalyseSelectionBar
          resources={results}
          selected={selected}
          onChange={setSelected}
          onDone={() => setSelecting(false)}
        />
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-6 pt-3 sm:px-4">
        {dropError ? (
          <p
            role="alert"
            className="mb-3 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-300"
          >
            {dropError}
          </p>
        ) : null}
        {state.status === "error" ? (
          <div className="mx-auto mt-16 flex max-w-sm flex-col items-center gap-3 text-center">
            <p className="text-[13px] text-content/75">
              The Resources folder could not be opened.
            </p>
            <p className="text-[12px] text-content/45">{state.error}</p>
            <button
              type="button"
              onClick={() => void loadResources(true)}
              className="flex h-8 items-center gap-1.5 rounded-lg border border-content/15 px-3 text-[12px] text-content/80 hover:bg-content/10"
            >
              <RefreshCw aria-hidden className="size-3.5" />
              Try again
            </button>
          </div>
        ) : state.status !== "ready" ? (
          <ResourceGridSkeleton layout={settings.layout} />
        ) : empty ? (
          <div className="mx-auto mt-16 flex max-w-md flex-col items-center gap-3 text-center">
            <Library
              aria-hidden
              className="size-8 text-content/30"
              strokeWidth={1.5}
            />
            <p className="text-[15px] font-medium text-content/85">
              Your library is empty
            </p>
            <p className="text-[13px] leading-relaxed text-content/50">
              Paste a link here, drop images or videos, or press N. From any
              app: copy something and press{" "}
              {quickComposerShortcutLabel(settings.captureShortcut)}. In the
              Browser and in chats, right-click → Save to Resources.
            </p>
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="mt-1 flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-[12px] font-medium text-white active:scale-96"
            >
              <Plus aria-hidden className="size-3.5" />
              New resource
            </button>
          </div>
        ) : noMatch ? (
          <div className="mx-auto mt-16 flex max-w-sm flex-col items-center gap-2 text-center">
            <p className="text-[13px] text-content/70">Nothing matches.</p>
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setFilters(NO_FILTERS);
                setGroup("all");
              }}
              className="text-[12px] text-content/55 underline-offset-2 hover:text-content hover:underline"
            >
              Clear search and filters
            </button>
          </div>
        ) : (
          <ResourceGrid
            resources={results}
            layout={settings.layout}
            pick={selecting}
            selected={selected}
            onActivate={(resource: Resource) =>
              selecting ? toggleSelected(resource) : setOpenId(resource.id)
            }
          />
        )}
      </div>

      {dragging ? (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-2 z-20 grid place-items-center rounded-2xl border-2 border-dashed border-accent/60 bg-accent/10 backdrop-blur-sm"
        >
          <p className="text-[14px] font-medium text-content">
            Drop to save to Resources
          </p>
        </div>
      ) : null}
      {creating ? (
        <NewResourceModal
          onClose={() => setCreating(false)}
          onSaved={(resource) => {
            setCreating(false);
            setOpenId(resource.id);
          }}
        />
      ) : null}
      {opened ? (
        <ResourceDetail
          key={opened.id}
          resource={opened}
          onClose={() => setOpenId(null)}
        />
      ) : null}
    </div>
  );
}
