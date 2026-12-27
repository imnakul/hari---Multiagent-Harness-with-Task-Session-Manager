import { convertFileSrc } from "@tauri-apps/api/core";
import { useEffect, useState, type ReactNode } from "react";
import {
  BookOpen,
  Bookmark,
  Check,
  File,
  Github,
  Globe,
  Image,
  Bulb,
  MessageSquare,
  PackageBox,
  Plug,
  Quote,
  Sparkles,
  Star,
  TextFont,
  Video,
  WandSparkles,
} from "../../../shared/ui/icons";
import {
  contentExcerpt,
  hostOf,
  mediaKind,
  TYPE_META,
  type Resource,
  type ResourceType,
} from "../model/resourceModel";
import type { ResourceLayout } from "../model/resourceSettings";
import { subscribeArrivals } from "../model/resourceStore";
import { ResourceAnalysisMark } from "./ResourceAnalysisMark";
import { ResourceCardActions } from "./ResourceCardActions";
import { ResourceFetchMark } from "./ResourceFetchMark";

/**
 * Cards for the Resources page and the composer's picker (fork, L-529):
 * a picture for visuals and links, a quote-like card for prompts, ideas and
 * terms. Glass over the wallpaper, like the rest of the app.
 */

export const TYPE_ICON: Record<ResourceType, typeof Globe> = {
  website: Globe,
  product: PackageBox,
  repo: Github,
  image: Image,
  screenshot: Image,
  video: Video,
  motion: WandSparkles,
  prompt: Sparkles,
  skill: BookOpen,
  mcp: Plug,
  idea: Bulb,
  term: TextFont,
  keyword: TextFont,
  text: Quote,
  file: File,
};

/** A media file of the item as a URL the webview can stream. */
export function mediaSrc(
  resource: Resource,
  file: string | undefined,
): string | null {
  if (!resource.dir || !file) return null;
  return convertFileSrc(`${resource.dir}/${file}`);
}

/** The cover: a chosen file, else the first picture or video. */
export function coverOf(
  resource: Resource,
): { src: string; kind: "image" | "video" } | null {
  const file =
    resource.cover ??
    resource.media.find((media) => mediaKind(media.file) !== "file")?.file;
  const src = mediaSrc(resource, file);
  if (!src || !file) return null;
  const kind = mediaKind(file);
  return kind === "file" ? null : { src, kind };
}

/** A video plays muted while hovered, and rests on its first frame. */
function CoverVideo({
  src,
  className,
}: {
  src: string;
  className: string;
}): ReactNode {
  return (
    <video
      src={src}
      muted
      loop
      playsInline
      preload="metadata"
      aria-hidden
      onMouseEnter={(event) =>
        void event.currentTarget.play().catch(() => undefined)
      }
      onMouseLeave={(event) => {
        event.currentTarget.pause();
        event.currentTarget.currentTime = 0;
      }}
      className={className}
    />
  );
}

function Cover({
  resource,
  fixed,
}: {
  resource: Resource;
  /** Grid: a fixed 16:10 box; masonry: the picture's own height (L-546:
   * shown in full; only very long pictures stop at 56rem, from the top). */
  fixed: boolean;
}): ReactNode {
  const cover = coverOf(resource);
  const [broken, setBroken] = useState(false);
  // The picture may still be on its way from another device (L-578).
  useEffect(
    () => (broken ? subscribeArrivals(() => setBroken(false)) : undefined),
    [broken],
  );
  if (!cover || broken) return null;
  const sizing = fixed
    ? "aspect-[16/10] w-full object-cover"
    : "block h-auto max-h-[56rem] w-full object-cover object-top";
  return (
    <div className="relative overflow-hidden rounded-t-[11px] bg-content/5 outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10">
      {cover.kind === "video" ? (
        <CoverVideo src={cover.src} className={sizing} />
      ) : (
        <img
          src={cover.src}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setBroken(true)}
          className={`${sizing} transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:scale-[1.02]`}
        />
      )}
      {cover.kind === "video" ? (
        <span className="absolute bottom-2 left-2 grid size-6 place-items-center rounded-md bg-black/45 text-white backdrop-blur">
          <Video aria-hidden className="size-3.5" strokeWidth={1.8} />
        </span>
      ) : null}
    </div>
  );
}

function Meta({ resource }: { resource: Resource }): ReactNode {
  const Icon = TYPE_ICON[resource.type];
  const host = hostOf(resource.url);
  return (
    <div className="flex min-w-0 items-center gap-1.5 text-[11px] text-content/50">
      {resource.favicon ? (
        <img
          src={resource.favicon}
          alt=""
          className="size-3.5 shrink-0 rounded-sm"
        />
      ) : (
        <Icon aria-hidden className="size-3.5 shrink-0" strokeWidth={1.7} />
      )}
      <span className="min-w-0 truncate">
        {host || TYPE_META[resource.type].label}
      </span>
      {resource.repo?.stars !== undefined ? (
        <span className="flex shrink-0 items-center gap-0.5 tabular-nums">
          <Star aria-hidden className="size-3" strokeWidth={1.7} />
          {Intl.NumberFormat("en", { notation: "compact" }).format(
            resource.repo.stars,
          )}
        </span>
      ) : null}
      <span className="ml-auto flex shrink-0 items-center gap-1.5">
        <ResourceFetchMark resource={resource} />
        <ResourceAnalysisMark resource={resource} />
      </span>
    </div>
  );
}

function Footer({ resource }: { resource: Resource }): ReactNode {
  if (!resource.tags.length && !resource.comments.length && !resource.linked)
    return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1">
      {resource.linked ? (
        <span className="flex items-center gap-1 rounded-md bg-content/5 px-1.5 py-0.5 text-[10px] text-content/50">
          <Bookmark aria-hidden className="size-2.5" strokeWidth={1.8} />
          {resource.linked.kind === "prompt"
            ? "Saved prompt"
            : resource.linked.kind === "glossary"
              ? "Glossary"
              : "Bookmark"}
        </span>
      ) : null}
      {resource.tags.slice(0, 4).map((tag) => (
        <span
          key={tag}
          className="rounded-md bg-content/5 px-1.5 py-0.5 text-[10px] text-content/55"
        >
          #{tag}
        </span>
      ))}
      {resource.comments.length ? (
        <span className="ml-auto flex items-center gap-0.5 text-[10px] tabular-nums text-content/45">
          <MessageSquare aria-hidden className="size-3" strokeWidth={1.7} />
          {resource.comments.length}
        </span>
      ) : null}
    </div>
  );
}

const TEXT_TYPES: readonly ResourceType[] = [
  "prompt",
  "idea",
  "term",
  "keyword",
  "text",
  "skill",
];

function excerpt(resource: Resource): string {
  const page = contentExcerpt(resource.content);
  return (
    resource.text ??
    // A post says more than X's description of it.
    (resource.content?.kind === "post" && page ? page : undefined) ??
    resource.description ??
    resource.repo?.description ??
    resource.notes.split("\n").find((line) => line.trim()) ??
    page
  ).trim();
}

function Body({
  resource,
  compact,
}: {
  resource: Resource;
  compact: boolean;
}): ReactNode {
  const isText = TEXT_TYPES.includes(resource.type) && !coverOf(resource);
  const text = excerpt(resource);
  return (
    <div className="flex min-w-0 flex-col gap-1 p-3">
      <Meta resource={resource} />
      <h3
        className={`min-w-0 font-medium text-content [text-wrap:pretty] ${
          resource.type === "term" || resource.type === "keyword"
            ? "text-[15px] leading-5"
            : "text-[13px] leading-[18px]"
        } ${compact ? "line-clamp-1" : "line-clamp-2"}`}
      >
        {resource.title}
      </h3>
      {text && text !== resource.title ? (
        <p
          className={`min-w-0 whitespace-pre-line text-[12px] leading-[17px] text-content/60 ${
            isText && !compact
              ? "line-clamp-6 border-l-2 border-content/10 pl-2"
              : compact
                ? "line-clamp-2"
                : "line-clamp-3"
          }`}
        >
          {text}
        </p>
      ) : null}
      {compact ? null : <Footer resource={resource} />}
    </div>
  );
}

/** The tick in the corner while picking. */
function Tick({ on }: { on: boolean }): ReactNode {
  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute right-2 top-2 z-10 grid size-5 place-items-center rounded-full border transition-[transform,background-color,border-color,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] ${
        on
          ? "scale-100 border-transparent bg-accent text-white opacity-100"
          : "scale-90 border-content/25 bg-black/20 text-transparent opacity-0 backdrop-blur group-hover:opacity-100"
      }`}
    >
      <Check className="size-3" strokeWidth={2.4} />
    </span>
  );
}

/**
 * One resource. In `pick` mode a click ticks it; otherwise it opens. The
 * whole card is one button, so it works with Tab and Enter.
 */
export function ResourceCard({
  resource,
  layout,
  selected = false,
  pick = false,
  compact = false,
  onActivate,
}: {
  resource: Resource;
  layout: ResourceLayout;
  selected?: boolean;
  pick?: boolean;
  compact?: boolean;
  onActivate: (resource: Resource) => void;
}): ReactNode {
  const label = `${TYPE_META[resource.type].label}: ${resource.title}`;
  if (layout === "list") {
    const cover = coverOf(resource);
    const Icon = TYPE_ICON[resource.type];
    return (
      <div className="group relative">
      <button
        type="button"
        aria-label={label}
        aria-pressed={pick ? selected : undefined}
        onClick={() => onActivate(resource)}
        className={`relative flex w-full min-w-0 items-center gap-3 rounded-lg px-2.5 py-2 text-left outline-none transition-[background-color] duration-150 hover:bg-content/5 focus-visible:ring-1 focus-visible:ring-accent ${
          selected ? "bg-accent/10" : ""
        }`}
      >
        <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-md border border-content/10 bg-content/5 text-content/55">
          {cover?.kind === "image" ? (
            <img
              src={cover.src}
              alt=""
              loading="lazy"
              decoding="async"
              className="size-full object-cover"
            />
          ) : resource.favicon ? (
            <img src={resource.favicon} alt="" className="size-4 rounded-sm" />
          ) : (
            <Icon aria-hidden className="size-4" strokeWidth={1.7} />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium text-content">
            {resource.title}
          </span>
          <span className="block truncate text-[11px] text-content/50">
            {[
              TYPE_META[resource.type].label,
              hostOf(resource.url),
              excerpt(resource),
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
        {resource.tags.length ? (
          <span className="hidden shrink-0 gap-1 md:flex">
            {resource.tags.slice(0, 3).map((tag) => (
              <span
                key={tag}
                className="rounded-md bg-content/5 px-1.5 py-0.5 text-[10px] text-content/55"
              >
                #{tag}
              </span>
            ))}
          </span>
        ) : null}
        <ResourceFetchMark resource={resource} />
        <ResourceAnalysisMark resource={resource} />
        {pick ? (
          <span
            aria-hidden
            className={`grid size-5 shrink-0 place-items-center rounded-full border transition-[background-color,border-color] duration-150 ${
              selected
                ? "border-transparent bg-accent text-white"
                : "border-content/25 text-transparent"
            }`}
          >
            <Check className="size-3" strokeWidth={2.4} />
          </span>
        ) : null}
      </button>
      {pick ? null : (
        <ResourceCardActions
          resource={resource}
          className="absolute right-2 top-1/2 -translate-y-1/2"
        />
      )}
      </div>
    );
  }
  return (
    <div
      className={`group relative min-w-0 ${layout === "masonry" ? "mb-3 break-inside-avoid" : "h-full"}`}
    >
    <button
      type="button"
      aria-label={label}
      aria-pressed={pick ? selected : undefined}
      onClick={() => onActivate(resource)}
      className={`relative flex w-full min-w-0 flex-col overflow-hidden rounded-xl border bg-content/5 text-left outline-none backdrop-blur-xl transition-[transform,border-color,background-color,box-shadow] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] hover:border-content/20 hover:bg-content/[0.07] focus-visible:ring-1 focus-visible:ring-accent active:scale-[0.98] ${
        selected
          ? "border-accent/70 shadow-[0_0_0_1px_var(--color-accent)]"
          : "border-content/10"
      } ${layout === "masonry" ? "" : "h-full"}`}
    >
      {pick ? <Tick on={selected} /> : null}
      <Cover resource={resource} fixed={layout === "grid"} />
      <Body resource={resource} compact={compact} />
    </button>
    {pick ? null : (
      <ResourceCardActions
        resource={resource}
        className="absolute right-2 top-2 z-10"
      />
    )}
    </div>
  );
}
