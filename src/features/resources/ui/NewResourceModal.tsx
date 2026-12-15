import { useMemo, useState, type ReactNode } from "react";
import { pickFiles } from "../../../platform/tauri/fs";
import { Modal } from "../../../shared/ui/Modal";
import { FilePlus, LoaderCircle } from "../../../shared/ui/icons";
import {
  cleanTags,
  isWebLink,
  RESOURCE_TYPES,
  TYPE_META,
  typeForText,
  type Resource,
  type ResourceType,
} from "../model/resourceModel";
import { saveFiles, saveText } from "../model/resourceSave";

/**
 * New resource (fork, L-500): paste a link, or write a prompt, idea or term,
 * or add files. The type is guessed and can be changed; tags and a note are
 * optional.
 */
export function NewResourceModal({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: (resource: Resource) => void;
}): ReactNode {
  const [body, setBody] = useState("");
  const [title, setTitle] = useState("");
  const [tags, setTags] = useState("");
  const [note, setNote] = useState("");
  const [chosen, setChosen] = useState<ResourceType | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const guessed = useMemo(
    () => (body.trim() ? typeForText(body) : null),
    [body],
  );
  const type = chosen ?? guessed;
  const link = isWebLink(body.trim());

  const options = {
    source: "page" as const,
    ...(title.trim() ? { title } : {}),
    ...(type ? { type } : {}),
    ...(note.trim() ? { note } : {}),
    tags: cleanTags(tags.split(/[,\s]+/)),
  };

  const save = async (): Promise<void> => {
    if (!body.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { resource } = await saveText(body, options);
      onSaved(resource);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setBusy(false);
    }
  };

  const addFiles = async (): Promise<void> => {
    const paths = await pickFiles().catch(() => null);
    if (!paths?.length) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await saveFiles(paths, {
        ...options,
        type: chosen ?? undefined,
      });
      if (saved[0]) onSaved(saved[0]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setBusy(false);
    }
  };

  return (
    <Modal
      title="New resource"
      onClose={onClose}
      size="md"
      glass="composer"
      fitViewport
    >
      <form
        className="flex flex-col gap-3 px-4 pb-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <label className="flex flex-col gap-1.5">
          <span className="text-[12px] text-content/60">
            Link, prompt, idea, term or text
          </span>
          <textarea
            autoFocus
            value={body}
            onChange={(event) => setBody(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                void save();
              }
            }}
            rows={4}
            placeholder="https://… or anything worth keeping"
            className="block w-full resize-y rounded-lg border border-content/10 bg-content/5 px-3 py-2 text-[13px] leading-relaxed text-content outline-none placeholder:text-content/35 focus:border-content/25"
          />
        </label>
        {link ? (
          <p className="-mt-1 text-[11px] text-content/45">
            The title, description and preview are fetched after saving.
          </p>
        ) : null}
        <div className="flex flex-col gap-1.5">
          <span className="text-[12px] text-content/60">
            Type
            {guessed && !chosen ? (
              <span className="text-content/40"> · guessed</span>
            ) : null}
          </span>
          <div
            role="radiogroup"
            aria-label="Type"
            className="flex flex-wrap gap-1.5"
          >
            {RESOURCE_TYPES.map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={type === option}
                onClick={() => setChosen(option === chosen ? null : option)}
                className={`rounded-md border px-2 py-1 text-[12px] outline-none transition-[background-color,border-color,color,transform] duration-150 focus-visible:ring-1 focus-visible:ring-accent active:scale-96 ${
                  type === option
                    ? "border-accent/50 bg-accent/15 text-content"
                    : "border-content/10 bg-content/5 text-content/60 hover:text-content"
                }`}
              >
                {TYPE_META[option].label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className="text-[12px] text-content/60">
              Title (optional)
            </span>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              className="h-8 rounded-lg border border-content/10 bg-content/5 px-2.5 text-[13px] text-content outline-none focus:border-content/25"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[12px] text-content/60">
              Tags (comma or space)
            </span>
            <input
              value={tags}
              onChange={(event) => setTags(event.target.value)}
              placeholder="motion, landing"
              className="h-8 rounded-lg border border-content/10 bg-content/5 px-2.5 text-[13px] text-content outline-none placeholder:text-content/35 focus:border-content/25"
            />
          </label>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-[12px] text-content/60">Note (optional)</span>
          <input
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Why you saved it"
            className="h-8 rounded-lg border border-content/10 bg-content/5 px-2.5 text-[13px] text-content outline-none placeholder:text-content/35 focus:border-content/25"
          />
        </label>
        {error ? (
          <p role="alert" className="text-[12px] text-red-400">
            {error}
          </p>
        ) : null}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => void addFiles()}
            className="flex h-8 items-center gap-1.5 rounded-lg border border-content/15 px-3 text-[12px] text-content/80 transition-[background-color,transform] duration-150 hover:bg-content/10 hover:text-content active:scale-96 disabled:opacity-40"
          >
            <FilePlus aria-hidden className="size-3.5" />
            Add files…
          </button>
          <span className="ml-auto text-[11px] text-content/40">
            Ctrl+Enter saves
          </span>
          <button
            type="submit"
            disabled={!body.trim() || busy}
            className="flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-[12px] font-medium text-white transition-[transform,opacity] duration-150 active:scale-96 disabled:opacity-40"
          >
            {busy ? (
              <LoaderCircle
                aria-hidden
                className="size-3.5 motion-safe:animate-spin"
              />
            ) : null}
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
}
