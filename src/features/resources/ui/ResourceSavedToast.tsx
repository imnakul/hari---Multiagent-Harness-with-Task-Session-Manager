import { useEffect, useRef, useState, type ReactElement } from "react";
import { createPortal } from "react-dom";
import { LAYER, TOAST_TOP } from "../../../shared/lib/layers";
import { Library, X } from "../../../shared/ui/icons";
import { newResourceId } from "../model/resourceModel";
import {
  dismissResourceNotice,
  holdResourceNotice,
  openResources,
  useResourceNotice,
} from "../model/resourceNotice";
import { getResourceState, saveResource } from "../model/resourceStore";

/**
 * "Saved to Resources" (fork, L-530), in the same corner and glass as the
 * other toasts, with **Add note** (an inline field, Enter saves) and Show.
 */
export function ResourceSavedToast(): ReactElement | null {
  const notice = useResourceNotice();
  const [noting, setNoting] = useState(false);
  const [note, setNote] = useState("");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setNoting(false);
    setNote("");
  }, [notice?.id]);

  useEffect(() => {
    if (noting) input.current?.focus();
  }, [noting]);

  if (!notice) return null;

  const saveNote = async (): Promise<void> => {
    const text = note.trim();
    const resource = getResourceState().own.find(
      (item) => item.id === notice.resourceId,
    );
    if (text && resource) {
      const now = Date.now();
      await saveResource({
        ...resource,
        comments: [
          ...resource.comments,
          { id: newResourceId(now), text, at: now },
        ],
      }).catch(() => undefined);
    }
    dismissResourceNotice();
  };

  return createPortal(
    <div
      aria-live="polite"
      style={{ zIndex: LAYER.toast, top: TOAST_TOP }}
      className="pointer-events-none fixed right-3 flex w-[min(340px,calc(100vw-24px))] flex-col"
    >
      <article
        key={notice.id}
        role={notice.ok ? "status" : "alert"}
        onMouseEnter={() => holdResourceNotice(true)}
        onMouseLeave={() => holdResourceNotice(noting)}
        className="approval-toast pointer-events-auto overflow-hidden rounded-xl border border-content/20 bg-surface/95 shadow-xl backdrop-blur-xl"
      >
        <div className="flex items-center gap-2 px-3 py-2.5">
          <Library
            aria-hidden
            className={`size-4 shrink-0 ${notice.ok ? "text-content/70" : "text-red-400"}`}
            strokeWidth={1.7}
          />
          <span
            className="min-w-0 flex-1 truncate text-[13px] text-content"
            title={notice.message}
          >
            {notice.message}
          </span>
          {notice.ok && notice.resourceId && !noting ? (
            <button
              type="button"
              onClick={() => {
                setNoting(true);
                holdResourceNotice(true);
              }}
              className="flex h-7 shrink-0 items-center rounded-md border border-content/15 px-2.5 text-[12px] font-medium text-content/90 transition-[background-color,transform] duration-150 hover:bg-content/10 hover:text-content active:scale-96"
            >
              Add note
            </button>
          ) : null}
          {notice.ok ? (
            <button
              type="button"
              onClick={() => {
                openResources(notice.resourceId);
                dismissResourceNotice();
              }}
              className="flex h-7 shrink-0 items-center rounded-md border border-content/15 px-2.5 text-[12px] font-medium text-content/90 transition-[background-color,transform] duration-150 hover:bg-content/10 hover:text-content active:scale-96"
            >
              Show
            </button>
          ) : null}
          <button
            type="button"
            aria-label="Dismiss"
            onClick={dismissResourceNotice}
            className="flex size-6 shrink-0 items-center justify-center rounded-md text-content/50 hover:bg-content/10 hover:text-content"
          >
            <X aria-hidden className="size-3.5" />
          </button>
        </div>
        {noting ? (
          <form
            className="flex items-center gap-2 border-t border-content/10 px-3 py-2"
            onSubmit={(event) => {
              event.preventDefault();
              void saveNote();
            }}
          >
            <input
              ref={input}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") dismissResourceNotice();
              }}
              aria-label="Note for this resource"
              placeholder="Why you saved it…"
              className="min-w-0 flex-1 rounded-md border border-content/10 bg-content/5 px-2 py-1 text-[13px] text-content outline-none placeholder:text-content/35 focus:border-content/25"
            />
            <button
              type="submit"
              className="h-7 shrink-0 rounded-md bg-accent px-2.5 text-[12px] font-medium text-white transition-transform duration-150 active:scale-96"
            >
              Save
            </button>
          </form>
        ) : null}
      </article>
    </div>,
    document.body,
  );
}
