import { termFacts } from "../cards/facts";
import type { LearnQuestion, LearnSource, LearnTopic, LearnTrack } from "../types";

type OpenQuestion = {
  id: string;
  topic: LearnTopic;
  prompt: string;
  answer: string;
  checklist: string[];
  examples?: readonly string[];
  source?: LearnSource;
};

/** An open question for Design or Product. */
export function open(track: LearnTrack, question: OpenQuestion): LearnQuestion {
  return { ...question, track, origin: "starter" };
}

/** A term, taught as what you'd say, its name, and what to ask for. */
export function term(input: {
  id: string;
  topic: LearnTopic;
  say: string;
  term: string;
  ask: string;
  answer: string;
  examples?: readonly string[];
  source?: LearnSource;
}): LearnQuestion {
  const source = input.source ?? termFacts(input.id).find((fact) => fact.source)?.source;
  return {
    id: `term-${input.id}`,
    track: "terminology",
    topic: input.topic,
    prompt: `“${input.say}” What is the term, and what would you ask for?`,
    answer: input.answer,
    checklist: [
      `Names it: ${input.term}`,
      "Explains it in plain words",
      "Says what to ask for, or gives an example",
    ],
    term: { say: input.say, term: input.term, ask: input.ask },
    ...(input.examples ? { examples: input.examples } : {}),
    ...(source ? { source } : {}),
    origin: "starter",
  };
}
