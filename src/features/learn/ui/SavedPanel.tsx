import { useState, type ReactNode } from "react";
import { AgentMarkdown } from "../../sessions/ui/AgentMarkdown";
import { SecondaryButton } from "../../../shared/ui/SecondaryButton";
import { useLearnState } from "../model/learnStore";
import type { LearnSavedKind } from "../model/types";
import { useLearnPage } from "./learnPage";
import { dayLabel, EmptyState, FilterChips, PanelHeading, SaveButton } from "./parts";

const KIND_LABEL: Record<LearnSavedKind, string> = {
  question: "Questions",
  term: "Terms",
  feedback: "Feedback",
  reply: "Replies",
};
const KINDS = Object.keys(KIND_LABEL) as LearnSavedKind[];

export function SavedPanel(): ReactNode {
  const { bank, openQuestion } = useLearnPage();
  const saved = [...useLearnState().tables.saved.values()].sort((a, b) => b.createdAt - a.createdAt);
  const [picked, setPicked] = useState<LearnSavedKind | "all">("all");
  if (!saved.length) {
    return (
      <EmptyState title="Nothing saved yet">
        <p>Use the bookmark on a question, term, feedback or reply to keep it here.</p>
      </EmptyState>
    );
  }
  const kinds = KINDS.filter((kind) => saved.some((item) => item.kind === kind));
  // Removing the last item of a kind takes its filter away too.
  const filter = picked !== "all" && kinds.includes(picked) ? picked : "all";
  return (
    <section className="flex flex-col gap-4">
      <PanelHeading title="Saved">
        {kinds.length > 1 ? (
          <FilterChips
            ariaLabel="Kind"
            value={filter}
            onChange={setPicked}
            options={[
              { id: "all", label: "All" },
              ...kinds.map((kind) => ({ id: kind, label: KIND_LABEL[kind] })),
            ]}
          />
        ) : null}
      </PanelHeading>
      <ul className="flex flex-col divide-y divide-stroke">
        {saved
          .filter((item) => filter === "all" || item.kind === filter)
          .map((item) => {
            const { questionId } = item;
            return (
              <li key={item.id} className="flex items-start gap-2 py-4 first:pt-0">
                <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
                  <p className="text-[11px] text-content/45">
                    {KIND_LABEL[item.kind]} · {dayLabel(item.createdAt)}
                  </p>
                  <p className="text-[13px] font-medium leading-relaxed text-content">{item.title}</p>
                  {item.body ? (
                    <AgentMarkdown text={item.body} className="text-[13px] leading-relaxed text-content/80" />
                  ) : null}
                  {questionId && bank.some((question) => question.id === questionId) ? (
                    <SecondaryButton onClick={() => openQuestion(questionId)}>Open question</SecondaryButton>
                  ) : null}
                </div>
                <SaveButton item={item} />
              </li>
            );
          })}
      </ul>
    </section>
  );
}
