import type { ReactNode } from "react";
import { SegmentedSwitch, type SegmentedOption } from "../../../shared/ui/SegmentedSwitch";
import type { VisualMode } from "../model/visualAnswers";

export const VISUAL_MODE_LABELS: Record<VisualMode, string> = {
  auto: "Auto",
  on: "On",
  off: "Off",
};

/** One line on what a mode does, for menus and hover text. */
export const VISUAL_MODE_HINTS: Record<VisualMode, string> = {
  auto: "The agent adds one when it reads quicker",
  on: "Added whenever an answer has structure",
  off: "Text only",
};

const OPTIONS: readonly SegmentedOption<VisualMode>[] = [
  { id: "auto", label: VISUAL_MODE_LABELS.auto },
  { id: "on", label: VISUAL_MODE_LABELS.on },
  { id: "off", label: VISUAL_MODE_LABELS.off },
];

const NEXT: Record<VisualMode, VisualMode> = { auto: "on", on: "off", off: "auto" };

export function VisualModeSwitch({
  mode,
  onChange,
}: {
  mode: VisualMode;
  onChange: (mode: VisualMode) => void;
}): ReactNode {
  return (
    <SegmentedSwitch
      ariaLabel="Visual answers"
      options={OPTIONS}
      value={mode}
      onChange={onChange}
    />
  );
}

/**
 * Fork (L-575): the choice shown in a new chat's composer. In a narrow pane it
 * shrinks to one button that steps through the three modes.
 */
export function NewChatVisuals({
  mode,
  onChange,
}: {
  mode: VisualMode;
  onChange: (mode: VisualMode) => void;
}): ReactNode {
  return (
    <>
      <div
        className="hidden shrink-0 items-center gap-1.5 text-[11px] text-content/45 @lg/composer:flex"
        title={VISUAL_MODE_HINTS[mode]}
      >
        <span aria-hidden>Visuals</span>
        <VisualModeSwitch mode={mode} onChange={onChange} />
      </div>
      <button
        type="button"
        title={VISUAL_MODE_HINTS[mode]}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => onChange(NEXT[mode])}
        className="flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-[11px] text-content/45 hover:bg-content/10 hover:text-content/80 @lg/composer:hidden"
      >
        Visuals <span className="text-content/80">{VISUAL_MODE_LABELS[mode]}</span>
      </button>
    </>
  );
}
