import { DEEPER_CODE_TERMS } from "./starter/deeper/codeTerms";
import { DEEPER_DESIGN } from "./starter/deeper/design";
import { DEEPER_PRODUCT } from "./starter/deeper/product";
import { DEEPER_UI_TERMS } from "./starter/deeper/uiTerms";
import { DESIGN_QUESTIONS } from "./starter/design";
import { STARTER_EXAMPLES } from "./starter/examples";
import { PRODUCT_QUESTIONS } from "./starter/product";
import { TERMINOLOGY_QUESTIONS } from "./starter/terminology";
import type { LearnQuestion, LearnTopic, LearnTrack } from "./types";

export { WEEKLY_EXERCISE_ID } from "./starter/design";

export const STARTER_QUESTIONS: readonly LearnQuestion[] = [
  ...DESIGN_QUESTIONS,
  ...DEEPER_DESIGN,
  ...PRODUCT_QUESTIONS,
  ...DEEPER_PRODUCT,
  ...TERMINOLOGY_QUESTIONS,
  ...DEEPER_UI_TERMS,
  ...DEEPER_CODE_TERMS,
].map((question) => ({ ...question, examples: question.examples ?? STARTER_EXAMPLES[question.id] }));

/** Starter questions first, then the ones made on this computer. */
export function questionBank(generated: readonly LearnQuestion[]): LearnQuestion[] {
  const taken = new Set(STARTER_QUESTIONS.map((question) => question.id));
  return [...STARTER_QUESTIONS, ...generated.filter((question) => !taken.has(question.id))];
}

export function questionsFor(
  bank: readonly LearnQuestion[],
  track: LearnTrack,
  topic: LearnTopic | "all" = "all",
): LearnQuestion[] {
  return bank.filter(
    (question) => question.track === track && (topic === "all" || question.topic === topic),
  );
}

/** What the badge under an answer says about where it comes from. */
export function trustLabel(question: LearnQuestion): "source" | "common-practice" | "unverified" {
  if (question.origin === "generated") return "unverified";
  return question.source ? "source" : "common-practice";
}
