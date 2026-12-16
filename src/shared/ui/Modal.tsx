import { NativePopupHost } from "./NativePopupHost";
import { X } from "./icons";
import {
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { useLockOverscroll } from "../hooks/useLockOverscroll";
import { LAYER } from "../lib/layers";
import { GlassBackdrop } from "../../app/shell/GlassBackdrop";
import { InDialog } from "./Popover";

export type ModalSize = "sm" | "md" | "lg";

const WIDTH: Record<ModalSize, string> = {
  sm: "w-[min(420px,calc(100vw-24px))]",
  md: "w-[min(560px,calc(100vw-24px))]",
  lg: "w-[min(880px,calc(100vw-24px))]",
};

const TOP: Record<ModalSize, string> = {
  sm: "top-[22%]",
  md: "top-[10%]",
  lg: "top-[8%]",
};

type Props = {
  onClose: () => void;
  /** Embedded terminals need Escape for native menus. The close button remains available. */
  closeOnEscape?: boolean;
  title: string;
  description?: string;
  size?: ModalSize;
  /** Keeps the accessible title while letting focused content own the visual hierarchy. */
  minimalHeader?: boolean;
  /** Drops the close button; Escape and clicking outside still close. */
  hideClose?: boolean;
  /** Extra classes on the panel (fixed height, etc). */
  className?: string;
  /** Keep taller dialogs inside the viewport, scrolling their content. */
  fitViewport?: boolean;
  /**
   * "composer": the floating Quick Composer's lighter glass (its tint, a light
   * scrim) for composer-like dialogs; "panel": the Share panel’s clear glass,
   * a blur with almost no fill, for a dialog that should read as a page over
   * the wallpaper (fork L-526); "panelTint": the same blur with a light tint,
   * so text stays readable over a bright picture behind it (fork L-546);
   * "default" keeps the standard dialog fill.
   */
  glass?: "default" | "composer" | "panel" | "panelTint";
  /**
   * Fork (L-526): centre the dialog over this element instead of the window.
   * A page that sits beside the sidebar needs it: the dialog is portalled to
   * the body, so window centring reads as off-centre over the page.
   */
  centerOn?: RefObject<HTMLElement | null>;
  children: ReactNode;
};

export function ModalPanel({
  onClose,
  closeOnEscape = true,
  title,
  description,
  size = "md",
  minimalHeader = false,
  hideClose = false,
  className,
  fitViewport = false,
  glass = "default",
  centerOn,
  children,
}: Props) {
  const popupHost = useContext(NativePopupHost);
  const closeRef = useRef<HTMLButtonElement>(null);
  const lockOverscroll = useLockOverscroll<HTMLDivElement>();
  const uid = useId();
  const titleId = `${uid}-title`;
  const descriptionId = description ? `${uid}-desc` : undefined;

  const [centerX, setCenterX] = useState<number | null>(null);

  useEffect(() => {
    if (!minimalHeader) closeRef.current?.focus();
  }, [minimalHeader]);

  // Fork (L-526): follow the element it centres on, so a resized sidebar or
  // window keeps the dialog over the page rather than over the whole window.
  useEffect(() => {
    const target = centerOn?.current;
    if (!target) return;
    const measure = (): void => {
      const box = target.getBoundingClientRect();
      if (box.width > 0) setCenterX(box.left + box.width / 2);
    };
    measure();
    const observer =
      typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    observer?.observe(target);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [centerOn]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        !closeOnEscape ||
        event.key !== "Escape" ||
        event.defaultPrevented ||
        (event.target instanceof Element &&
          event.target.closest("[data-dialog-popover]")) ||
        // A popover open from its controls takes Escape first.
        document.querySelector("[data-dialog-popover]")
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose, closeOnEscape]);

  return (
    <div
      className={
        popupHost
          ? "relative z-[1] w-full"
          : `absolute z-[1] ${centerX === null ? "left-1/2" : ""} ${fitViewport ? "top-1/2 -translate-y-1/2" : TOP[size]} ${WIDTH[size]} -translate-x-1/2`
      }
      style={centerX === null ? undefined : { left: centerX }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        onMouseDown={(event) => event.stopPropagation()}
        className={`relative isolate flex flex-col overflow-hidden rounded-2xl border border-content/7 shadow-2xl ${fitViewport ? "max-h-[calc(100dvh-32px)]" : ""} ${className ?? ""}`}
      >
        <GlassBackdrop
          className={
            glass === "composer"
              ? "modal-surface-composer"
              : glass === "panel"
                ? "modal-surface-panel"
                : glass === "panelTint"
                  ? "modal-surface-panel-tint"
                  : "modal-surface bg-background-base dark:bg-background-base/55"
          }
        />
        <div className="modal-panel relative z-[1] flex min-h-0 flex-1 flex-col">
          <header
            className={
              minimalHeader
                ? "absolute top-3 right-3 z-[2]"
                : "flex shrink-0 items-start gap-2 px-4 pt-3"
            }
          >
            <div
              className={minimalHeader ? "sr-only" : "min-w-0 flex-1 pt-0.5"}
            >
              <h2
                id={titleId}
                className="text-md font-semibold leading-tight tracking-tight text-content"
              >
                {title}
              </h2>
              {description ? (
                <p
                  id={descriptionId}
                  className="mt-0.5 truncate text-[12px] leading-snug text-content/50"
                >
                  {description}
                </p>
              ) : null}
            </div>
            {hideClose ? null : (
              <button
                ref={closeRef}
                type="button"
                aria-label="Close"
                onClick={onClose}
                className="grid size-7 shrink-0 place-items-center rounded-md text-content/45 hover:bg-content/8 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <X className="size-3.5" strokeWidth={1.75} />
              </button>
            )}
          </header>
          <div
            ref={lockOverscroll}
            className="min-h-0 flex-1 overflow-y-auto overscroll-none"
          >
            <InDialog.Provider value>{children}</InDialog.Provider>
          </div>
        </div>
      </div>
    </div>
  );
}

export function Modal(props: Props) {
  const host = useContext(NativePopupHost);
  if (host) return createPortal(<ModalPanel {...props} />, host);
  return createPortal(
    <div className="fixed inset-0" style={{ zIndex: LAYER.dialog }}>
      <div
        className={`modal-backdrop absolute inset-0 z-0 ${props.glass === undefined || props.glass === "default" ? "dialog-scrim bg-black/40" : "dialog-scrim-composer"}`}
        onMouseDown={props.onClose}
      />
      <ModalPanel {...props} />
    </div>,
    document.body,
  );
}
