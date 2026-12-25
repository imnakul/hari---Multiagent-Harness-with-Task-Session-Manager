import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { copyText } from "../../../platform/tauri/clipboard";
import { Check, ChevronUp, Copy, Pin } from "../../../shared/ui/icons";
import type { SessionBookmark } from "../model/sessionPanel";
import { GlassBackdrop } from "../../../app/shell/GlassBackdrop";
import { AgentMarkdown } from "./AgentMarkdown";

/** How long the pointer rests on the strip before it opens. */
const HOVER_OPEN_MS = 300;

type OpenBy = "hover" | "click";

/** Open: whole and visible. Closed: clipped up to its top edge and faded. */
const PANEL_STATE = (open: boolean): string =>
  open ? "opacity-100 [clip-path:inset(0_0_0_0)]" : "opacity-0 [clip-path:inset(0_0_100%_0)]";

/** The markdown a pin shows when expanded. */
function pinMarkdown(pin: SessionBookmark): string {
  const content = pin.content ?? "";
  if (pin.kind === "code") return `\`\`\`\n${content}\n\`\`\``;
  if (pin.kind === "image") return `![${pin.text}](${content})`;
  return content || pin.quote || pin.text;
}

/** One line for the collapsed strip. */
function pinTitle(pin: SessionBookmark): string {
  const text = pin.text || pin.quote || pin.content || "Pinned";
  return text.split(/\r?\n/, 1)[0]?.trim() || "Pinned";
}

/**
 * Fork (L-442): pinned bookmarks at the top of the chat. Collapsed it is one
 * line with a dot per pin; the wheel moves between pins. Resting the pointer on
 * it (about 300 ms) or clicking opens the pin. A hover-opened pin closes when
 * the pointer leaves; a click-opened one closes on an outside click, the
 * collapse button or Esc. Copy is always in the strip.
 *
 * Opening animates `clip-path` and `opacity` only. The open pin is its own
 * glass panel hanging below the strip (L-460): kept inside the strip's box,
 * the hidden body still took its height, so the closed strip showed as a tall
 * empty blurred block.
 */
export function PinnedStrip({
  pins,
  onUnpin,
}: {
  pins: readonly SessionBookmark[];
  onUnpin: (id: string) => void;
}): ReactNode {
  const [index, setIndex] = useState(0);
  const [openBy, setOpenBy] = useState<OpenBy | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const count = pins.length;
  const current = pins[Math.min(index, Math.max(0, count - 1))];

  useEffect(
    () => () => {
      clearTimeout(hoverTimer.current);
      clearTimeout(copiedTimer.current);
    },
    [],
  );
  // A removed pin leaves the index pointing past the end.
  useEffect(() => {
    if (index > 0 && index >= count) setIndex(Math.max(0, count - 1));
  }, [count, index]);
  useEffect(() => {
    if (count === 0) setOpenBy(null);
  }, [count]);

  // The wheel switches pins; a native listener so it can stop the page from scrolling.
  useEffect(() => {
    const node = frame.current;
    if (!node || count < 2) return;
    let last = 0;
    const onWheel = (event: WheelEvent): void => {
      // An open pin scrolls its own content first.
      if (openBy && (event.target as Element | null)?.closest("[data-pin-body]")) return;
      event.preventDefault();
      const now = event.timeStamp;
      if (now - last < 120) return;
      last = now;
      setIndex((value) => (value + (event.deltaY > 0 ? 1 : -1) + count) % count);
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [count, openBy]);

  const close = useCallback(() => setOpenBy(null), []);
  // A click-opened pin closes on an outside click or Esc.
  useEffect(() => {
    if (openBy !== "click") return;
    const onPointerDown = (event: PointerEvent): void => {
      if (!frame.current?.contains(event.target as Node)) close();
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [close, openBy]);

  if (!current) return null;
  const copy = (): void => {
    const text = current.content ?? current.quote ?? current.text;
    void copyText(text).then(
      () => {
        setCopyError(false);
        setCopied(true);
        clearTimeout(copiedTimer.current);
        copiedTimer.current = setTimeout(() => setCopied(false), 1500);
      },
      () => setCopyError(true),
    );
  };
  const open = openBy !== null;

  return (
    <div
      ref={frame}
      data-pinned-strip=""
      className="chat-centre pointer-events-none absolute inset-x-3 top-2 z-20 flex justify-center"
    >
      <div
        className="pointer-events-auto relative isolate w-full max-w-[640px] rounded-xl border border-content/10 shadow-lg"
        onPointerEnter={(event) => {
          if (event.pointerType !== "mouse" || openBy) return;
          clearTimeout(hoverTimer.current);
          hoverTimer.current = setTimeout(() => setOpenBy("hover"), HOVER_OPEN_MS);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType !== "mouse") return;
          clearTimeout(hoverTimer.current);
          setOpenBy((value) => (value === "hover" ? null : value));
        }}
      >
        <GlassBackdrop />
        <div className="relative z-[1] flex h-8 items-center gap-1.5 px-2">
          <button
            type="button"
            aria-expanded={open}
            aria-label={open ? "Collapse pinned item" : "Open pinned item"}
            onClick={() => setOpenBy(open && openBy === "click" ? null : "click")}
            className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md text-left text-[12px] text-content/80 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
          >
            <Pin aria-hidden className="size-3.5 shrink-0 text-accent" strokeWidth={1.75} />
            <span className="truncate">{pinTitle(current)}</span>
          </button>
          {count > 1 ? (
            <span
              role="group"
              aria-label={`Pinned ${Math.min(index, count - 1) + 1} of ${count}`}
              className="flex shrink-0 items-center gap-1"
            >
              {pins.map((pin, position) => (
                <button
                  key={pin.id}
                  type="button"
                  aria-label={`Pin ${position + 1}`}
                  aria-current={pin.id === current.id}
                  onClick={() => setIndex(position)}
                  className="grid size-3 place-items-center focus-visible:outline-none"
                >
                  <span
                    className={`size-1.5 rounded-full transition-colors duration-100 ${
                      pin.id === current.id ? "bg-accent" : "bg-content/25"
                    }`}
                  />
                </button>
              ))}
            </span>
          ) : null}
          <button
            type="button"
            aria-label={copied ? "Copied" : "Copy pinned item"}
            title={copied ? "Copied" : "Copy"}
            onClick={copy}
            className="grid size-6 shrink-0 place-items-center rounded-md text-content/50 transition-colors duration-100 hover:bg-content/10 hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
          >
            {copied ? (
              <Check aria-hidden className="size-3.5" strokeWidth={1.75} />
            ) : (
              <Copy aria-hidden className="size-3.5" strokeWidth={1.75} />
            )}
          </button>
          {open ? (
            <button
              type="button"
              aria-label="Collapse pinned item"
              title="Collapse"
              onClick={close}
              className="grid size-6 shrink-0 place-items-center rounded-md text-content/50 transition-colors duration-100 hover:bg-content/10 hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
            >
              <ChevronUp aria-hidden className="size-3.5" strokeWidth={1.75} />
            </button>
          ) : null}
        </div>
        {/* The top padding bridges the gap, so moving onto the panel keeps a hover-opened pin open. */}
        <div
          aria-hidden={!open}
          inert={!open}
          className={`absolute inset-x-0 top-full z-[1] rounded-xl pt-1 ${open ? "pointer-events-auto" : "pointer-events-none"}`}
        >
          {/* The backdrop and the content fade and unclip side by side: an
              ancestor with opacity or clip-path would stop the blur. */}
          <GlassBackdrop
            className={`popover-backdrop !top-1 transition-[clip-path,opacity] duration-200 ease-out motion-reduce:transition-none ${PANEL_STATE(open)}`}
          />
          <div
            data-pin-body=""
            className={`relative max-h-[40vh] overflow-y-auto rounded-xl border border-content/10 px-3 py-2 text-[13px] shadow-lg transition-[clip-path,opacity] duration-200 ease-out motion-reduce:transition-none ${PANEL_STATE(open)}`}
          >
            <AgentMarkdown text={pinMarkdown(current)} />
            <div className="mt-2 flex items-center justify-between text-[11px] text-content/45">
              <span role="status">{copyError ? "Could not copy." : ""}</span>
              <button
                type="button"
                onClick={() => onUnpin(current.id)}
                className="rounded-md px-1.5 py-0.5 hover:bg-content/10 hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
              >
                Unpin
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
