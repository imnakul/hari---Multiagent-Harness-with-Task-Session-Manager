import {
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react";
import { Popover } from "../../../shared/ui/Popover";
import { Toggle } from "../../../shared/ui/Toggle";
import {
  ChevronDown,
  Crosshair,
  Repeat,
  TypeCursor,
} from "../../../shared/ui/icons";
import { PROMPT_MODE_META, type PromptMode } from "../model/promptModes";
import {
  loadPromptImproveSettings,
  savePromptImproveSettings,
  subscribePromptImproveSettings,
} from "../model/promptImproveStore";
import {
  promptModeShortcutLabel,
  type PromptImprove,
} from "./usePromptImprove";

const MODE_ICONS: Record<Exclude<PromptMode, "improve">, typeof Repeat> = {
  reframe: Repeat,
  sharpen: Crosshair,
};

const MENU_ROW =
  "flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left text-content outline-none transition-[background-color] duration-150 hover:bg-content/10 focus-visible:bg-content/10 disabled:pointer-events-none disabled:opacity-40";

/** The kbd chip on a menu row; the theme's quiet chip look. */
export function ShortcutChip({ label }: { label: string }): ReactNode {
  return (
    <kbd className="shrink-0 rounded border border-content/10 bg-content/5 px-1.5 py-0.5 font-sans text-[10px] leading-4 text-content/55 tabular-nums">
      {label}
    </kbd>
  );
}

function ModeRow({
  mode,
  improve,
  onPicked,
}: {
  mode: Exclude<PromptMode, "improve">;
  improve: PromptImprove;
  onPicked: () => void;
}): ReactNode {
  const meta = PROMPT_MODE_META[mode];
  const Icon = MODE_ICONS[mode];
  const shortcut = promptModeShortcutLabel(mode);
  return (
    <button
      type="button"
      role="menuitem"
      data-shared-hover-item
      disabled={improve.blockReason !== null}
      title={improve.blockReason ?? undefined}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        onPicked();
        improve.run(mode);
      }}
      className={MENU_ROW}
    >
      <span className="grid size-7 shrink-0 place-items-center rounded-md border border-content/10 bg-content/5 text-content/80">
        <Icon aria-hidden className="size-3.5" strokeWidth={1.7} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-medium">{meta.label}</span>
        <span className="block text-[11px] leading-4 text-content/50">
          {meta.description}
        </span>
      </span>
      {shortcut ? <ShortcutChip label={shortcut} /> : null}
    </button>
  );
}

/**
 * The arrow beside ✨ (fork, L-498): Reframe, Sharpen and the Autocomplete
 * switch. ✨ itself stays one click for Improve.
 */
export function PromptModeMenu({
  improve,
  anchor,
}: {
  improve: PromptImprove;
  anchor: RefObject<HTMLDivElement | null>;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const settings = useSyncExternalStore(
    subscribePromptImproveSettings,
    loadPromptImproveSettings,
  );
  return (
    <>
      <button
        type="button"
        aria-label="More ways to rewrite this prompt"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Reframe, Sharpen, Autocomplete"
        disabled={improve.running}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOpen((value) => !value)}
        className={`grid h-6.5 w-4 shrink-0 place-items-center rounded-md outline-none transition-[transform,background-color,color] duration-150 focus-visible:ring-1 focus-visible:ring-accent active:scale-96 disabled:opacity-40 ${
          open
            ? "bg-selection-emphasis text-content"
            : "text-content/45 hover:bg-selection-hover hover:text-content"
        }`}
      >
        <ChevronDown
          aria-hidden
          strokeWidth={1.8}
          className={`size-3 transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open ? (
        <Popover
          anchor={anchor}
          side="top"
          align="end"
          width={288}
          onDismiss={() => setOpen(false)}
          data-prompt-mode-menu
          className="p-1.5"
        >
          <p className="px-2 pb-1 pt-0.5 text-[10px] font-medium uppercase tracking-wide text-content/40">
            Improve prompt
          </p>
          <div role="menu" aria-label="Rewrite modes">
            <ModeRow
              mode="reframe"
              improve={improve}
              onPicked={() => setOpen(false)}
            />
            <ModeRow
              mode="sharpen"
              improve={improve}
              onPicked={() => setOpen(false)}
            />
          </div>
          <div className="mx-2 my-1 h-px bg-content/10" />
          <div className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-content">
            <span className="grid size-7 shrink-0 place-items-center rounded-md border border-content/10 bg-content/5 text-content/80">
              <TypeCursor aria-hidden className="size-3.5" strokeWidth={1.7} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-medium">
                Autocomplete
              </span>
              <span className="block text-[11px] leading-4 text-content/50">
                Suggestions while typing · Tab accepts
              </span>
            </span>
            <Toggle
              label="Autocomplete"
              on={settings.autocomplete}
              onChange={(autocomplete) =>
                savePromptImproveSettings({
                  ...loadPromptImproveSettings(),
                  autocomplete,
                })
              }
            />
          </div>
        </Popover>
      ) : null}
    </>
  );
}
