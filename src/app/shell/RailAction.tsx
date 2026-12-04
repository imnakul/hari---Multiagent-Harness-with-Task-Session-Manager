import { useContext, type ReactNode } from "react";
import type { IconComponent } from "../../shared/ui/icons";
import { RailActionLookContext } from "./SidebarNavGroup";

type Props = {
  label: string;
  icon: IconComponent;
  onClick?: () => void;
  onOpenContextMenu?: (x: number, y: number) => void;
  active?: boolean;
  badge?: number;
  dot?: boolean;
  shortcut?: string;
  ariaLabel?: string;
  /** Right-aligned extra content, e.g. live counts. Shown before a shortcut. */
  trailing?: ReactNode;
};

export function RailAction({
  label,
  icon: Icon,
  onClick,
  onOpenContextMenu,
  active = false,
  badge,
  dot = false,
  shortcut,
  ariaLabel,
  trailing,
}: Props) {
  // Fork (L-470): inside the sidebar's top items, as a row or a grid tile.
  const look = useContext(RailActionLookContext);
  const tile = look === "tile";
  return (
    <button
      type="button"
      title={tile ? label : undefined}
      data-shared-hover-item
      data-shared-hover-preserve={active ? "" : undefined}
      onClick={onClick}
      onContextMenu={
        onOpenContextMenu
          ? (event) => {
              event.preventDefault();
              event.stopPropagation();
              event.currentTarget.focus();
              onOpenContextMenu(event.clientX, event.clientY);
            }
          : undefined
      }
      onKeyDown={
        onOpenContextMenu
          ? (event) => {
              if (
                event.key !== "ContextMenu" &&
                !(event.shiftKey && event.key === "F10")
              )
                return;
              event.preventDefault();
              event.stopPropagation();
              event.currentTarget.focus();
              const rect = event.currentTarget.getBoundingClientRect();
              onOpenContextMenu(rect.left, rect.bottom);
            }
          : undefined
      }
      disabled={!onClick}
      aria-label={ariaLabel ?? label}
      className={`relative flex w-full items-center rounded-md h-8 ${
        tile ? "justify-center" : "gap-2 px-2 text-left"
      } ${
        active
          ? "bg-selection text-content"
          : "text-content/50 hover:bg-content/10 hover:text-content"
      } disabled:cursor-default disabled:opacity-40`}
    >
      {tile ? (
        <>
          <Icon className="size-4 shrink-0 opacity-70" strokeWidth={1.75} />
          {badge != null ? (
            <span
              aria-hidden
              className="absolute right-0.5 top-0.5 grid min-w-3.5 place-items-center rounded-full bg-accent px-0.5 text-[9px] font-semibold leading-none text-white tabular-nums"
            >
              {badge > 99 ? "99+" : badge}
            </span>
          ) : dot ? (
            <span
              aria-hidden
              className="absolute right-1 top-1 size-1.5 rounded-full bg-accent"
            />
          ) : null}
        </>
      ) : (
        <>
          {badge != null ? (
            <span
              aria-hidden
              className="absolute left-1 top-1/2 grid min-w-4 -translate-y-1/2 place-items-center rounded-full bg-accent px-1 text-[10px] font-semibold leading-none text-white tabular-nums"
            >
              {badge > 99 ? "99+" : badge}
            </span>
          ) : null}
          <Icon
            className={`size-4 shrink-0 opacity-70 ${badge != null ? "ml-4" : ""}`}
            strokeWidth={1.75}
          />
          <span className="min-w-0 flex-1 truncate text-sm font-medium leading-tight">
            {label}
          </span>
          {trailing}
          {dot ? (
            <span
              aria-hidden
              className="size-2 shrink-0 rounded-full bg-accent"
            />
          ) : shortcut ? (
            <span aria-hidden className="shrink-0 text-[11px] text-content/40">
              {shortcut}
            </span>
          ) : null}
        </>
      )}
    </button>
  );
}

export function RailSearch({
  label,
  icon: Icon,
  onClick,
  active = false,
  shortcut,
  ariaLabel,
}: {
  label: string;
  icon: IconComponent;
  onClick?: () => void;
  active?: boolean;
  shortcut?: string;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      data-shared-hover-item
      data-shared-hover-preserve={active ? "" : undefined}
      onClick={onClick}
      disabled={!onClick}
      aria-label={ariaLabel ?? label}
      className={`relative flex w-full items-center gap-2 rounded-md border border-content/8 px-1.5 shadow-sm h-8 text-left ${
        active
          ? "bg-selection text-content"
          : "text-content/50 hover:bg-content/10 hover:text-content"
      } disabled:cursor-default disabled:opacity-40`}
    >
      <Icon className="size-4 shrink-0 opacity-70" strokeWidth={1.75} />
      <span className="min-w-0 flex-1 truncate text-sm font-medium leading-tight">
        {label}
      </span>
      {shortcut ? (
        <span aria-hidden className="shrink-0 text-[11px] text-content/40">
          {shortcut}
        </span>
      ) : null}
    </button>
  );
}
