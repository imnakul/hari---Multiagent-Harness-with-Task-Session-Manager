import { useState, type ReactNode } from "react";
import { Loader, X } from "../../../shared/ui/icons";
import {
  attachmentPreviewSrc,
  isAttachmentFolder,
  type PendingAttachment,
} from "../model/attachments";
import { usePathPointerDrag } from "../hooks/usePathPointerDrag";
import type { Attachment } from "../model/session";
import { FileTypeIcon } from "../../files/ui/FileTypeIcon";
import { ImageLightbox } from "../../../shared/ui/ImageLightbox";
import { Modal } from "../../../shared/ui/Modal";
import { useEffect } from "react";
import {
  holdAttachmentPreviewUrl,
  loadAttachmentPreviewUrl,
} from "../model/attachments";

type Props = {
  attachment: Attachment;
  onRemove?: () => void;
  /** A sent image shown large on its own, like a photo in a messaging app. */
  photo?: boolean;
};

export function AttachmentChip({ attachment, onRemove, photo = false }: Props) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const preview = attachmentPreviewSrc(attachment);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);

  // Reloaded sessions strip inline data, leaving image attachments with a
  // disk path only — fetch those bytes on demand for the thumbnail.
  const loadPath =
    attachment.kind === "image" && !preview ? (attachment.path ?? null) : null;

  useEffect(() => {
    if (!loadPath) {
      setLoadedUrl(null);
      return;
    }
    let cancelled = false;
    const release = holdAttachmentPreviewUrl(loadPath);
    void loadAttachmentPreviewUrl(loadPath).then((url) => {
      if (!cancelled) setLoadedUrl(url);
    });
    return () => {
      cancelled = true;
      release();
    };
  }, [loadPath]);

  const src = preview ?? loadedUrl ?? undefined;
  const image = attachment.kind === "image" && src;
  // Fork (L-207): an inline note (Browser picks, a console row) opens as text.
  const note = attachment.text != null;
  // Fork (L-261): a sent file can be dragged onto any composer to attach it
  // again. Composer chips (removable) stay put.
  const dragPath = !onRemove && !note ? attachment.path : undefined;
  const drag = usePathPointerDrag(dragPath, attachment.name);

  return (
    <>
      <div
        className={`group relative flex min-w-0 items-center gap-1.5 rounded-md ${
          image ? "" : "bg-content/10 py-0.5 pl-1 pr-1"
        }`}
        title={note ? undefined : (attachment.path ?? attachment.name)}
        onPointerDown={dragPath ? drag.onPointerDown : undefined}
        onClickCapture={dragPath ? drag.onClickCapture : undefined}
      >
        {image && src ? (
          <button
            type="button"
            aria-label={`Open ${attachment.name} full screen`}
            title={`Open ${attachment.name} full screen`}
            onClick={(event) => {
              event.stopPropagation();
              setPreviewOpen(true);
            }}
            className={`${photo ? "min-w-0 rounded-2xl" : "shrink-0 rounded-lg"} cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent`}
          >
            <img
              src={src}
              alt=""
              draggable={false}
              className={
                photo
                  ? "block max-h-60 max-w-60 rounded-2xl object-cover"
                  : "size-9 rounded-lg object-cover"
              }
            />
          </button>
        ) : (
          <NoteButton
            note={note}
            label={attachment.name}
            onOpen={() => setPreviewOpen(true)}
          >
            <span className="grid size-5 shrink-0 place-items-center">
              <FileTypeIcon
                name={note ? "note.md" : attachment.name}
                isDir={isAttachmentFolder(attachment)}
                size={16}
              />
            </span>
            <span className="min-w-0 max-w-[140px] truncate text-[11px] leading-none text-content/80">
              {attachment.name}
            </span>
          </NoteButton>
        )}
        {onRemove ? (
          <button
            type="button"
            title="Remove"
            aria-label={`Remove ${attachment.name}`}
            onClick={(event) => {
              event.stopPropagation();
              onRemove();
            }}
            className={`grid shrink-0 place-items-center rounded-full text-content/70 hover:bg-content/15 hover:text-content ${
              image
                ? "absolute -right-1 -top-1 size-5 bg-content/20 opacity-100 shadow-sm backdrop-blur-sm"
                : "size-4 text-content/40"
            }`}
          >
            <X className="size-3" strokeWidth={2} />
          </button>
        ) : null}
      </div>
      {image && src && previewOpen ? (
        <ImageLightbox
          src={src}
          alt={attachment.name}
          onClose={() => setPreviewOpen(false)}
        />
      ) : null}
      {note && previewOpen ? (
        <Modal title={attachment.name} size="lg" onClose={() => setPreviewOpen(false)}>
          <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap break-words px-5 pb-5 font-mono text-[12px] leading-relaxed text-content/85">
            {attachment.text}
          </pre>
        </Modal>
      ) : null}
    </>
  );
}

/** Cards shown in a pile; the rest are counted beside it. */
const STACK_SHOWN = 3;
/** Each card behind sits this far right and up of the one in front (px). */
const STACK_STEP = { x: 18, y: 6 };

/**
 * Where each card of a pile sits: the first in front and lowest, the ones
 * behind stepping right and up. `hidden` is how many aren't drawn (L-513).
 */
export function attachmentStackLayout(count: number) {
  const shown = Math.min(count, STACK_SHOWN);
  return {
    cards: Array.from({ length: shown }, (_, index) => ({
      left: index * STACK_STEP.x,
      top: (shown - 1 - index) * STACK_STEP.y,
      z: shown - index,
    })),
    hidden: count - shown,
  };
}

/**
 * Fork (L-513): a sent message's files. Two or more sit in a small pile; the
 * card under the pointer lifts and comes to the front, and "See all" spreads
 * them back into a row.
 */
export function AttachmentStack({ attachments }: { attachments: Attachment[] }) {
  const [open, setOpen] = useState(false);
  const link =
    "shrink-0 rounded text-[11px] leading-none text-content/50 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";
  if (attachments.length < 2 || open) {
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        {attachments.map((file) => (
          <AttachmentChip key={file.id} attachment={file} />
        ))}
        {open ? (
          <button type="button" className={link} onClick={() => setOpen(false)}>
            Stack
          </button>
        ) : null}
      </div>
    );
  }
  const layout = attachmentStackLayout(attachments.length);
  return (
    <div className="flex min-w-0 items-end gap-2">
      <ul
        aria-label={`${attachments.length} attachments`}
        className="grid min-w-0 items-start justify-items-start"
      >
        {layout.cards.map((card, index) => {
          const file = attachments[index];
          return (
            <li
              key={file.id}
              className="relative col-start-1 row-start-1 min-w-0 transition-transform duration-150 ease-out hover:z-30! hover:-translate-y-1 focus-within:z-30! focus-within:-translate-y-1 motion-reduce:transition-none"
              style={{ marginLeft: card.left, marginTop: card.top, zIndex: card.z }}
            >
              {/* Solid so the card behind doesn't show through the text. */}
              <div className="rounded-md bg-surface shadow-[0_2px_8px_rgba(0,0,0,0.25)] ring-1 ring-content/10">
                <AttachmentChip attachment={file} />
              </div>
            </li>
          );
        })}
      </ul>
      {layout.hidden > 0 ? (
        <span className="shrink-0 text-[11px] leading-none tabular-nums text-content/50">
          +{layout.hidden}
        </span>
      ) : null}
      <button type="button" className={link} onClick={() => setOpen(true)}>
        See all
      </button>
    </div>
  );
}

function NoteButton({
  note,
  label,
  onOpen,
  children,
}: {
  note: boolean;
  label: string;
  onOpen: () => void;
  children: ReactNode;
}) {
  if (!note) return <>{children}</>;
  return (
    <button
      type="button"
      title={`Preview ${label}`}
      aria-label={`Preview ${label}`}
      onClick={(event) => {
        event.stopPropagation();
        onOpen();
      }}
      className="flex min-w-0 items-center gap-1.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      {children}
    </button>
  );
}

/**
 * Stands in for a paste until its attachment is ready (L-134). It cannot be
 * removed or opened: the real chip replaces it, and send waits for that.
 */
export function PendingAttachmentChip({
  pending,
}: {
  pending: PendingAttachment;
}) {
  const label = `Attaching ${pending.name}`;
  if (pending.previewUrl) {
    return (
      <div
        role="status"
        aria-label={label}
        title={label}
        className="relative size-9 shrink-0 overflow-hidden rounded-lg"
      >
        <img
          src={pending.previewUrl}
          alt=""
          draggable={false}
          className="size-9 rounded-lg object-cover opacity-60"
        />
        <span className="absolute inset-0 grid place-items-center bg-black/25">
          <Loader
            aria-hidden
            className="size-4 text-white motion-safe:animate-spin"
          />
        </span>
      </div>
    );
  }
  return (
    <div
      role="status"
      aria-label={label}
      title={label}
      className="flex min-w-0 items-center gap-1.5 rounded-md bg-content/10 py-0.5 pl-1 pr-1.5"
    >
      <span className="grid size-5 shrink-0 place-items-center">
        <Loader
          aria-hidden
          className="size-3.5 text-content/60 motion-safe:animate-spin"
        />
      </span>
      <span className="min-w-0 max-w-[140px] truncate text-[11px] leading-none text-content/60">
        {pending.name}
      </span>
    </div>
  );
}
