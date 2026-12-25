import type { ComponentPropsWithRef, ReactNode } from "react";
import { Bookmark, type IconComponent } from "../../../shared/ui/icons";
import { useLearnState } from "../model/learnStore";
import type { LearnSaved, LearnScore } from "../model/types";
import { useLearnPage } from "./learnPage";

export const FIELD =
  "w-full rounded-md border border-content/10 bg-content/[0.03] px-3 py-2 text-[13px] leading-relaxed text-content backdrop-blur-sm placeholder:text-content/35 focus:border-content/25 focus:outline-none";

export const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-accent";

type ButtonProps = Omit<ComponentPropsWithRef<"button">, "className">;

export function PrimaryButton({ type = "button", children, ...props }: ButtonProps): ReactNode {
  return (
    <button
      {...props}
      type={type}
      className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md bg-content px-3 text-[12px] font-medium text-background-base transition-[transform,background-color] duration-150 hover:bg-content/85 active:scale-[0.97] disabled:cursor-default disabled:opacity-40 ${FOCUS_RING}`}
    >
      {children}
    </button>
  );
}

/** An icon-only action; its label is also the hover text. */
export function IconAction({
  icon: Icon,
  label,
  filled = false,
  ...props
}: ButtonProps & { icon: IconComponent; label: string; filled?: boolean }): ReactNode {
  return (
    <button
      {...props}
      type="button"
      aria-label={label}
      title={label}
      className={`inline-flex size-7 shrink-0 items-center justify-center rounded-md transition-[transform,color,background-color] duration-150 hover:bg-content/10 hover:text-content active:scale-[0.97] disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent ${
        filled ? "text-content" : "text-content/55"
      } ${FOCUS_RING}`}
    >
      <Icon aria-hidden className="size-3.5" strokeWidth={1.75} fill={filled ? "currentColor" : "none"} />
    </button>
  );
}

/** Pick one of a few filters; the picked one is pressed. */
export function FilterChips<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
}): ReactNode {
  return (
    <div role="group" aria-label={ariaLabel} className="flex flex-wrap items-center gap-1">
      {options.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          aria-pressed={id === value}
          onClick={() => onChange(id)}
          className={`h-6 rounded-md px-2 text-[11px] transition-colors duration-100 ${
            id === value ? "bg-selection text-content" : "text-content/50 hover:text-content/80"
          } ${FOCUS_RING}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function ScoreMark({ score }: { score: LearnScore }): ReactNode {
  return (
    <span
      role="img"
      aria-label={`Score ${score} of 3`}
      className="inline-flex shrink-0 items-center gap-1.5"
    >
      <span className="flex gap-0.5">
        {[1, 2, 3].map((step) => (
          <span
            key={step}
            className={`h-1.5 w-3 rounded-full ${step <= score ? "bg-content/80" : "bg-content/15"}`}
          />
        ))}
      </span>
      <span className="text-[11px] tabular-nums text-content/55">{score}/3</span>
    </span>
  );
}

/** Saves something to the Saved panel, or takes it out again. */
export function SaveButton({ item }: { item: Omit<LearnSaved, "createdAt"> }): ReactNode {
  const { save, remove } = useLearnPage();
  const saved = useLearnState().tables.saved.get(item.id);
  return (
    <IconAction
      icon={Bookmark}
      label={saved ? `Remove ${item.kind} from Saved` : `Save ${item.kind}`}
      aria-pressed={saved !== undefined}
      filled={saved !== undefined}
      onClick={() => {
        if (saved) remove({ kind: "saved", value: saved }, "Removed from Saved");
        else void save({ kind: "saved", value: { ...item, createdAt: Date.now() } });
      }}
    />
  );
}

/** One line of buttons: what stays put on the left, what to do next on the right, the main one last. */
export function ActionRow({ left, children }: { left?: ReactNode; children?: ReactNode }): ReactNode {
  return (
    <div className="flex min-h-7 flex-wrap items-center gap-2">
      {left}
      <div className="ml-auto flex flex-wrap items-center justify-end gap-2">{children}</div>
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }): ReactNode {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
      <p className="text-[13px] text-content/80">{title}</p>
      {children ? (
        <div className="flex max-w-[380px] flex-col items-center gap-3 text-[12px] leading-relaxed text-content/50">
          {children}
        </div>
      ) : null}
    </div>
  );
}

export function PanelHeading({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children?: ReactNode;
}): ReactNode {
  return (
    <div className="flex min-h-7 items-center gap-3">
      <div className="min-w-0 flex-1">
        <h2 className="text-[14px] font-medium text-content">{title}</h2>
        {note ? <p className="text-[12px] leading-relaxed text-content/50">{note}</p> : null}
      </div>
      {children}
    </div>
  );
}

export function dayLabel(at: number, now = Date.now()): string {
  const day = new Date(at);
  if (day.toDateString() === new Date(now).toDateString()) return "Today";
  return day.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    ...(day.getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" }),
  });
}

/** A question's text that opens it in Interactive, while it still exists. */
export function QuestionLink({ id, prompt }: { id: string; prompt: string }): ReactNode {
  const { bank, openQuestion } = useLearnPage();
  if (!bank.some((question) => question.id === id)) {
    return <p className="text-[13px] leading-relaxed text-content">{prompt}</p>;
  }
  return (
    <button
      type="button"
      title="Open question"
      onClick={() => openQuestion(id)}
      className={`rounded text-left text-[13px] leading-relaxed text-content underline-offset-2 hover:underline ${FOCUS_RING}`}
    >
      {prompt}
    </button>
  );
}
