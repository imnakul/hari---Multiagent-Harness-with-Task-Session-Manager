import type { ReactNode } from "react";
import { AgentMarkdown } from "../../sessions/ui/AgentMarkdown";
import type { LearnAttempt } from "../model/types";
import { dayLabel, SaveButton, ScoreMark } from "./parts";

const SECTIONS = [
  ["good", "Good"],
  ["missing", "Missing"],
  ["stronger", "A stronger answer"],
  ["term", "Term to remember"],
] as const;

export function FeedbackCard({ attempt }: { attempt: LearnAttempt }): ReactNode {
  const { feedback } = attempt;
  if (!feedback) return null;
  const sections = SECTIONS.filter(([key]) => feedback[key]);
  return (
    <section
      aria-label="Feedback"
      className="flex flex-col gap-3 rounded-lg border border-content/10 bg-content/[0.03] p-4"
    >
      <div className="flex items-center gap-3">
        <ScoreMark score={feedback.score} />
        <span className="min-w-0 flex-1 truncate text-[11px] text-content/45">
          {[feedback.by, dayLabel(feedback.at)].filter(Boolean).join(" · ")}
        </span>
        <SaveButton
          item={{
            id: `feedback-${attempt.id}`,
            kind: "feedback",
            title: attempt.prompt,
            body: sections.map(([key, label]) => `**${label}:** ${feedback[key]}`).join("\n\n"),
            questionId: attempt.questionId,
          }}
        />
      </div>
      {sections.map(([key, label]) => (
        <div key={key}>
          <p className="text-[11px] text-content/45">{label}</p>
          <AgentMarkdown text={feedback[key]} className="mt-0.5 text-[13px] leading-relaxed" />
        </div>
      ))}
    </section>
  );
}
