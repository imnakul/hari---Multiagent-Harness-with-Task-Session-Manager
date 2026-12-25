import type { LearnQuestion } from "../types";
import { CODE_CARDS } from "./codeCards";
import { DESIGN_CARDS } from "./designCards";
import { MOTION_CARDS } from "./motionCards";
import { parsePicture, type TermCard } from "./pictures";

const STARTER_CARDS = new Map<string, TermCard>(
  Object.entries({ ...DESIGN_CARDS, ...MOTION_CARDS, ...CODE_CARDS }).map(([id, card]) => [`term-${id}`, card]),
);

export const PICTURED_TERMS: readonly string[] = [...STARTER_CARDS.keys()];

/** A term's rule and picture. Without a rule of its own it shows its explanation only. */
export function termCard(question: LearnQuestion): TermCard {
  const starter = STARTER_CARDS.get(question.id);
  if (starter) return starter;
  const rule = question.card?.rule;
  const picture = parsePicture(question.card?.picture);
  return { rule: typeof rule === "string" ? rule : "", ...(picture ? { picture } : {}) };
}

/** Starter terms join the feed once they have a picture; terms made here always do. */
export function inFeed(question: LearnQuestion): boolean {
  return question.track === "terminology" && (question.origin === "generated" || STARTER_CARDS.has(question.id));
}
