import {
  Children,
  createContext,
  isValidElement,
  useEffect,
  useRef,
  useState,
  type JSX,
  type ReactNode,
} from "react";
import { ChevronDown, Layers } from "../../shared/ui/icons";
import { RevealHeight } from "../../shared/ui/RevealHeight";
import { useSidebarNavLayout } from "./sidebarNavLayout";

/**
 * How a `RailAction` draws inside a `SidebarNavGroup`: a labelled row or an
 * icon tile for the grid.
 */
export type RailActionLook = "row" | "tile";
export const RailActionLookContext = createContext<RailActionLook>("row");

/** How long the pointer can be away before the folded group closes again. */
const CLOSE_DELAY_MS = 140;

const GRID =
  "grid gap-1 [grid-template-columns:repeat(auto-fill,minmax(2.25rem,1fr))]";

/**
 * Fork (L-470): the sidebar's top items (Inbox, Notes, Activity, …), as a list
 * or an icon grid whose columns follow the sidebar's width. Folded, they are
 * one "More" row (with a dot when an item has news); hovering it, focusing it
 * or clicking it opens the full list in place under it (L-472), pushing the
 * sections below down.
 */
export function SidebarNavGroup({
  children,
}: {
  children: ReactNode;
}): JSX.Element {
  const { grid, collapsed } = useSidebarNavLayout();
  const items = (
    <RailActionLookContext.Provider value={grid ? "tile" : "row"}>
      <div className={grid ? GRID : "flex flex-col gap-px"}>{children}</div>
    </RailActionLookContext.Provider>
  );
  if (!collapsed) return items;
  return <FoldedNavGroup items={items} {...summarize(children)} />;
}

type ItemFlags = {
  dot?: unknown;
  badge?: unknown;
  active?: unknown;
  children?: ReactNode;
};

/** Whether any item (looking through fragments) is active or has news. */
function summarize(children: ReactNode): { active: boolean; unread: boolean } {
  let active = false;
  let unread = false;
  const visit = (nodes: ReactNode): void => {
    Children.forEach(nodes, (node) => {
      if (!isValidElement<ItemFlags>(node)) return;
      const { dot, badge, children: inner } = node.props;
      if (node.props.active === true) active = true;
      if (dot === true || (typeof badge === "number" && badge > 0))
        unread = true;
      if (inner != null) visit(inner);
    });
  };
  visit(children);
  return { active, unread };
}

function FoldedNavGroup({
  items,
  active,
  unread,
}: {
  items: ReactNode;
  active: boolean;
  unread: boolean;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const closeTimer = useRef<number | undefined>(undefined);
  const box = useRef<HTMLDivElement>(null);
  const cancelClose = () => window.clearTimeout(closeTimer.current);
  const show = () => {
    cancelClose();
    setOpen(true);
  };
  const hideSoon = () => {
    cancelClose();
    closeTimer.current = window.setTimeout(
      () => setOpen(false),
      CLOSE_DELAY_MS,
    );
  };
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);
  return (
    <div
      ref={box}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") show();
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") hideSoon();
      }}
      onBlur={(event) => {
        if (!box.current?.contains(event.relatedTarget as Node | null))
          setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.stopPropagation();
        setOpen(false);
        box.current
          ?.querySelector<HTMLButtonElement>("[data-nav-fold]")
          ?.focus();
      }}
      // An item's click closes it, as a menu would.
      onClickCapture={(event) => {
        if (!(event.target as HTMLElement).closest("[data-nav-fold]"))
          setOpen(false);
      }}
    >
      <button
        type="button"
        data-nav-fold
        aria-expanded={open}
        aria-label={unread ? "More, has news" : "More"}
        onClick={() => (open ? setOpen(false) : show())}
        className={`flex h-8 w-full items-center gap-2 rounded-md px-2 hover:bg-content/10 hover:text-content ${
          active ? "bg-selection text-content" : "text-content/70"
        }`}
      >
        <Layers
          aria-hidden
          className="size-4 shrink-0 opacity-70"
          strokeWidth={1.75}
        />
        <span className="min-w-0 flex-1 truncate text-left text-sm font-medium leading-tight">
          More
        </span>
        {unread ? (
          <span
            aria-hidden
            className="size-2 shrink-0 rounded-full bg-accent"
          />
        ) : null}
        <ChevronDown
          aria-hidden
          className={`size-3.5 shrink-0 text-content/50 transition-transform duration-200 motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
          strokeWidth={1.75}
        />
      </button>
      {/* Opens in place under the row, pushing the sidebar down, rather than
          over what follows. */}
      <RevealHeight open={open}>
        <div className="pt-1">{items}</div>
      </RevealHeight>
    </div>
  );
}
