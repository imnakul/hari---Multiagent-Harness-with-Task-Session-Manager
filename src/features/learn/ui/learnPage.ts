import { createContext, useContext } from "react";
import type { LearnAgent } from "../model/prefs";
import type { LearnQuestion, LearnWrite } from "../model/types";

export type LearnNotice = { text: string; undo?: () => void };

export type LearnPage = {
  /** False while another page covers this one, so its shortcuts stay quiet. */
  active: boolean;
  bank: readonly LearnQuestion[];
  agent: LearnAgent;
  setAgent: (agent: LearnAgent) => void;
  notify: (notice: LearnNotice) => void;
  /** Saves and reports a failure itself. False when it didn't save. */
  save: (...changes: LearnWrite[]) => Promise<boolean>;
  /** Deletes at once. With a label, says so and offers Undo. */
  remove: (record: LearnWrite, label?: string) => void;
  /** Opens a question in Interactive, or a term's card, from any panel. */
  openQuestion: (id: string) => void;
};

export const LearnPageContext = createContext<LearnPage | null>(null);

export function useLearnPage(): LearnPage {
  const page = useContext(LearnPageContext);
  if (!page) throw new Error("useLearnPage needs LearnPageContext");
  return page;
}

/** True while the person is typing, so single-key shortcuts must not fire. */
export function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
  );
}
