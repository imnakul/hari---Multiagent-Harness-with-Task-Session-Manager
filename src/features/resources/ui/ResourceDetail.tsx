import { openUrl } from "@tauri-apps/plugin-opener";
import { openPathWithDefaultApp } from "../../../platform/tauri/fs";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ImageLightbox } from "../../../shared/ui/ImageLightbox";
import { Modal } from "../../../shared/ui/Modal";
import { ExternalLink, Paperclip, Trash2, X } from "../../../shared/ui/icons";
import { attachOrKeep } from "../../sessions/model/attachToChat";
import {
  cleanTags,
  formatBytes,
  mediaKind,
  newResourceId,
  RESOURCE_TYPES,
  SOURCE_LABELS,
  TYPE_META,
  type Resource,
  type ResourceType,
} from "../model/resourceModel";
import { resourceAttachments } from "../model/resourceAttach";
import {
  deleteResource,
  removeResourceFile,
  saveResource,
} from "../model/resourceStore";
import { coverOf, mediaSrc } from "./ResourceCard";
import { ResourceAnalysisSection } from "./ResourceAnalysisSection";

const FIELD =
  "w-full rounded-lg border border-content/10 bg-content/5 px-2.5 text-[13px] text-content outline-none placeholder:text-content/35 focus:border-content/25";

const BUTTON =
  "flex h-8 items-center gap-1.5 rounded-lg border border-content/15 px-3 text-[12px] text-content/80 outline-none transition-[background-color,transform] duration-150 hover:bg-content/10 hover:text-content focus-visible:ring-1 focus-visible:ring-accent active:scale-96 disabled:opacity-40";

const DATE = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

/**
 * One resource, editable (fork, L-529): title, source link (L-537), type,
 * tags, notes, comments and files, plus its AI analysis (L-534). Changes save a moment after typing stops. Linked items (saved
 * prompts, glossary, bookmarks) are read here and edited in their own page.
 */
export function ResourceDetail({
  resource,
  onClose,
}: {
  resource: Resource;
  onClose: () => void;
}): ReactNode {
  const [draft, setDraft] = useState(resource);
  const [tagText, setTagText] = useState(resource.tags.join(", "));
  const [comment, setComment] = useState("");
  const [status, setStatus] = useState<"saved" | "saving" | "error">("saved");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [attached, setAttached] = useState<"added" | "kept" | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(draft);
  latest.current = draft;
  const readOnly = !!resource.linked;

  const persist = (next: Resource, now = false): void => {
    setDraft(next);
    if (readOnly) return;
    if (timer.current) clearTimeout(timer.current);
    setStatus("saving");
    const run = (): void => {
      void saveResource(latest.current)
        .then(() => setStatus("saved"))
        .catch(() => setStatus("error"));
    };
    if (now) run();
    else timer.current = setTimeout(run, 600);
  };

  // Leaving with a pending change still saves it.
  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
        if (!readOnly) void saveResource(latest.current).catch(() => undefined);
      }
    },
    [readOnly],
  );

  const cover = coverOf(draft);
  const files = draft.media;

  const addComment = (): void => {
    const text = comment.trim();
    if (!text) return;
    const at = Date.now();
    persist(
      {
        ...draft,
        comments: [...draft.comments, { id: newResourceId(at), text, at }],
      },
      true,
    );
    setComment("");
  };

  const attach = async (): Promise<void> => {
    setAttached(attachOrKeep(await resourceAttachments([latest.current])));
  };

  return (
    <Modal
      title={readOnly ? draft.title : "Resource"}
      minimalHeader
      onClose={onClose}
      size="lg"
      fitViewport
      // Fork (L-529): the Share panel’s clear glass, like the skill preview.
      glass="panel"
    >
      <div className="flex max-h-[min(78vh,760px)] flex-col overflow-y-auto overscroll-contain">
        {cover ? (
          <button
            type="button"
            aria-label="Open the picture full size"
            onClick={() => cover.kind === "image" && setLightbox(cover.src)}
            className="relative block w-full shrink-0 overflow-hidden bg-content/5"
          >
            {cover.kind === "video" ? (
              <video
                src={cover.src}
                controls
                playsInline
                className="max-h-[340px] w-full object-contain"
              />
            ) : (
              <img
                src={cover.src}
                alt=""
                className="max-h-[340px] w-full object-contain"
              />
            )}
          </button>
        ) : null}
        <div className="flex flex-col gap-4 p-4">
          <div className="flex items-start gap-2">
            <input
              aria-label="Title"
              value={draft.title}
              readOnly={readOnly}
              onChange={(event) =>
                persist({ ...draft, title: event.target.value })
              }
              className="min-w-0 flex-1 bg-transparent text-[17px] font-semibold text-content outline-none [text-wrap:balance]"
            />
            <span
              className="mt-1 shrink-0 text-[11px] text-content/40"
              role="status"
              aria-live="polite"
            >
              {readOnly
                ? "Read only"
                : status === "saving"
                  ? "Saving…"
                  : status === "error"
                    ? "Not saved"
                    : "Saved"}
            </span>
          </div>
          {readOnly && draft.url ? (
            <button
              type="button"
              onClick={() => void openUrl(draft.url!)}
              className="-mt-2 flex min-w-0 items-center gap-1.5 self-start text-[12px] text-content/55 underline-offset-2 hover:text-content hover:underline"
            >
              <ExternalLink aria-hidden className="size-3 shrink-0" />
              <span className="truncate">{draft.url}</span>
            </button>
          ) : null}
          {draft.description ? (
            <p className="-mt-1 text-[13px] leading-relaxed text-content/65">
              {draft.description}
            </p>
          ) : null}
          {readOnly ? null : <ResourceAnalysisSection resource={draft} />}
          {readOnly ? null : (
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] text-content/55">Source link</span>
              <input
                type="url"
                inputMode="url"
                value={draft.url ?? ""}
                onChange={(event) => {
                  const { url: _url, ...rest } = draft;
                  const url = event.target.value.trim();
                  persist(url ? { ...rest, url } : rest);
                }}
                placeholder="https://… where this came from"
                className={`${FIELD} h-8`}
              />
            </label>
          )}
          {readOnly ? (
            <p className="rounded-lg border border-content/10 bg-content/5 px-3 py-2 text-[12px] text-content/60">
              From {SOURCE_LABELS[draft.source]}. Edit it there; you can still
              attach it to a chat.
            </p>
          ) : null}
          {readOnly ? null : (
            <div className="flex flex-col gap-1.5">
              <span className="text-[12px] text-content/55">Type</span>
              <div
                role="radiogroup"
                aria-label="Type"
                className="flex flex-wrap gap-1.5"
              >
                {RESOURCE_TYPES.map((type: ResourceType) => (
                  <button
                    key={type}
                    type="button"
                    role="radio"
                    aria-checked={draft.type === type}
                    onClick={() => persist({ ...draft, type }, true)}
                    className={`rounded-md border px-2 py-1 text-[12px] outline-none transition-[background-color,border-color,color] duration-150 focus-visible:ring-1 focus-visible:ring-accent ${
                      draft.type === type
                        ? "border-accent/50 bg-accent/15 text-content"
                        : "border-content/10 bg-content/5 text-content/55 hover:text-content"
                    }`}
                  >
                    {TYPE_META[type].label}
                  </button>
                ))}
              </div>
            </div>
          )}
          {draft.text !== undefined ||
          draft.type === "prompt" ||
          draft.type === "text" ? (
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] text-content/55">Text</span>
              <textarea
                value={draft.text ?? ""}
                readOnly={readOnly}
                onChange={(event) =>
                  persist({ ...draft, text: event.target.value })
                }
                rows={5}
                className={`${FIELD} resize-y py-2 font-mono text-[12px] leading-relaxed`}
              />
            </label>
          ) : null}
          {readOnly ? null : (
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] text-content/55">Tags</span>
              <input
                value={tagText}
                onChange={(event) => {
                  setTagText(event.target.value);
                  persist({
                    ...draft,
                    tags: cleanTags(event.target.value.split(/[,\s]+/)),
                  });
                }}
                placeholder="motion, landing, inspiration"
                className={`${FIELD} h-8`}
              />
            </label>
          )}
          {readOnly ? null : (
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] text-content/55">
                Notes (Markdown) · go along when attached
              </span>
              <textarea
                value={draft.notes}
                onChange={(event) =>
                  persist({ ...draft, notes: event.target.value })
                }
                rows={5}
                placeholder="What it is, why it matters, where you'd use it"
                className={`${FIELD} resize-y py-2 leading-relaxed`}
              />
            </label>
          )}
          {readOnly ? null : (
            <section aria-label="Comments" className="flex flex-col gap-2">
              <span className="text-[12px] text-content/55">Comments</span>
              {draft.comments.length ? (
                <ul role="list" className="flex flex-col gap-1.5">
                  {draft.comments.map((item) => (
                    <li
                      key={item.id}
                      className="group flex items-start gap-2 rounded-lg border border-content/10 bg-content/5 px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="whitespace-pre-wrap text-[13px] text-content/85">
                          {item.text}
                        </p>
                        <p className="mt-0.5 text-[11px] tabular-nums text-content/40">
                          {DATE.format(item.at)}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label="Delete comment"
                        onClick={() =>
                          persist(
                            {
                              ...draft,
                              comments: draft.comments.filter(
                                (c) => c.id !== item.id,
                              ),
                            },
                            true,
                          )
                        }
                        className="grid size-6 shrink-0 place-items-center rounded-md text-content/40 opacity-0 transition-opacity duration-150 hover:bg-content/10 hover:text-content focus-visible:opacity-100 group-hover:opacity-100"
                      >
                        <X aria-hidden className="size-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              <form
                className="flex gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  addComment();
                }}
              >
                <input
                  aria-label="New comment"
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                  placeholder="Add a comment"
                  className={`${FIELD} h-8 flex-1`}
                />
                <button
                  type="submit"
                  disabled={!comment.trim()}
                  className={BUTTON}
                >
                  Add
                </button>
              </form>
            </section>
          )}
          {files.length ? (
            <section aria-label="Files" className="flex flex-col gap-1.5">
              <span className="text-[12px] text-content/55">Files</span>
              <ul role="list" className="flex flex-col gap-1">
                {files.map((media) => (
                  <li
                    key={media.file}
                    className="flex items-center gap-2 text-[12px]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        const src = mediaSrc(draft, media.file);
                        if (src && mediaKind(media.file) === "image")
                          setLightbox(src);
                        else if (draft.dir)
                          void openPathWithDefaultApp(
                            `${draft.dir}/${media.file}`,
                          ).catch(() => undefined);
                      }}
                      className="min-w-0 truncate text-content/80 underline-offset-2 hover:text-content hover:underline"
                    >
                      {media.file}
                    </button>
                    <span className="shrink-0 tabular-nums text-content/40">
                      {formatBytes(media.bytes)}
                    </span>
                    {media.localOnly ? (
                      <span className="shrink-0 rounded-md bg-content/5 px-1.5 py-0.5 text-[10px] text-content/55">
                        This computer only
                      </span>
                    ) : null}
                    {readOnly ? null : (
                      <button
                        type="button"
                        aria-label={`Remove ${media.file}`}
                        onClick={() => {
                          void removeResourceFile(draft.id, media.file).catch(
                            () => undefined,
                          );
                          persist(
                            {
                              ...draft,
                              media: draft.media.filter(
                                (m) => m.file !== media.file,
                              ),
                              ...(draft.cover === media.file
                                ? { cover: undefined }
                                : {}),
                            },
                            true,
                          );
                        }}
                        className="ml-auto grid size-6 shrink-0 place-items-center rounded-md text-content/40 hover:bg-content/10 hover:text-content"
                      >
                        <X aria-hidden className="size-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <p className="text-[11px] text-content/40">
            Saved from {SOURCE_LABELS[draft.source]}
            {draft.createdAt ? ` · ${DATE.format(draft.createdAt)}` : ""}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2 border-t border-content/10 px-4 py-3">
        <button type="button" onClick={() => void attach()} className={BUTTON}>
          <Paperclip aria-hidden className="size-3.5" />
          {attached === "added"
            ? "Attached"
            : attached === "kept"
              ? "Waiting for a chat"
              : "Attach to chat"}
        </button>
        {draft.url ? (
          <button
            type="button"
            onClick={() => void openUrl(draft.url!)}
            className={BUTTON}
          >
            <ExternalLink aria-hidden className="size-3.5" />
            Open link
          </button>
        ) : null}
        {readOnly ? null : confirmDelete ? (
          <span className="ml-auto flex items-center gap-2 text-[12px] text-content/70">
            Move to the library's trash?
            <button
              type="button"
              onClick={() => {
                void deleteResource(draft.id).then(onClose);
              }}
              className="h-8 rounded-lg bg-red-500/85 px-3 text-[12px] font-medium text-white transition-transform duration-150 active:scale-96"
            >
              Delete
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className={BUTTON}
            >
              Keep
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className={`${BUTTON} ml-auto border-transparent text-content/55 hover:text-red-400`}
          >
            <Trash2 aria-hidden className="size-3.5" />
            Delete
          </button>
        )}
      </div>
      {lightbox ? (
        <ImageLightbox
          src={lightbox}
          alt={draft.title}
          onClose={() => setLightbox(null)}
        />
      ) : null}
    </Modal>
  );
}
