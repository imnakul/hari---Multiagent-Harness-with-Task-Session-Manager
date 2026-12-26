import { openUrl } from "@tauri-apps/plugin-opener";
import type { ReactNode } from "react";
import { ExternalLink } from "../../../shared/ui/icons";
import { FACT_LABEL, type Fact } from "../model/cards/facts";
import { useLearnPage } from "./learnPage";
import { FOCUS_RING } from "./parts";

/** Usual values and findings, each saying how sure it is and where it is from (fork, L-571). */
export function TermFacts({ facts }: { facts: readonly Fact[] }): ReactNode {
  const { notify } = useLearnPage();
  if (!facts.length) return null;
  return (
    <section>
      <h3 className="text-[11px] text-content/45">Facts and usual values</h3>
      <ul role="list" className="mt-1.5 flex flex-col gap-2.5">
        {facts.map(({ text, kind, source }) => (
          <li key={text} className="flex flex-col items-start gap-0.5">
            <p className="text-pretty text-[13px] leading-relaxed text-content/80">{text}</p>
            <p className="flex min-w-0 max-w-full items-center gap-1 text-[11px] text-content/50">
              <span className="shrink-0">{FACT_LABEL[kind]}</span>
              {source ? (
                <button
                  type="button"
                  title={source.url}
                  onClick={() => {
                    openUrl(source.url).catch(() => notify({ text: "Couldn't open the link." }));
                  }}
                  className={`inline-flex min-w-0 items-center gap-1 rounded underline-offset-2 hover:text-content hover:underline ${FOCUS_RING}`}
                >
                  <span className="truncate">· {source.label}</span>
                  <ExternalLink aria-hidden className="size-3 shrink-0" strokeWidth={1.75} />
                </button>
              ) : null}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
