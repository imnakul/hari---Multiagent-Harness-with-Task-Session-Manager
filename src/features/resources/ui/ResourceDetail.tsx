import { openUrl } from "@tauri-apps/plugin-opener";
import { openPathWithDefaultApp } from "../../../platform/tauri/fs";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ImageLightbox } from "../../../shared/ui/ImageLightbox";
import { Modal } from "../../../shared/ui/Modal";
import { SearchableSelect } from "../../../shared/ui/SearchableSelect";
import { ExternalLink, Paperclip, Trash2, X } from "../../../shared/ui/icons";
import { attachOrKeep } from "../../sessions/model/attachToChat";
import {
  cleanTags,
  formatBytes,
  ONLINE_MAX_BYTES,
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
import { ResourceContentSection } from "./ResourceContentSection";

const FIELD =
  "w-full rounded-lg border border-content/10 bg-content/5 px-2.5 text-[13px] text-content outline-none placeholder:text-content/35 focus:border-content/25";

const BUTTON =
  "flex h-8 items-center gap-1.5 rounded-lg border border-content/15 px-3 text-[12px] text-content/80 outline-none transition-[background-color,transform] duration-150 hover:bg-content/10 hover:text-content focus-visible:ring-1 focus-visible:ring-accent active:scale-96 disabled:opacity-40";

const TYPE_OPTIONS = RESOURCE_TYPES.map((type: ResourceType) => ({
  value: type,
  label: TYPE_META[type].label,
}));

/** Whether two versions of an item read the same; when they were saved aside. */
function sameContent(a: Resource, b: Resource): boolean {
  const content = (resource: Resource): string =>
    JSON.stringify(
      Object.entries({
        ...resource,
        updatedAt: 0,
        dir: null,
        analysis: null,
        content: null,
      }).sort(([one], [other]) => one.localeCompare(other)),
    );
  return content(a) === content(b);
}

/** Fork (L-546): each picture's shape, so reopening it lays out at once. */
const PORTRAIT = new Map<string, boolean>();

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
  // Fork (L-546): "idle" shows nothing; "Saved" shows only after a change and
  // fades a moment later.
  const [status, setStatus] = useState<"idle" | "saved" | "saving" | "error">(
    "idle",
  );
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [attached, setAttached] = useState<"added" | "kept" | null>(null);
  const [portraitBySrc, setPortraitBySrc] = useState<Record<string, boolean>>(
    {},
  );
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(draft);
  latest.current = draft;
  const readOnly = !!resource.linked;

  const persist = (next: Resource, now = false): void => {
    setDraft(next);
    if (readOnly) return;
    if (timer.current) clearTimeout(timer.current);
    if (savedTimer.current) clearTimeout(savedTimer.current);
    setStatus("saving");
    const run = (): void => {
      timer.current = null;
      void saveResource(latest.current)
        .then(() => {
          setStatus("saved");
          savedTimer.current = setTimeout(() => setStatus("idle"), 1800);
        })
        .catch(() => setStatus("error"));
    };
    if (now) run();
    else timer.current = setTimeout(run, 600);
  };

  // Leaving with a pending change still saves it.
  useEffect(
    () => () => {
      if (savedTimer.current) clearTimeout(savedTimer.current);
      if (timer.current) {
        clearTimeout(timer.current);
        if (!readOnly) void saveResource(latest.current).catch(() => undefined);
      }
    },
    [readOnly],
  );

  // Fork (L-578): an edit from another device shows here too, unless one made
  // here is still being saved; otherwise the next save would undo it.
  useEffect(() => {
    if (timer.current || sameContent(latest.current, resource)) return;
    setDraft(resource);
    setTagText(resource.tags.join(", "));
  }, [resource]);

  // Fork (L-581): a kept video plays here, in place of its preview picture.
  const videoSrc = mediaSrc(draft, draft.content?.video?.file);
  const cover = videoSrc ? { src: videoSrc, kind: "video" as const } : coverOf(draft);
  const files = draft.media;
  // Fork (L-546): a tall picture or video sits on the left, the fields on the
  // right; a wide one stays on top. A tall picture fills the left side's width
  // at its own height, and that side scrolls on its own when it is taller
  // (long page screenshots).
  const portrait = cover
    ? (portraitBySrc[cover.src] ?? PORTRAIT.get(cover.src) ?? false)
    : false;
  const measure = (width: number, height: number): void => {
    if (!cover || !width || !height) return;
    const tall = height > width * 1.15;
    PORTRAIT.set(cover.src, tall);
    setPortraitBySrc((map) =>
      map[cover.src] === tall ? map : { ...map, [cover.src]: tall },
    );
  };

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
      // Fork (L-529): the Share panel’s clear glass, like the skill preview;
      // L-546 adds a tint so the text reads over a bright picture behind.
      glass="panelTint"
    >
      <div
        className={
          portrait
            ? "flex h-[min(78vh,760px)] min-h-0"
            : "flex max-h-[min(78vh,760px)] flex-col overflow-y-auto overscroll-contain"
        }
      >
        {cover && portrait && cover.kind === "image" ? (
          // Its own scroll area with strict containment, so scrolling a long
          // screenshot repaints only this side, not the glass panel.
          <div className="w-[42%] shrink-0 overflow-y-auto overscroll-contain bg-content/5 [contain:strict]">
            <button
              type="button"
              aria-label="Open the picture full size"
              onClick={() => setLightbox(cover.src)}
              className="flex min-h-full w-full flex-col"
            >
              <img
                src={cover.src}
                alt=""
                decoding="async"
                draggable={false}
                onLoad={(event) =>
                  measure(
                    event.currentTarget.naturalWidth,
                    event.currentTarget.naturalHeight,
                  )
                }
                className="my-auto block h-auto w-full"
              />
            </button>
          </div>
        ) : cover ? (
          <button
            type="button"
            aria-label="Open the picture full size"
            onClick={() => cover.kind === "image" && setLightbox(cover.src)}
            className={`relative block shrink-0 overflow-hidden bg-content/5 ${
              portrait ? "w-[42%]" : "w-full"
            }`}
          >
            {cover.kind === "video" ? (
              <video
                src={cover.src}
                controls
                playsInline
                onLoadedMetadata={(event) =>
                  measure(
                    event.currentTarget.videoWidth,
                    event.currentTarget.videoHeight,
                  )
                }
                className={
                  portrait
                    ? "size-full object-contain"
                    : "max-h-[340px] w-full object-contain"
                }
              />
            ) : (
              <img
                src={cover.src}
                alt=""
                decoding="async"
                onLoad={(event) =>
                  measure(
                    event.currentTarget.naturalWidth,
                    event.currentTarget.naturalHeight,
                  )
                }
                className={
                  portrait
                    ? "size-full object-contain"
                    : "max-h-[340px] w-full object-contain"
                }
              />
            )}
          </button>
        ) : null}
        <div
          className={
            portrait
              ? "flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-4"
              : "flex flex-col gap-4 p-4"
          }
        >
          <div
            className={`flex items-start gap-2 ${!cover || portrait ? "pr-8" : ""}`}
          >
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
              className={`mt-1 shrink-0 text-[11px] transition-opacity duration-200 ${
                status === "error" ? "text-red-400" : "text-content/40"
              } ${readOnly || status !== "idle" ? "opacity-100" : "opacity-0"}`}
              role="status"
              aria-live="polite"
            >
              {readOnly
                ? "Read only"
                : status === "saving"
                  ? "Saving…"
                  : status === "error"
                    ? "Not saved"
                    : status === "saved"
                      ? "Saved"
                      : ""}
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
          {readOnly ? null : <ResourceContentSection resource={draft} />}
          {readOnly ? null : <ResourceAnalysisSection resource={draft} />}
          {readOnly ? null : (
            <div className="flex items-end gap-2">
            <label className="flex min-w-0 flex-1 flex-col gap-1.5">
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
                className={`${FIELD} h-9`}
              />
            </label>
            {/* Fork (L-546): a dropdown in place of a row of type pills. */}
            <div className="flex w-40 shrink-0 flex-col gap-1.5">
              <span className="text-[12px] text-content/55">Type</span>
              {/* Transparent like the fields beside it; the default "field"
                  look has a solid dark fill that shows as black on glass. */}
              <SearchableSelect
                label="Type"
                variant="transparent"
                value={draft.type}
                options={TYPE_OPTIONS}
                searchable={false}
                onChange={(value) =>
                  persist({ ...draft, type: value as ResourceType }, true)
                }
              />
            </div>
            </div>
          )}
          {readOnly ? (
            <p className="rounded-lg border border-content/10 bg-content/5 px-3 py-2 text-[12px] text-content/60">
              From {SOURCE_LABELS[draft.source]}. Edit it there; you can still
              attach it to a chat.
            </p>
          ) : null}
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
                        {media.bytes > ONLINE_MAX_BYTES
                          ? "This computer only"
                          : "Not in GitHub backup"}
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
