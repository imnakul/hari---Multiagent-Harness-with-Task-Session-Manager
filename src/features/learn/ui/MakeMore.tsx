import { useRef, useState, type ReactNode } from "react";
import { Plus } from "../../../shared/ui/icons";
import { Popover } from "../../../shared/ui/Popover";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { Shimmer } from "../../../shared/ui/Shimmer";
import { DEFAULT_MAKE_MORE, isRunning, MAKE_MORE_COUNT, makeMoreJob } from "../model/jobKeys";
import { dismissLearnJob, makeMore, stopLearnJob, useLearnJobs } from "../model/learnJobs";
import { getLearnState, useLearnState } from "../model/learnStore";
import { MAKE_MORE_SETTING, TRACK_LABEL, type LearnTrack } from "../model/types";
import { useLearnPage } from "./learnPage";
import { FIELD, PrimaryButton } from "./parts";

/** Asks the chosen model for new questions, with instructions the person can edit. */
export function MakeMore({ track }: { track: LearnTrack }): ReactNode {
  const { agent, notify, save, remove } = useLearnPage();
  const stored = useLearnState().tables.setting.get(MAKE_MORE_SETTING);
  const jobs = useLearnJobs();
  const key = makeMoreJob(track);
  const job = jobs.get(key);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);

  const start = async (): Promise<void> => {
    if (saving) return;
    const instructions = text.trim();
    const isDefault = !instructions || instructions === DEFAULT_MAKE_MORE;
    setSaving(true);
    let kept = true;
    if (isDefault && stored) remove({ kind: "setting", value: stored }, "Instructions reset");
    else if (!isDefault && instructions !== stored?.text) {
      kept = await save({ kind: "setting", value: { id: MAKE_MORE_SETTING, text: instructions } });
    }
    setSaving(false);
    if (!kept) return;
    setOpen(false);
    const before = getLearnState().tables.question.size;
    await makeMore(track, agent);
    const added = getLearnState().tables.question.size - before;
    if (added > 0) notify({ text: `${added} new ${added === 1 ? noun.slice(0, -1) : noun} in ${TRACK_LABEL[track]}` });
  };

  const noun = track === "terminology" ? "cards" : "questions";

  if (isRunning(jobs, key)) {
    return (
      <div role="status" className="flex items-center gap-2 text-[12px]">
        <Shimmer>{`Writing ${noun}…`}</Shimmer>
        <SecondaryButton onClick={() => stopLearnJob(key)}>Stop</SecondaryButton>
      </div>
    );
  }
  return (
    <>
      <SecondaryButton
        ref={trigger}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setText(stored?.text ?? DEFAULT_MAKE_MORE);
          setOpen((value) => !value);
        }}
      >
        <Plus aria-hidden className="size-3.5" strokeWidth={1.75} />
        {job?.state === "failed" ? `Couldn't make ${noun}` : "Make more"}
      </SecondaryButton>
      {open ? (
        <Popover
          anchor={trigger}
          side="bottom"
          align="end"
          width={400}
          role="dialog"
          aria-label={`Make more ${noun}`}
          onDismiss={(reason) => {
            setOpen(false);
            if (reason === "escape") trigger.current?.focus();
          }}
        >
          <div className="flex flex-col gap-3 p-4">
            {job?.state === "failed" ? (
              <div className="flex items-start gap-3">
                <p role="alert" className="min-w-0 flex-1 text-[12px] text-red-400">
                  {job.message}
                </p>
                <SecondaryButton onClick={() => dismissLearnJob(key)}>Dismiss</SecondaryButton>
              </div>
            ) : null}
            <label className="flex flex-col gap-1.5 text-[12px] text-content/70">
              How to write the {noun}
              <textarea
                value={text}
                rows={9}
                onChange={(event) => setText(event.target.value)}
                className={`${FIELD} resize-none text-[12px]`}
              />
            </label>
            <p className="text-[11px] leading-relaxed text-content/45">
              Makes about {MAKE_MORE_COUNT} {noun} for {TRACK_LABEL[track]}, leaning on your weak topics. They are
              marked Unverified.
            </p>
            <div className="flex items-center justify-between gap-2">
              <SecondaryButton
                disabled={text === DEFAULT_MAKE_MORE}
                onClick={() => setText(DEFAULT_MAKE_MORE)}
              >
                Reset instructions
              </SecondaryButton>
              <PrimaryButton disabled={saving} onClick={() => void start()}>
                Make {noun}
              </PrimaryButton>
            </div>
          </div>
        </Popover>
      ) : null}
    </>
  );
}
