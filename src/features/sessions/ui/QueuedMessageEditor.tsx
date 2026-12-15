import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
} from "react";
import { Check, Paperclip, X } from "../../../shared/ui/icons";
import { isImeComposition } from "../../../shared/lib/keyboard";
import {
  attachmentsFromFiles,
  filesFromClipboard,
  MAX_ATTACHMENTS,
  pickAttachments,
  revokeAttachment,
} from "../model/attachments";
import type { Attachment, QueuedMessage } from "../model/session";
import {
  isFileReferenceText,
  messageFilesFromClipboard,
  nativeClipboardAttachments,
} from "../../../platform/tauri/clipboard";
import { AttachmentChip } from "./AttachmentChip";

/**
 * Grows with the text up to 7 lines, then scrolls: the same 7 lines the chat
 * composer shows before it scrolls (`COMPOSER_MAX_HEIGHT`, 160px at 22px
 * lines). Here: 7 × 18px lines + 8px padding + 2px border.
 */
const MAX_LINES = 7;
const MAX_HEIGHT_PX = MAX_LINES * 18 + 8 + 2;

/**
 * Edits one queued message (fork, L-540): a box that grows with the text
 * (up to 7 lines, like the chat composer),
 * and the message's files as chips that can be removed, added with the
 * paperclip, or pasted. Enter saves, Shift+Enter adds a line, Esc cancels.
 */
export function QueuedMessageEditor({
  message,
  disabled,
  onSave,
  onCancel,
}: {
  message: QueuedMessage;
  disabled: boolean;
  onSave: (text: string, attachments: Attachment[]) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(message.text);
  const [attachments, setAttachments] = useState<Attachment[]>(
    message.attachments,
  );
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  // Files added in this edit; the ones not kept are released on close.
  const added = useRef(new Map<string, Attachment>());
  const saved = useRef(false);
  const alive = useRef(true);

  useEffect(
    () => () => {
      alive.current = false;
      if (saved.current) return;
      for (const attachment of added.current.values())
        revokeAttachment(attachment);
    },
    [],
  );

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el?.style) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT_PX)}px`;
    el.style.overflowY = el.scrollHeight > MAX_HEIGHT_PX ? "auto" : "hidden";
  }, [text]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Caret at the end, where an edit usually continues.
    const end = message.text.length;
    el.focus?.();
    el.setSelectionRange?.(end, end);
    // Opening only: the caret is the user's after that.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addAttachments = (incoming: Attachment[]) => {
    if (!alive.current) {
      incoming.forEach(revokeAttachment);
      return;
    }
    setAttachments((current) => {
      const room = Math.max(0, MAX_ATTACHMENTS - current.length);
      const kept = incoming.slice(0, room);
      incoming.slice(room).forEach(revokeAttachment);
      if (incoming.length > room)
        setError(`A message carries up to ${MAX_ATTACHMENTS} files.`);
      for (const attachment of kept)
        added.current.set(attachment.id, attachment);
      return [...current, ...kept];
    });
  };

  const run = (read: Promise<Attachment[]>) => {
    setError(null);
    setAdding(true);
    read
      .then(addAttachments)
      .catch((reason: unknown) => {
        if (!alive.current) return;
        setError(reason instanceof Error ? reason.message : String(reason));
      })
      .finally(() => {
        if (alive.current) setAdding(false);
      });
  };

  const remove = (attachment: Attachment) => {
    setAttachments((current) =>
      current.filter((item) => item.id !== attachment.id),
    );
    // Only files added in this edit are ours to release; the message's own
    // files may still show elsewhere until it is sent.
    if (added.current.delete(attachment.id)) revokeAttachment(attachment);
  };

  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const messageFiles = messageFilesFromClipboard(event.clipboardData);
    const files = messageFiles ?? filesFromClipboard(event.clipboardData);
    if (files.length) {
      event.preventDefault();
      run(attachmentsFromFiles(files));
      return;
    }
    // A screenshot or a file copied in a file manager reaches only the
    // native clipboard; the webview sees no text at all (or a file: URI).
    const pasted = event.clipboardData.getData("text/plain");
    if (pasted && !isFileReferenceText(pasted)) return;
    event.preventDefault();
    run(nativeClipboardAttachments(pasted).then(({ files: found }) => found));
  };

  const canSave =
    !disabled && !adding && (text.trim().length > 0 || attachments.length > 0);
  const save = () => {
    if (!canSave) return;
    saved.current = true;
    // Added files that were removed again were released in `remove`.
    onSave(text, attachments);
  };

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5 py-1">
      <div className="flex min-w-0 items-start gap-1.5">
        <textarea
          ref={ref}
          aria-label="Edit queued message"
          value={text}
          rows={1}
          onChange={(event) => setText(event.target.value)}
          onPaste={onPaste}
          onKeyDown={(event) => {
            if (isImeComposition(event.nativeEvent)) return;
            if (event.key === "Escape") {
              event.preventDefault();
              onCancel();
            } else if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              save();
            }
          }}
          className="min-h-6 min-w-0 flex-1 resize-none rounded-md border border-content/15 bg-content/5 px-1.5 py-1 text-[12px] leading-[18px] text-content outline-none focus:border-content/30"
        />
        <button
          type="button"
          title="Add files or images"
          aria-label="Add files or images to the queued message"
          disabled={disabled || adding}
          onClick={() => run(pickAttachments())}
          className="grid size-6 shrink-0 place-items-center rounded-md transition-[background-color,color,transform] duration-150 hover:bg-content/10 hover:text-content active:scale-96 disabled:opacity-30"
        >
          <Paperclip className="size-3.5" />
        </button>
        <button
          type="button"
          title="Save queued message"
          aria-label="Save queued message"
          disabled={!canSave}
          onClick={save}
          className="grid size-6 shrink-0 place-items-center rounded-md transition-[background-color,color,transform] duration-150 hover:bg-content/10 hover:text-content active:scale-96 disabled:opacity-30"
        >
          <Check className="size-3.5" />
        </button>
        <button
          type="button"
          title="Cancel queued message edit"
          aria-label="Cancel queued message edit"
          onClick={onCancel}
          disabled={disabled}
          className="grid size-6 shrink-0 place-items-center rounded-md transition-[background-color,color,transform] duration-150 hover:bg-content/10 hover:text-content active:scale-96"
        >
          <X className="size-3.5" />
        </button>
      </div>
      {attachments.length > 0 || adding ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {attachments.map((attachment) => (
            <AttachmentChip
              key={attachment.id}
              attachment={attachment}
              onRemove={() => remove(attachment)}
            />
          ))}
          {adding ? (
            <span role="status" className="text-[11px] text-content/45">
              Adding…
            </span>
          ) : null}
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-[11px] text-red-400">
          {error}
        </p>
      ) : null}
    </div>
  );
}
