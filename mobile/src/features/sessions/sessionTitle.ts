import type { SessionSummary } from "@/features/workspace/types";

/**
 * Fork (L-450): what a session card shows. A label the user gave the chat on
 * the desktop (Session metadata) stands in for its title, drawn in the
 * accent, as on the desktop's cards; renaming still edits the title.
 */
export function sessionCardTitle(session: Pick<SessionSummary, "title" | "label">): {
  text: string;
  labelled: boolean;
} {
  return session.label
    ? { text: session.label, labelled: true }
    : { text: session.title, labelled: false };
}
