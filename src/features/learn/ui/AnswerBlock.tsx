import type { ReactNode } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { AgentMarkdown } from "../../sessions/ui/AgentMarkdown";
import { Check, ExternalLink } from "../../../shared/ui/icons";
import { trustLabel } from "../model/bank";
import type { LearnQuestion } from "../model/types";
import { useLearnPage } from "./learnPage";
import { FOCUS_RING, SaveButton } from "./parts";

const TERM_COLUMNS = [
  ["say", "What you'd say"],
  ["term", "The term"],
  ["ask", "What to ask for"],
] as const;

export function Trust({ question }: { question: LearnQuestion }): ReactNode {
  const { notify } = useLearnPage();
  const trust = trustLabel(question);
  const source = question.source;
  if (trust === "source" && source) {
    return (
      <button
        type="button"
        title={source.url}
        onClick={() => {
          openUrl(source.url).catch(() => notify({ text: "Couldn't open the link." }));
        }}
        className={`inline-flex min-w-0 items-center gap-1 rounded text-[11px] text-content/50 underline-offset-2 hover:text-content hover:underline ${FOCUS_RING}`}
      >
        <span className="truncate">Source: {source.label}</span>
        <ExternalLink aria-hidden className="size-3 shrink-0" strokeWidth={1.75} />
      </button>
    );
  }
  return trust === "unverified" ? (
    <span
      title="Made by AI. Check facts and numbers before you quote them."
      className="text-[11px] text-amber-400"
    >
      Unverified
    </span>
  ) : (
    <span title="What most good products do, not a cited finding." className="text-[11px] text-content/50">
      Common practice
    </span>
  );
}

/** Saves a term with its wording and examples. */
export function SaveTerm({ question }: { question: LearnQuestion }): ReactNode {
  const { term, examples = [] } = question;
  if (!term) return null;
  return (
    <SaveButton
      item={{
        id: `term-${question.id}`,
        kind: "term",
        title: term.term,
        body: [
          `**What you'd say:** ${term.say}`,
          `**What to ask for:** ${term.ask}`,
          ...(examples.length ? [`**Examples:**\n\n${examples.map((example) => `- ${example}`).join("\n")}`] : []),
        ].join("\n\n"),
        questionId: question.id,
      }}
    />
  );
}

/** The model answer: term, explanation, what a full answer covers, and where it comes from. */
export function AnswerBlock({ question }: { question: LearnQuestion }): ReactNode {
  const { term, examples = [] } = question;
  const exampleList = examples.map((example) => `- ${example}`).join("\n");
  return (
    <section
      aria-label="Model answer"
      className="flex flex-col gap-3 rounded-lg border border-content/10 bg-content/[0.03] p-4"
    >
      {term ? (
        <div className="flex items-start gap-2">
          <dl className="grid min-w-0 flex-1 grid-cols-1 gap-3 sm:grid-cols-3">
            {TERM_COLUMNS.map(([key, label]) => (
              <div key={key} className="min-w-0">
                <dt className="text-[11px] text-content/45">{label}</dt>
                <dd
                  className={`mt-0.5 text-[13px] leading-relaxed ${
                    key === "term" ? "font-medium text-content" : "text-content/80"
                  }`}
                >
                  {term[key]}
                </dd>
              </div>
            ))}
          </dl>
          <SaveTerm question={question} />
        </div>
      ) : null}
      <AgentMarkdown text={question.answer} className="text-[13px] leading-relaxed" />
      {exampleList ? (
        <div>
          <p className="text-[11px] text-content/45">Examples</p>
          <AgentMarkdown text={exampleList} className="mt-1 text-[13px] leading-relaxed" />
        </div>
      ) : null}
      {question.checklist.length ? (
        <div>
          <p className="text-[11px] text-content/45">A full answer covers</p>
          <ul className="mt-1.5 flex flex-col gap-1">
            {question.checklist.map((point) => (
              <li key={point} className="flex gap-2 text-[12px] leading-relaxed text-content/70">
                <Check aria-hidden className="mt-1 size-3 shrink-0 text-content/40" strokeWidth={2} />
                {point}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="flex min-w-0">
        <Trust question={question} />
      </div>
    </section>
  );
}
