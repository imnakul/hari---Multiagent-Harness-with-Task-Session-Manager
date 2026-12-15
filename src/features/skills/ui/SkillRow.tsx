import { useRef, type ReactNode, type Ref } from "react";
import {
  ChevronDown,
  Copy,
  Eye,
  ExternalLink,
  Folder,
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
 */
export function SkillRow({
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
  onToggle,
  onPreview,
  onOpenFile,
  onPickType,
  onPickIcon,
  onTurnOff,
  onSync,
  onDelete,
  onProvider,
  onAllProviders,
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
  onToggle: () => void;
  onPreview: (from: "name" | "icon") => void;
  onOpenFile: () => void;
  onPickType: (anchor: HTMLElement) => void;
  onPickIcon: (anchor: HTMLElement) => void;
  onTurnOff: (() => void) | null;
  onSync: () => void;
  onDelete: () => void;
  onProvider: (provider: string, on: boolean) => void;
  onAllProviders: (on: boolean) => void;
  onCopyToLibrary: (() => void) | null;
}): ReactNode {
  const typeButton = useRef<HTMLButtonElement>(null);
  const iconButton = useRef<HTMLButtonElement>(null);
  return (
    <li
      className={hidden ? "opacity-50" : ""}
      draggable={draggable}
      onDragStart={(event) => {
        event.dataTransfer.setData("text/plain", name);
        event.dataTransfer.effectAllowed = "move";
        onDragStart();
      }}
    >
      <div className="flex items-center gap-3 px-4 py-3">
        <button
          type="button"
          ref={iconButton}
          title={`Change the icon for ${name}`}
          aria-label={`Change the icon for ${name}`}
          onClick={() => iconButton.current && onPickIcon(iconButton.current)}
          className="grid size-7 shrink-0 place-items-center rounded-md text-content/55 transition-colors hover:bg-content/10 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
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
          <button
            type="button"
            aria-expanded={open}
            aria-label={`${open ? "Close" : "Open"} the details for ${name}`}
            onClick={onToggle}
            className="mt-1 block w-full truncate rounded px-0.5 text-left text-[12px] leading-snug text-content/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {description}
          </button>
        </div>
        <button
          type="button"
          ref={eyeRef}
          aria-label={`Preview skill ${name}`}
          title="Preview skill"
          aria-expanded={previewOpen}
          onClick={() => onPreview("icon")}
          className="grid size-7 shrink-0 place-items-center rounded-md text-content/40 hover:bg-content/10 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Eye className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-hidden="true"
          tabIndex={-1}
          onClick={onToggle}
          className="grid size-7 shrink-0 place-items-center rounded-md text-content/40 hover:bg-content/10 hover:text-content"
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
          {description ? (
            <p className="text-[12px] leading-relaxed text-content/60">
              {description}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] text-content/45">Type</span>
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
          </div>
          <p className="truncate font-mono text-[11px] text-content/40" title={path}>
            {path}
          </p>
          {open ? (
            <div className="overflow-hidden rounded-lg border border-content/10 bg-content/[0.03]">
              <div className="flex items-center justify-between gap-4 border-b border-content/5 px-3 py-2">
                <p className="text-[12px] font-medium text-content/70">
                  In these providers
                </p>
                {places && places.slots.some((slot) => slot.on) ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onAllProviders(false)}
                    className="shrink-0 rounded px-1 text-[12px] text-content/45 underline-offset-2 hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-40"
                  >
                    Switch every provider off
                  </button>
                ) : null}
              </div>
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
                  className="flex items-center gap-4 border-b border-content/5 px-3 py-2.5"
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
                <p className="border-b border-content/5 px-3 py-2.5 text-[12px] text-content/45">
                  {places.project.length === 1
                    ? "1 copy"
                    : `${places.project.length} copies`}{" "}
                  in this project, which sync never touches.
                </p>
              ) : null}
              <p className="px-3 py-2 text-[12px] text-content/40">
                Sync adds this skill to every provider, including ones switched off
                here.
              </p>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <SecondaryButton onClick={onOpenFile}>
              <ExternalLink className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
              Open file
            </SecondaryButton>
            <SecondaryButton
              aria-label={`Sync ${name} to every provider`}
              disabled={busy}
              onClick={onSync}
            >
              <RefreshCw className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
              Sync
            </SecondaryButton>
            {onCopyToLibrary ? (
              <SecondaryButton disabled={busy} onClick={onCopyToLibrary}>
                <Copy className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                Copy to library
              </SecondaryButton>
            ) : null}
            {onTurnOff ? (
              <SecondaryButton disabled={busy} onClick={onTurnOff}>
                Turn off
              </SecondaryButton>
            ) : null}
            <span className="truncate text-[12px] text-content/40">
              {providers.join(" · ")}
            </span>
            <span className="ml-auto">
              <SecondaryButton
                danger
                aria-label={`Delete ${name}`}
                disabled={busy}
                onClick={onDelete}
              >
                <Trash2 className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                Delete
              </SecondaryButton>
            </span>
          </div>
        </div>
      </RevealHeight>
    </li>
  );
}
