import { useEffect, useRef, useState, type ReactNode } from "react";
import { copyFileToClipboard, revealPath } from "../../../platform/tauri/fs";
import { Check, Copy, FolderOpen } from "../../../shared/ui/icons";
import {
  resourceCopyTarget,
  resourceFilePath,
  type Resource,
} from "../model/resourceModel";

const BUTTON =
  "relative grid size-7 place-items-center rounded-md bg-black/45 text-white outline-none backdrop-blur transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-black/60 focus-visible:ring-1 focus-visible:ring-accent active:scale-96";

/** The copy icon cross-fades to a tick (opacity, scale, blur). */
const SWAP =
  "absolute size-3.5 transition-[opacity,transform,filter] duration-300 ease-[cubic-bezier(0.2,0,0,1)]";

/**
 * Hover buttons on a resource card (fork, L-546): copy, which turns into a
 * tick, and Open in folder for items with a file. They sit beside the card's
 * own button, never inside it, so each keeps its own focus and click.
 */
export function ResourceCardActions({
  resource,
  className,
}: {
  resource: Resource;
  className: string;
}): ReactNode {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const file = resourceFilePath(resource);

  const copy = async (): Promise<void> => {
    const target = resourceCopyTarget(resource);
    try {
      if (target.kind === "file") await copyFileToClipboard(target.path);
      else await navigator.clipboard.writeText(target.text);
    } catch {
      return;
    }
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div
      className={`flex items-center gap-1 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100 ${
        copied ? "opacity-100" : "opacity-0"
      } ${className}`}
    >
      {file ? (
        <button
          type="button"
          aria-label={`Open ${resource.title} in its folder`}
          title="Open in folder"
          onClick={() => void revealPath(file).catch(() => undefined)}
          className={BUTTON}
        >
          <FolderOpen aria-hidden className="size-3.5" strokeWidth={1.8} />
        </button>
      ) : null}
      <button
        type="button"
        aria-label={copied ? `Copied ${resource.title}` : `Copy ${resource.title}`}
        title={copied ? "Copied" : "Copy"}
        onClick={() => void copy()}
        className={BUTTON}
      >
        <Copy
          aria-hidden
          strokeWidth={1.8}
          className={`${SWAP} ${copied ? "scale-25 opacity-0 blur-[4px]" : "scale-100 opacity-100 blur-none"}`}
        />
        <Check
          aria-hidden
          strokeWidth={2.2}
          className={`${SWAP} ${copied ? "scale-100 opacity-100 blur-none" : "scale-25 opacity-0 blur-[4px]"}`}
        />
      </button>
      <span className="sr-only" role="status" aria-live="polite">
        {copied ? "Copied" : ""}
      </span>
    </div>
  );
}
