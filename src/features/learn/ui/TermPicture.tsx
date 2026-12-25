import { useId, useMemo, useState, type ReactNode } from "react";
import { Check, X } from "../../../shared/ui/icons";
import { dragScene, dragState, picturePanels, pictureSteps, pictureText, type Drag, type Picture } from "../model/cards/pictures";
import { useSteps } from "./motion";
import { FOCUS_RING } from "./parts";
import { SceneView } from "./SceneView";

const PAIR_WIDTH = 320;
const WIDE_WIDTH = 480;

/** A label with a tick or a cross, so right and wrong never rest on colour alone. */
export function SideLabel({ label, good }: { label: string; good?: boolean }): ReactNode {
  const Mark = good ? Check : X;
  return (
    <span className="flex items-start justify-center gap-1.5 text-[12px] leading-snug text-content/75">
      {good === undefined ? null : (
        <Mark
          role="img"
          aria-label={good ? "Right:" : "Wrong:"}
          className={`mt-0.5 size-3.5 shrink-0 ${good ? "text-diff-add" : "text-diff-del"}`}
          strokeWidth={2}
        />
      )}
      <span className="min-w-0 text-balance">{label}</span>
    </span>
  );
}

/** The picture on a term's card: one drawing, two side by side, or steps to go through. */
export function TermPicture({ picture, moving }: { picture: Picture; moving: boolean }): ReactNode {
  const steps = useMemo(() => pictureSteps(picture), [picture]);
  const { step, pick } = useSteps(steps.length, moving);
  const panels = useMemo(() => picturePanels(picture, step), [picture, step]);
  const single = panels.length === 1;
  return (
    <div role="group" aria-label={pictureText(picture)} className="flex flex-col gap-3">
      <div className={single ? "" : "grid grid-cols-2 gap-4"}>
        {panels.map((panel, index) => (
          <figure key={index} className="flex min-w-0 flex-col gap-2">
            <SceneView scene={panel.scene} moving={moving} maxWidth={single ? WIDE_WIDTH : PAIR_WIDTH} />
            {panel.label ? (
              <figcaption>
                <SideLabel label={panel.label} good={panel.good} />
              </figcaption>
            ) : null}
          </figure>
        ))}
      </div>
      {steps.length > 1 ? (
        <div className="flex flex-col items-center gap-1">
          <p className="flex min-h-10 max-w-[480px] items-center text-balance text-center text-[13px] leading-snug text-content/80">
            {steps[step]}
          </p>
          <div role="group" aria-label="Steps" className="flex">
            {steps.map((text, index) => (
              <button
                key={index}
                type="button"
                aria-label={`Step ${index + 1}: ${text}`}
                aria-current={index === step ? "step" : undefined}
                onClick={() => pick(index)}
                className={`group flex size-7 items-center justify-center rounded-md ${FOCUS_RING}`}
              >
                <span
                  className={`size-2 rounded-full transition-[scale,background-color] duration-150 ${
                    index === step ? "scale-125 bg-content" : "bg-content/25 group-hover:bg-content/50"
                  }`}
                />
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** One big drawing with a slider: starts wrong, and says when it's right. */
export function DragPicture({
  picture,
  drag,
  moving,
}: {
  picture: Extract<Picture, { kind: "value" }>;
  drag: Drag;
  moving: boolean;
}): ReactNode {
  const id = useId();
  const [value, setValue] = useState(picture.values[0]);
  const scene = useMemo(() => dragScene(picture, value), [picture, value]);
  const state = dragState(drag, value);
  return (
    <div className="flex flex-col gap-3">
      <SceneView scene={scene} moving={moving} maxWidth={WIDE_WIDTH} />
      <div className="mx-auto flex w-full max-w-[480px] flex-col gap-2">
        <label htmlFor={id} className="text-[12px] text-content/60">
          Drag to fix it: {drag.label.toLowerCase()}
        </label>
        <div className="flex h-7 items-center gap-3">
          <input
            id={id}
            type="range"
            min={drag.min}
            max={drag.max}
            value={value}
            onChange={(event) => setValue(Number(event.target.value))}
            className={`sidebar-opacity-slider min-w-0 flex-1 ${FOCUS_RING}`}
          />
          <span className="w-9 text-right text-[12px] tabular-nums text-content/70">{value}</span>
        </div>
        <div role="status" className="flex min-h-9 justify-center">
          <SideLabel label={drag[state]} good={state === "done"} />
        </div>
      </div>
    </div>
  );
}
