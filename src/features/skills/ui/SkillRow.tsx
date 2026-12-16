import { memo, useRef, useState, type ReactNode, type Ref } from "react";
import {
  ChevronDown,
  Copy,
  Eye,
  ExternalLink,
  Folder,
  PowerOff,
  RefreshCw,
  Trash2,
} from "../../../shared/ui/icons";
import type { IconComponent } from "../../../shared/ui/icons";
import { RevealHeight } from "../../../shared/ui/RevealHeight";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { Toggle } from "../../../shared/ui/Toggle";
import { HarnessIcon } from "../../sessions/ui/HarnessIcon";
import type { HarnessId } from "../../sessions/model/session";
import { SKILL_TYPE_LABELS, type SkillType } from "../model/skillTypes";
import type { SkillPlaces } from "../model/skills";

/** The provider mark for a skill folder's source, where there is one. */
const PROVIDER_HARNESS: Record<string, HarnessId> = {
  claude: "claude",
  codex: "codex",
  cursor: "cursor",
  opencode: "opencode",
  pi: "pi",
  omp: "omp",
  fx: "fx",
  grok: "grok",
  hermes: "hermes",
  devin: "devin",
  antigravity: "antigravity-cli",
};

/**
 * Fork (L-521): one skill as a row in the list. The name and the eye open the
 * full preview, as they always did; the chevron opens the row in place to show
 * where the file lives and what the whole description says.
 *
 * Fork (L-525): the closed row carries only the name, the description and the
 * type, at the sizes a Settings row uses. The provider switches, Sync and
 * Delete live in the opened row, never on hover, and each provider is a full
 * width row with its switch at the right edge.
 *
 * Fork (L-526): the closed row reads as a card — the name as its heading with
 * the marks of the providers that hold it at the right end, the description on
 * the line below. The type pill moved into the opened row, where it has space.
 *
 * Memoized (see `sameRow`): opening one row re-renders only that row, not the
 * whole list, so the reveal starts on the next frame.
 */
export const SkillRow = memo(function SkillRow({
  icon: Icon,
  name,
  description,
  providers,
  sources,
  type,
  typeIsMine,
  path,
  lock,
  hidden,
  uses,
  open,
  previewOpen,
  busy,
  draggable,
  places,
  placesBusy,
  nameRef,
  eyeRef,
  onDragStart,
  onWarm,
  onToggle,
  onPreview,
  onOpenFile,
  onPickType,
  onPickIcon,
  onTurnOff,
  onSync,
  onDelete,
  onProvider,
  onCopyToLibrary,
}: {
  icon: IconComponent;
  name: string;
  description: string;
  providers: readonly string[];
  /** The raw folder sources behind `providers`, for their marks. */
  sources: readonly string[];
  type: SkillType;
  /** True when the user chose the type, so the pill is not a guess. */
  typeIsMine: boolean;
  path: string;
  lock: "plugin" | "synced" | null;
  hidden: boolean;
  uses: number | null;
  open: boolean;
  previewOpen: boolean;
  busy: boolean;
  draggable: boolean;
  /** Where this skill is right now. Loaded when the row opens. */
  places: SkillPlaces | null;
  placesBusy: boolean;
  nameRef: Ref<HTMLButtonElement>;
  eyeRef: Ref<HTMLButtonElement>;
  onDragStart: () => void;
  /** The pointer or focus reached the row: load its places ahead of a click. */
  onWarm: () => void;
  onToggle: () => void;
  onPreview: (from: "name" | "icon") => void;
  onOpenFile: () => void;
  onPickType: (anchor: HTMLElement) => void;
  onPickIcon: (anchor: HTMLElement) => void;
  onTurnOff: (() => void) | null;
  onSync: () => void;
  onDelete: () => void;
  onProvider: (provider: string, on: boolean) => void;
  onCopyToLibrary: (() => void) | null;
}): ReactNode {
  const typeButton = useRef<HTMLButtonElement>(null);
  const iconButton = useRef<HTMLButtonElement>(null);
  // The description stays cut to one line with "…" until the box around it
  // has finished folding, so closing doesn't snap the text first.
  const [clamped, setClamped] = useState(!open);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setClamped(false);
    else if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
      setClamped(true);
  }
  return (
    <li
      // Rows off screen skip layout and paint, so the rows below an opening
      // one move cheaply on every frame.
      className={`[contain-intrinsic-size:auto_62px] [content-visibility:auto] ${hidden ? "opacity-50" : ""}`}
      onPointerEnter={onWarm}
      draggable={draggable}
      onDragStart={(event) => {
        event.dataTransfer.setData("text/plain", name);
        event.dataTransfer.effectAllowed = "move";
        onDragStart();
      }}
    >
      {/* Top-aligned with a fixed offset, so the icon, eye and chevron sit where
          they did closed (centred on two lines) when the description opens. */}
      <div className="flex items-start gap-3 px-4 py-3">
        <button
          type="button"
          ref={iconButton}
          title={`Change the icon for ${name}`}
          aria-label={`Change the icon for ${name}`}
          onClick={() => iconButton.current && onPickIcon(iconButton.current)}
          className="mt-1.25 grid size-7 shrink-0 place-items-center rounded-md text-content/55 transition-colors hover:bg-content/10 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Icon className="size-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              ref={nameRef}
              title={`Preview ${name}`}
              aria-expanded={previewOpen}
              onClick={() => onPreview("name")}
              className="min-w-0 truncate rounded px-0.5 text-left text-[14px] font-semibold leading-tight text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {name}
            </button>
            {lock ? (
              <span className="shrink-0 rounded-full bg-content/10 px-2 py-0.5 text-[11px] font-medium text-content/55">
                {lock === "plugin" ? "Plugin" : "Synced"}
              </span>
            ) : null}
            {hidden ? (
              <span
                title="Hidden in MonoCode"
                className="shrink-0 rounded-full bg-content/10 px-2 py-0.5 text-[11px] text-content/55"
              >
                Hidden
              </span>
            ) : null}
            <span className="ml-auto flex shrink-0 items-center gap-2">
              {uses ? (
                <span className="text-[12px] text-content/40 tabular-nums">
                  {uses} {uses === 1 ? "use" : "uses"}
                </span>
              ) : null}
              <span
                aria-label={`On in ${providers.join(", ")}`}
                title={`On in ${providers.join(", ")}`}
                className="flex items-center gap-1.5 text-content/45"
              >
                {sources.map((source) =>
                  PROVIDER_HARNESS[source] ? (
                    <HarnessIcon
                      key={source}
                      harness={PROVIDER_HARNESS[source]}
                      className="size-3.5"
                    />
                  ) : (
                    <Folder
                      key={source}
                      className="size-3.5"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  ),
                )}
              </span>
            </span>
          </div>
          {/* Fork (L-525): open, the one line grows into the whole description
              in place, so it isn't shown twice. Its box eases from one line to
              its full height, in step with the reveal below. */}
          <div
            className={`mt-1 overflow-hidden text-[12px] leading-snug transition-[height] [interpolate-size:allow-keywords] motion-reduce:transition-none ${
              open
                ? "h-auto duration-240 ease-[cubic-bezier(0.2,0,0,1)]"
                : "h-lh duration-180 ease-[cubic-bezier(0.4,0,1,1)]"
            }`}
            onTransitionEnd={(event) => {
              if (event.target === event.currentTarget && !open) setClamped(true);
            }}
          >
            <button
              type="button"
              aria-expanded={open}
              aria-label={`${open ? "Close" : "Open"} the details for ${name}`}
              onClick={onToggle}
              onFocus={onWarm}
              className={`block w-full rounded px-0.5 text-left transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent ${
                open ? "text-content/60 [text-wrap:pretty]" : "text-content/45"
              } ${clamped ? "line-clamp-1" : ""}`}
            >
              {description}
            </button>
          </div>
        </div>
        <button
          type="button"
          ref={eyeRef}
          aria-label={`Preview skill ${name}`}
          title="Preview skill"
          aria-expanded={previewOpen}
          onClick={() => onPreview("icon")}
          className="mt-1.25 grid size-7 shrink-0 place-items-center rounded-md text-content/40 hover:bg-content/10 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Eye className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-hidden="true"
          tabIndex={-1}
          onClick={onToggle}
          className="mt-1.25 grid size-7 shrink-0 place-items-center rounded-md text-content/40 hover:bg-content/10 hover:text-content"
        >
          <ChevronDown
            aria-hidden
            strokeWidth={1.75}
            className={`size-3.5 transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none ${open ? "" : "-rotate-90"}`}
          />
        </button>
      </div>
      <RevealHeight open={open}>
        <div className="space-y-3 px-4 pb-4 pl-[2.75rem]">
          {/* Fork (L-545): type, file and every action on one line. */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              ref={typeButton}
              title={
                typeIsMine ? "Your choice" : "Worked out from the name — click to change"
              }
              aria-label={`Type for ${name}: ${SKILL_TYPE_LABELS[type]}`}
              onClick={() => typeButton.current && onPickType(typeButton.current)}
              className={`shrink-0 rounded-full px-2 py-0.5 text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                typeIsMine
                  ? "bg-accent/15 text-content/80 hover:bg-accent/25"
                  : "bg-content/10 text-content/55 hover:bg-content/20"
              }`}
            >
              {SKILL_TYPE_LABELS[type]}
            </button>
            <p
              className="min-w-0 flex-1 truncate font-mono text-[11px] text-content/40"
              title={path}
            >
              {path}
            </p>
            <span className="flex shrink-0 items-center gap-1">
              <SecondaryButton
                aria-label={`Open ${name}'s SKILL.md`}
                title="Open file"
                onClick={onOpenFile}
              >
                <ExternalLink className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
              </SecondaryButton>
              <SecondaryButton
                aria-label={`Sync ${name} to every provider`}
                title="Sync: add to every provider, including ones switched off below"
                disabled={busy}
                onClick={onSync}
              >
                <RefreshCw className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
              </SecondaryButton>
              {onCopyToLibrary ? (
                <SecondaryButton
                  aria-label={`Copy ${name} to your library`}
                  title="Copy to library"
                  disabled={busy}
                  onClick={onCopyToLibrary}
                >
                  <Copy className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                </SecondaryButton>
              ) : null}
              {onTurnOff ? (
                <SecondaryButton
                  aria-label={`Turn off ${name}`}
                  title="Turn off everywhere (Turn on brings it back)"
                  disabled={busy}
                  onClick={onTurnOff}
                >
                  <PowerOff className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                </SecondaryButton>
              ) : null}
              <SecondaryButton
                danger
                aria-label={`Delete ${name}`}
                title="Delete"
                disabled={busy}
                onClick={onDelete}
              >
                <Trash2 className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
              </SecondaryButton>
            </span>
          </div>
          {open ? (
            <div className="overflow-hidden rounded-lg border border-content/10 bg-content/[0.03]">
              <p className="border-b border-content/5 px-3 py-2 text-[12px] font-medium text-content/70">
                In these providers
              </p>
              {placesBusy && !places ? (
                <p className="px-3 py-2.5 text-[12px] text-content/40">Looking…</p>
              ) : null}
              {places && places.library === null ? (
                <p className="border-b border-content/5 px-3 py-2.5 text-[12px] text-content/50">
                  Not in your library yet, so it cannot be switched. Press Sync to
                  take it in.
                </p>
              ) : null}
              {(places?.slots ?? []).map((slot) => (
                <div
                  key={slot.id}
                  className="flex items-center gap-4 border-b border-content/5 px-3 py-2.5 last:border-b-0"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-medium text-content">
                      {slot.label}
                    </div>
                    <div
                      className="mt-0.5 truncate font-mono text-[11px] text-content/40"
                      title={slot.on ? slot.paths.join(" · ") : undefined}
                    >
                      {slot.on ? slot.paths.join(" · ") : "Not there"}
                    </div>
                  </div>
                  <Toggle
                    label={`${slot.label} has ${name}`}
                    on={slot.on}
                    disabled={busy || places?.library === null}
                    onChange={(next) => onProvider(slot.id, next)}
                  />
                </div>
              ))}
              {places && places.project.length > 0 ? (
                <p className="border-b border-content/5 px-3 py-2.5 text-[12px] text-content/45 last:border-b-0">
                  {places.project.length === 1
                    ? "1 copy"
                    : `${places.project.length} copies`}{" "}
                  in this project, which sync never touches.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      </RevealHeight>
    </li>
  );
}, sameRow);

/**
 * Rows compare everything but their handlers. The page passes new closures on
 * every render, but they only forward to the page's latest functions (see
 * `live` in SkillsPage), so a kept one still does the right thing. A handler
 * that comes or goes (`onTurnOff`, `onCopyToLibrary`) still re-renders.
 */
function sameRow(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): boolean {
  const keys = Object.keys(after);
  if (keys.length !== Object.keys(before).length) return false;
  return keys.every((key) => {
    const a = before[key];
    const b = after[key];
    if (typeof a === "function" || typeof b === "function")
      return typeof a === typeof b;
    return Object.is(a, b);
  });
}
